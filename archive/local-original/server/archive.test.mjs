import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import starterWorks from './genres.json' with { type: 'json' }
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import sharp from 'sharp'
import { createArchiveServer } from './index.mjs'
import { archive, sessionKey } from './archive.mjs'

const photo = () => sharp({ create: { width: 5, height: 7, channels: 3, background: 'red' } }).jpeg().toBuffer()

function scratch(t) {
  const path = mkdtempSync(join(tmpdir(), 'archive-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}

test('one-time import is atomic and keeps separate creators', async t => {
  const dir = scratch(t)
  const book = { title: 'Книга', type: 'book', creator: 'A', cover: '/seed/covers/1.jpg' }
  const store = archive(dir)
  try {
    mkdirSync(join(dir, 'covers'))
    writeFileSync(join(dir, 'covers/1.jpg'), await photo())
    const seed = data => writeFileSync(join(dir, 'seed.json'), JSON.stringify(data))
    seed([book, { ...book, type: 'invalid' }])
    await assert.rejects(store.importSeed())
    assert.deepEqual(store.list(), [])
    seed([book, book, { ...book, creator: 'B', cover: '' }])
    assert.equal(await store.importSeed(), 2)
    assert.equal(await store.importSeed(), 0)
    assert.ok(store.image(store.list()[0].cover).length)
  } finally { store.close() }
  const reopened = archive(dir)
  try { assert.equal(reopened.list().length, 2) } finally { reopened.close() }
})

test('legacy catalog and cover backfill preserve original data and literal substring ranks', async t => {
  const dir = scratch(t)
  const image = await sharp({ create: { width: 900, height: 600, channels: 3, background: 'blue' } }).jpeg().toBuffer()
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  const cover = '/api/images/' + randomUUID()
  const entries = [
    { title: 'ЁЖИК' }, { title: 'Ежик в тумане' }, { title: 'Мой ёжик' },
    { creator: 'Ёжик' }, { description: 'Ежик "A" %_*' }, { thoughts: 'Ежик' }, { recommendation: 'ЁЖИК' }
  ].map((data, i) => ({
    id: randomUUID(), title: String(i), type: 'book', creator: '', description: '', thoughts: '', recommendation: '',
    cover: i ? '' : cover, updatedAt: i, activityDate: null, genres: [], ...data
  }))
  try {
    db.exec('CREATE TABLE entries (id TEXT PRIMARY KEY, name TEXT, type TEXT, created INTEGER, updated INTEGER, json TEXT, path TEXT, image BLOB)')
    const insert = db.prepare('INSERT INTO entries VALUES(?,?,?,?,?,?,?,?)')
    for (const e of entries)
      insert.run(e.id, e.title, e.type, e.updatedAt, e.updatedAt, JSON.stringify(e), e.cover, e.cover ? image : null)
  } finally { db.close() }
  const store = archive(dir)
  try {
    await store.backfill()
    assert.deepEqual(store.list(), entries.slice().reverse())
    assert.deepEqual(store.catalog(), store.list().map(({ description, thoughts, recommendation, ...rest }) => rest))
    for (const [term, exact, prefix] of [['  ежик ', 0, 2], ['ЁЖ', 2, 2], ['ж', 4, 4], ['ЖИК', 4, 4]]) {
      const ranks = [exact, prefix, 4, 6, 8, 8, 8]
      const expected = entries.map(({ id }, i) => ({ id, rank: ranks[i] })).reverse()
      assert.deepEqual(store.searchEntries(term).map(({ id, rank }) => ({ id, rank })), expected)
    }
    assert.deepEqual(store.searchEntries('ежик').map(hit => hit.field),
      ['recommendation', 'thoughts', 'description', 'creator', 'title', 'title', 'title'])
    assert.equal(store.searchEntries('"a" %_*')[0].id, entries[4].id)
    assert.deepEqual(store.searchEntries(' '), [])
    assert.deepEqual(Buffer.from(store.image(cover)), image)
    for (const width of [120, 320, 720]) {
      const info = await sharp(await store.thumbnail(cover, width)).metadata()
      assert.equal(info.width, width)
      assert.equal(info.format, 'jpeg')
    }
  } finally { store.close() }
})

test('starter genres apply to seed and legacy rows, explicit empty genres survive reopening', async t => {
  const dir = scratch(t)
  const { title, type, genres } = starterWorks[0]
  writeFileSync(join(dir, 'seed.json'), JSON.stringify([{ title, type }, { title, type, creator: 'B', genres: [] }]))
  const store = archive(dir)
  try {
    await store.importSeed()
    assert.deepEqual(store.list().map(entry => entry.genres), [genres, []])
  } finally { store.close() }
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  try {
    db.exec("UPDATE entries SET json=json_remove(json, '$.genres', '$.activityDate') WHERE json_extract(json, '$.creator')=''")
  } finally { db.close() }
  const reopened = archive(dir)
  try {
    assert.deepEqual(reopened.list().map(entry => entry.activityDate), [null, null])
    assert.deepEqual(reopened.list().map(entry => entry.genres), [genres, []])
  } finally { reopened.close() }
})

test('private archive, independent snapshots, 24-hour boundary and revocation', async t => {
  const directory = scratch(t)
  writeFileSync(join(directory, 'index.html'), '<main></main>')
  let now = Date.now()
  const server = createArchiveServer({ directory, dist: directory, now: () => now })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const base = 'http://127.0.0.1:' + server.address().port
    let cookie = ''
    const localKey = randomUUID()
    let originKey
    async function request(path, status = 200, body, method = body ? 'POST' : 'GET', headers = {}) {
      const r = await fetch(base + path, { method, headers: {
        ...(originKey && { 'x-archive-key': originKey }),
        cookie, 'content-type': 'application/json', ...headers
      }, body: JSON.stringify(body) })
      assert.equal(r.status, status, method + ' ' + path)
      assert.match(r.headers.get('cache-control'), /no-store/)
      if (r.headers.has('set-cookie')) {
        assert.match(r.headers.get('set-cookie'), /Path=\/api; HttpOnly; SameSite=Strict/)
        cookie = r.headers.get('set-cookie').split(';')[0]
      }
      return r.headers.get('content-type').includes('json') ? r.json() : Buffer.from(await r.arrayBuffer())
    }
    const password = { password: randomUUID() }
    const entries = '/api/entries'
    await request(entries, 401)
    await request('/data/archive.sqlite', 404)
    await request('/api/setup', 403, password)
    originKey = localKey
    await request('/api/setup', 403, password, 'POST', { origin: 'https://other.invalid' })
    await request('/api/setup', 403, password, 'POST', { 'X-Forwarded-For': '127.0.0.1' })
    await request('/api/setup', 200, password)
    await request('/api/setup', 409, password)
    for (originKey of [undefined, randomUUID()]) {
      assert.equal((await request('/api/session')).authenticated, false)
      await request(entries, 401)
      await request('/api/logout', 401, {})
    }
    originKey = localKey
    assert.equal((await request('/api/session')).authenticated, true)
    const book = { title: 'История', type: 'book' }
    await request(entries, 400, { ...book, title: '  ' })
    await request(entries, 400, { ...book, rating: 0 })
    await request(entries, 400, { ...book, cover: 'https://other.invalid' })
    for (const genres of [null, 'A', [1], [' '], ['a'.repeat(51)], Array(13).fill('A')])
      await request(entries, 400, { ...book, genres })
    for (const activityDate of ['', 20240229, true, [], {}, '2024-2-29', '2024-02-29T00:00:00Z',
      '2024-02-29 ', '0999-12-31', '10000-01-01', '1900-02-29', '2024-04-31', '2024-13-01', '2024-01-00'])
      await request(entries, 400, { ...book, activityDate })
    const created = await request(entries, 200, { ...book, activityDate: '2024-02-29', genres: [' Драма ', 'драма', 'Роман'] })
    assert.deepEqual(created.genres, ['Драма', 'Роман'])
    const entry = await request(entries + '/' + created.id, 200, book, 'PUT')
    assert.deepEqual(entry.genres, created.genres)
    assert.equal(entry.activityDate, '2024-02-29')
    assert.equal((await request(entries, 409, { ...book, title: ' ИСТОРИЯ ' })).id, entry.id)
    const film = await request(entries, 200, { ...book, type: 'film' })
    assert.equal(film.activityDate, null)
    let copy = await request(entries, 200, { ...book, separate: true })
    const copyPath = entries + '/' + copy.id
    await request(copyPath, 409, { ...book, activityDate: '2024-02-29' }, 'PUT')
    for (const activityDate of ['1000-01-01', '9999-12-31', null]) {
      const previous = copy
      copy = await request(copyPath, 200, { ...copy, activityDate }, 'PUT')
      await request(copyPath, 409, previous, 'PUT')
      assert.equal((await request(entries)).find(item => item.id === copy.id).activityDate, activityDate)
    }
    await t.test('diary and individual notes require authentication and a current version', async () => {
      const notes = copyPath + '/notes'
      const body = { date: '2025-01-03', text: 'Абзац\n\nЕщё', updatedAt: copy.updatedAt }
      for (const headers of [{ cookie: '' }, { 'x-archive-key': randomUUID() }]) {
        await request('/api/diary', 401, undefined, 'GET', headers)
        await request('/api/diary/search', 401, { query: 'ЕЩЕ' }, 'POST', headers)
        await request(notes, 401, undefined, 'GET', headers)
        await request(notes, 401, body, 'POST', headers)
      }
      await request(notes, 400, { ...body, date: null })
      await request(notes, 400, { ...body, date: '2025-02-29' })
      await request(notes, 400, { ...body, text: ' ' })
      await request(entries + '/missing/notes', 404, body)
      const created = await request(notes, 200, body)
      assert.equal(created.id, 'initial')
      assert.equal(created.entry.noteCount, 1)
      await request(notes, 409, body)
      const expected = [{ id: 'initial', entryId: copy.id, text: body.text, date: body.date, createdAt: now }]
      assert.deepEqual(await request(notes), expected)
      assert.deepEqual(await request('/api/diary/search', 200, { query: 'ЕЩЕ' }), expected)
      await request(notes, 400, { ...body, id: 'initial', updatedAt: created.entry.updatedAt, date: null })
      for (const thoughts of ['', '  '])
        await request(copyPath, 400, { ...created.entry, thoughts }, 'PUT')
      const target = notes + '/initial'
      const version = { updatedAt: created.entry.updatedAt }
      for (const headers of [{ cookie: '' }, { 'x-archive-key': randomUUID() }])
        await request(target, 401, version, 'DELETE', headers)
      await request(target, 403, version, 'DELETE', { origin: 'https://other.invalid' })
      await request(target, 415, version, 'DELETE', { 'content-type': 'text/plain' })
      for (const updatedAt of [undefined, null, String(version.updatedAt), 0.5])
        await request(target, 400, { updatedAt }, 'DELETE')
      await request(target, 409, { updatedAt: copy.updatedAt }, 'DELETE')
      await request(notes + '/missing', 404, version, 'DELETE')
      await request(entries + '/missing/notes/initial', 404, version, 'DELETE')
      assert.deepEqual(await request(notes), expected)
      const removed = await request(target, 200, version, 'DELETE')
      assert.equal(removed.id, 'initial')
      copy = removed.entry
      assert.equal(copy.noteCount, 0)
      assert.equal(copy.thoughts, '')
      assert.ok(!('thoughtDate' in copy))
      assert.ok(copy.updatedAt > version.updatedAt)
      assert.deepEqual(await request(copyPath), copy)
      assert.deepEqual(await request(notes), [])
      await request(target, 409, version, 'DELETE')
      await request(target, 404, { updatedAt: copy.updatedAt }, 'DELETE')
    })
    const edit = entries + '/' + entry.id
    const collections = '/api/collections'
    const countPath = edit + '/collection-count'
    const name = 'Мой выбор'
    const filter = { type: 'film', year: 2026, genre: '' }
    await t.test('private manual and filtered collections', async () => {
      for (const headers of [{ cookie: '' }, { 'x-archive-key': randomUUID() }]) {
        await request(countPath, 401, undefined, 'GET', headers)
        await request(collections, 401, undefined, 'GET', headers)
        await request(collections, 401, { name }, 'POST', headers)
        await request(collections + '/a/entries/b', 401, { included: true }, 'PUT', headers)
        await request(collections + '/a', 401, {}, 'DELETE', headers)
      }
      await request(collections, 403, undefined, 'GET', { via: 'proxy' })
      for (const invalid of [{ name: ' ' }, { name: 'a'.repeat(101) }, { name, filter: {} },
        { name, filter: { ...filter, type: 'bad' } }, { name, filter: { ...filter, year: '2026' } },
        { name, filter: { type: '', year: null, genre: '' } }])
        await request(collections, 400, invalid)
      const manual = await request(collections, 200, { name: ' ' + name })
      assert.deepEqual(manual, { id: manual.id, name, filter: null, entryIds: [] })
      await request(collections, 409, { name: 'МОЙ  выбор' })
      const dynamic = await request(collections, 200, { name: 'Кино', filter })
      const other = await request(collections, 200, { name: 'Другие' })
      await request(entries + '/missing/collection-count', 404)
      assert.deepEqual(await request(countPath), { count: 0 })
      const path = c => collections + '/' + c.id
      const member = c => path(c) + '/entries/' + entry.id
      const add = { included: true }
      await request(member(dynamic), 400, add, 'PUT')
      await request(member(manual), 400, { included: 1 }, 'PUT')
      await request(path(manual) + '/entries/missing', 404, add, 'PUT')
      const filled = { ...manual, entryIds: [entry.id] }
      for (let i = 0; i < 2; i++)
        assert.deepEqual(await request(member(manual), 200, add, 'PUT'), filled)
      await request(member(other), 200, add, 'PUT')
      assert.deepEqual(await request(countPath), { count: 2 })
      assert.deepEqual(await request(member(other), 200, { included: false }, 'PUT'), other)
      await request(member(other), 200, add, 'PUT')
      assert.deepEqual(await request(path(other), 200, {}, 'DELETE'), {})
      assert.deepEqual(await request(countPath), { count: 1 })
      await request(member(other), 404, add, 'PUT')
      await request(path(other), 404, {}, 'DELETE')
      assert.deepEqual(await request(collections), [{ ...dynamic, filter, entryIds: [] }, filled])
    })
    const shares = edit + '/shares'
    const updated = await request(edit, 200, {
      ...entry, rating: 8, recommendation: 'Текст', thoughts: 'Личное', description: 'Сюжет',
      cover: 'data:image/jpeg;base64,' + (await photo()).toString('base64')
    }, 'PUT')
    await t.test('compact catalog, full details and private search', async () => {
      for (const headers of [{ cookie: '' }, { 'x-archive-key': randomUUID() }]) {
        await request('/api/catalog', 401, undefined, 'GET', headers)
        await request(edit, 401, undefined, 'GET', headers)
        await request('/api/search', 401, { query: 'сюжет' }, 'POST', headers)
      }
      await request('/api/search', 400, { query: [] })
      await request('/api/entries/missing', 404)
      assert.deepEqual(await request(edit), updated)
      assert.deepEqual(await request('/api/catalog'),
        (await request(entries)).map(({ description, thoughts, recommendation, ...rest }) => rest))
      assert.deepEqual(await request('/api/search', 200, { query: 'юже' }), [{ id: updated.id, rank: 8, field: 'description', snippet: 'Сюжет' }])
      await request(updated.cover + '?w=120', 401, undefined, 'GET', { cookie: '' })
      await request(updated.cover + '?w=121', 400)
      await request(updated.cover + '?w=120&w=320', 400)
      const small = await request(updated.cover + '?w=120')
      assert.equal((await sharp(small).metadata()).width, 5)
    })
    await request(edit, 409, entry, 'PUT')
    await request(shares, 409, { fields: [], updatedAt: entry.updatedAt })
    await request(shares, 400, { fields: ['id'], updatedAt: updated.updatedAt })
    for (const field of ['genres', 'collections', 'activityDate'])
      await request(shares, 400, { fields: [field], updatedAt: updated.updatedAt })
    const first = await request(shares, 200, { fields: ['rating', 'recommendation'], updatedAt: updated.updatedAt })
    await t.test('owner can change only the rating with a current version', async () => {
      const path = edit + '/rating'
      const body = { rating: 1, updatedAt: updated.updatedAt }
      for (const headers of [{ cookie: '' }, { 'x-archive-key': randomUUID() }])
        await request(path, 401, body, 'PUT', headers)
      await request('/api/entries/missing/rating', 404, body, 'PUT')
      for (const rating of [undefined, false, '5', 0, 11, 1.5, [], {}])
        await request(path, 400, { ...body, rating }, 'PUT')
      for (const updatedAt of [undefined, null, String(body.updatedAt), 0.5])
        await request(path, 400, { ...body, updatedAt }, 'PUT')
      let previous = updated
      for (const rating of [1, 10, null]) {
        const current = await request(path, 200, { rating, updatedAt: previous.updatedAt, title: 'Ignored', cover: '' }, 'PUT')
        assert.ok(current.updatedAt > previous.updatedAt)
        assert.deepEqual(current, { ...updated, rating, updatedAt: current.updatedAt })
        await request(path, 409, body, 'PUT')
        assert.deepEqual(await request(edit), current)
        const { description, thoughts, recommendation, ...compact } = current
        assert.deepEqual((await request('/api/catalog')).find(e => e.id === current.id), compact)
        previous = current
      }
    })
    const db = readFileSync(join(directory, 'archive.sqlite'))
    assert.equal(db.includes(first.url.slice(3)), false)
    assert.equal(db.includes(localKey), false)
    originKey = undefined
    const original = await request(updated.cover)
    originKey = localKey
    now += 3600000
    const newer = await request(edit, 200, { ...await request(edit), cover: '', recommendation: 'Другое' }, 'PUT')
    await request(updated.cover + '?w=120', 404)
    await request(updated.cover, 404)
    assert.deepEqual(await request('/api/search', 200, { query: 'текст' }), [])
    const second = await request(shares, 200, { fields: ['thoughts'], updatedAt: newer.updatedAt })
    assert.equal((await request(shares)).length, 2)
    const old = cookie
    await request('/api/logout', 200, {})
    await request(entries, 401, undefined, 'GET', { cookie: old })
    await request(updated.cover, 401)
    originKey = undefined
    const guest = link => '/api/public/' + link.url.slice(3)
    now = first.expiresAt - 1
    await request(first.url)
    const { entry: snapshot } = await request(guest(first))
    assert.deepEqual(snapshot, { ...{ title: book.title, rating: 8, recommendation: 'Текст' }, cover: guest(first) + '/cover' })
    assert.deepEqual(await request(snapshot.cover), original)
    now++
    for (const path of [snapshot.cover, guest(first)]) await request(path, 404)
    const expired = await fetch(base + first.url)
    assert.equal(expired.status, 404)
    assert.match(expired.headers.get('content-type'), /^text\/html; charset=utf-8/)
    assert.match(expired.headers.get('cache-control'), /no-store/)
    assert.match(expired.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.equal(expired.headers.get('referrer-policy'), 'no-referrer')
    assert.match(expired.headers.get('x-robots-tag'), /noindex/)
    const unavailable = await expired.text()
    assert.match(unavailable, /<h1>Ссылка недоступна<\/h1>/)
    assert.doesNotMatch(unavailable, /<script|\/assets\/|\/api\/|История|Текст|Личное/i)
    assert.ok(!unavailable.includes(first.url.slice(3)))
    assert.equal((await request('/s/missing', 404)).toString(), unavailable)
    assert.equal((await request(guest(second))).entry.thoughts, 'Личное')
    await request('/api/login', 403, password)
    originKey = localKey
    await request('/api/login', 200, password)
    assert.deepEqual((await request(entries))[0], newer)
    assert.deepEqual((await request(collections))[1].entryIds, [entry.id])
    await request('/api/shares/' + second.id, 200, {}, 'DELETE')
    await request(guest(second), 404)
    assert.equal((await request(second.url, 404)).toString(), unavailable)
    assert.deepEqual(await request(shares), [])

    await t.test('rating criteria keep zero and reject malformed filters', async () => {
      const blank = { type: '', year: null, genre: '' }
      for (const extra of [{ rating: 0 }, { rating: 10 }, { ...filter, rating: 7, minRating: true }]) {
        const criteria = { ...blank, ...extra }
        const saved = await request(collections, 200, { name: 'Оценка', filter: criteria })
        assert.deepEqual(saved.filter, criteria)
        await request(collections + '/' + saved.id, 200, {}, 'DELETE')
      }
      for (const rating of [11, -1, 3.5, '8', null])
        await request(collections, 400, { name: 'Оценка', filter: { ...blank, rating } })
      await request(collections, 400, { name: 'Оценка', filter: { ...blank, rating: 0, minRating: true } })
    })

    await t.test('tops validate order, freeze public data and revoke independently of current items', async () => {
      const path = '/api/tops'
      const anonymous = { cookie: '', 'x-archive-key': '' }
      const proxy = { ...anonymous, via: 'proxy' }
      await request(path, 401, undefined, 'GET', anonymous)
      await request(path, 403, undefined, 'GET', proxy)
      const work = await request(entries, 200, {
        type: 'book', title: 'Позиция', thoughts: 'Личное', recommendation: 'Скрыто',
        year: 2000, rating: 9, activityDate: '2021-12-30', description: 'Сюжет',
        cover: 'data:image/jpeg;base64,' + (await photo()).toString('base64')
      })
      const workPath = entries + '/' + work.id
      const item = { entryId: work.id, comment: 'Причина' }
      const draft = { name: 'Выбор', intro: '', limit: 2, items: [] }
      await request(path, 401, draft, 'POST', anonymous)
      for (const bad of [{ name: ' ' }, { limit: 31 }, { limit: 0 }, { items: [item, item] },
        { items: [null] }, { limit: 1, items: [item, { entryId: newer.id }] }])
        await request(path, 400, { ...draft, ...bad })
      await request(path, 404, { ...draft, items: [{ entryId: 'missing' }] })
      const empty = await request(path, 200, draft)
      const url = path + '/' + empty.id
      const links = url + '/shares'
      await request(links, 400, { updatedAt: empty.updatedAt, fields: [], versions: [] })
      const saved = await request(url, 200, { ...empty, items: [item] }, 'PUT')
      assert.deepEqual(await request(path), [saved])
      await request(url, 409, empty, 'PUT')
      await request(url, 409, empty, 'DELETE')
      const body = { updatedAt: saved.updatedAt, fields: ['year', 'comment'], versions: [work.updatedAt] }
      await request(links, 401, body, 'POST', anonymous)
      await request(links, 409, { ...body, versions: [0] })
      await request(links, 409, { ...body, updatedAt: empty.updatedAt })
      for (const key of ['thoughts', 'activityDate', 'id', 'recommendation', '__proto__'])
        await request(links, 400, { ...body, fields: [key] })
      const share = () => request(links, 200, body)
      const one = await share()
      const two = await share()
      const cover = guest(one) + '/cover/0'
      const image = await request(cover, 200, undefined, 'GET', proxy)
      assert.equal((await sharp(image).metadata()).format, 'jpeg')
      await request(guest(one) + '/cover/1', 404)
      await request(guest(one) + '/cover', 404)
      assert.equal((await request(links)).length, 2)
      await request(links + '/' + two.id, 200, {}, 'DELETE')
      await request(guest(two), 404)
      const edited = await request(workPath, 200, { ...work, title: 'Другое', cover: '' }, 'PUT')
      await request(links, 409, body)
      const changed = await request(url, 200, { ...saved, name: 'Изменено', items: [] }, 'PUT')
      assert.deepEqual(await request(guest(one), 200, undefined, 'GET', proxy), {
        top: { name: draft.name, intro: '', items: [{ title: work.title, year: 2000, cover: true, comment: item.comment }] },
        expiresAt: now + 86400000, now
      })
      assert.deepEqual(await request(cover), image)
      const removeWork = () => request(workPath, 200, { updatedAt: edited.updatedAt, allowUndo: true }, 'DELETE')
      await request(workPath + '/restore', 200, await removeWork())
      await request(cover, 404)
      await request(guest(one), 404)
      const refilled = await request(url, 200, { ...changed, items: [item] }, 'PUT')
      const undo = await removeWork()
      assert.deepEqual((await request(path))[0].items, [])
      await request(workPath + '/restore', 200, undo)
      const restored = (await request(path))[0]
      assert.deepEqual(restored.items, [item])
      assert.ok(restored.updatedAt > refilled.updatedAt)
      const publish = () => request(links, 200, { ...body, versions: [edited.updatedAt], updatedAt: restored.updatedAt })
      const expired = await publish()
      now = expired.expiresAt
      await request(guest(expired), 404)
      assert.deepEqual(await request(links), [])
      const active = await publish()
      await request(url, 200, restored, 'DELETE')
      await request(guest(active), 404)
      assert.deepEqual(await request(path), [])
      await removeWork()
    })

    await t.test('deletion requires owner and current version, revokes only related snapshots', async () => {
      const current = await request(edit, 200, {
        ...newer, cover: 'data:image/jpeg;base64,' + (await photo()).toString('base64')
      }, 'PUT')
      const version = { updatedAt: current.updatedAt }
      const links = [
        await request(shares, 200, { ...version, fields: [] }),
        await request(shares, 200, { ...version, fields: ['rating'] })
      ]
      const unrelated = await request(entries + '/' + film.id + '/shares', 200, {
        fields: ['type'], updatedAt: film.updatedAt
      })
      const before = await request(entries)
      await request(edit, 401, version, 'DELETE', { cookie: '' })
      await request(edit, 401, version, 'DELETE', { 'x-archive-key': randomUUID() })
      await request(edit, 400, {}, 'DELETE')
      await request(edit, 409, { updatedAt: newer.updatedAt }, 'DELETE')
      assert.deepEqual(await request(entries), before)
      assert.equal((await request(shares)).length, 2)
      for (const link of links) await request(guest(link) + '/cover')

      const restore = edit + '/restore'
      const undo = await request(edit, 200, { ...version, allowUndo: true }, 'DELETE')
      assert.equal(typeof undo.undo, 'string')
      await request(restore, 401, undo, 'POST', { cookie: '' })
      await request(restore, 410, { undo: 'expired' })
      assert.deepEqual(await request(restore, 200, undo), current)
      await request(restore, 410, undo)
      await request(current.cover)
      await request(current.cover + '?w=720')
      assert.deepEqual(await request('/api/search', 200, { query: 'личное' }), [{ id: current.id, rank: 8, field: 'thoughts', snippet: 'Личное', noteId: 'initial' }])
      assert.deepEqual((await request(collections))[1].entryIds, [current.id])
      for (const link of links) await request(guest(link), 404)
      assert.deepEqual(await request(edit, 200, version, 'DELETE'), {})
      assert.deepEqual((await request(collections))[1].entryIds, [])
      await request(edit, 404, version, 'DELETE')
      await request(current.cover, 404)
      await request(current.cover + '?w=720', 404)
      assert.deepEqual(await request('/api/search', 200, { query: 'личное' }), [])
      await request(shares, 404)
      for (const link of links) {
        await request(link.url, 404)
        await request(guest(link), 404)
        await request(guest(link) + '/cover', 404)
      }
      assert.equal((await request(guest(unrelated))).entry.type, 'film')
      const remaining = await request(entries)
      assert.deepEqual(remaining, before.filter(item => item.id !== current.id))
      for (const { id, updatedAt } of remaining) {
        const path = entries + '/' + id
        const undo = await request(path, 200, { updatedAt, allowUndo: true }, 'DELETE')
        now += 12000
        await request(path + '/restore', 410, undo)
      }
      assert.deepEqual(await request(entries), [])
      await request(guest(unrelated), 404)
    })
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})

test('diary preserves legacy notes, order, private texts and selected snapshots across undo and restart', async t => {
  const dir = scratch(t)
  const work = { title: 'Пётр', type: 'book', creator: 'А. Белов', thoughts: 'Личное', activityDate: '2000-01-01' }
  writeFileSync(join(dir, 'seed.json'), JSON.stringify([work]))
  let store = archive(dir, () => 100)
  try {
    await store.importSeed()
    const [{ id, updatedAt }] = store.list()
    assert.deepEqual(store.diary(), [{ entryId: id, date: null, id: 'initial', text: work.thoughts }])
    const first = store.saveNote(id, { id: 'initial', updatedAt, date: null, text: 'Первая' })
    const date = '2024-02-29'
    const text = '😀'.repeat(260) + '\n\nНезабываемое'
    const second = store.saveNote(id, { updatedAt: first.entry.updatedAt, text, date })
    const third = store.saveNote(id, { updatedAt: second.entry.updatedAt, text: 'Третья', date })
    assert.deepEqual(store.diary('петр').map(note => note.id), [third.id, second.id, 'initial'])
    assert.equal(store.diary('БЕЛОВ').length, 3)
    assert.equal(store.diary()[1].text, '😀'.repeat(260))
    assert.match(store.diary('незабываемое')[0].text, /Незабываемое$/)
    const [hit] = store.searchEntries('незабываемое')
    assert.equal(hit.noteId, second.id)
    assert.equal(hit.snippet, '…' + '😀'.repeat(6) + '\n\nНезабываемое')
    assert.deepEqual(store.searchEntries('незабываемое\nТретья'), [])
    assert.equal(store.notes(id)[1].text, text)
    assert.equal(third.entry.noteCount, 3)
    for (const response of [third.entry, store.list(), store.detail(id), store.catalog()])
      assert.ok(!JSON.stringify(response).includes('Незабываемое'))
    const share = { fields: ['thoughts'], updatedAt: third.entry.updatedAt, noteId: second.id }
    assert.throws(() => store.share(id, { ...share, noteId: randomUUID() }), { status: 400 })
    assert.throws(() => store.share(id, { fields: ['thoughts'], updatedAt: third.entry.updatedAt }), { status: 400 })
    const link = store.share(id, share)
    const edited = store.saveNote(id, { id: second.id, updatedAt: third.entry.updatedAt, date, text: 'Изменено' })
    assert.equal(store.public(link.url.slice(3)).entry.thoughts, text)
    assert.deepEqual(store.searchEntries('незабываемое'), [])
    const origin = randomUUID()
    const key = sessionKey(store.signIn('setup', randomUUID(), '', origin))
    await assert.rejects(store.save(key, origin, id, third.entry), { status: 409 })
    const changed = await store.save(key, origin, id, { ...edited.entry, title: 'Пётр I' })
    assert.equal(changed.noteCount, 3)
    const { undo } = store.remove(id, changed.updatedAt, 'session')
    assert.deepEqual(store.diary(), [])
    assert.deepEqual(store.restore(id, undo, 'session'), changed)
    store.close()
    store = archive(dir)
    assert.deepEqual(store.notes(id).map(note => note.text), ['Третья', 'Изменено', 'Первая'])
    assert.equal(store.searchEntries('изменено')[0].id, id)
  } finally { store.close() }
})

test('removing a note preserves other IDs, order and published snapshots', async t => {
  const dir = scratch(t)
  writeFileSync(join(dir, 'seed.json'), JSON.stringify([
    { title: 'Пётр', type: 'book', thoughts: 'Первая' },
    { title: 'Елена', type: 'film', thoughts: 'Другая' }
  ]))
  const store = archive(dir, () => 100)
  try {
    await store.importSeed()
    const [{ id, updatedAt }, other] = store.list()
    const date = '2025-03-01'
    const second = store.saveNote(id, { updatedAt, date, text: 'Вторая' })
    const third = store.saveNote(id, { updatedAt: second.entry.updatedAt, date, text: 'Третья' })
    const share = store.share(id, { fields: ['thoughts'], noteId: second.id, updatedAt: third.entry.updatedAt })
    assert.throws(() => store.removeNote(other.id, second.id, other.updatedAt), { status: 404 })
    assert.deepEqual(store.detail(other.id), other)
    const before = store.notes(id)
    const firstRemoved = store.removeNote(id, 'initial', third.entry.updatedAt)
    assert.equal(firstRemoved.entry.thoughts, '')
    assert.equal(firstRemoved.entry.noteCount, 2)
    assert.deepEqual(store.notes(id), before.filter(note => note.id !== 'initial'))
    assert.deepEqual(store.searchEntries('Первая'), [])
    assert.equal(store.searchEntries('Вторая')[0].id, id)
    const removed = store.removeNote(id, second.id, firstRemoved.entry.updatedAt, {
      linkVersion: before[1].links.version
    })
    assert.equal(removed.id, second.id)
    assert.ok(!('notes' in removed.entry))
    assert.deepEqual(store.notes(id), [before[0]])
    assert.deepEqual(store.searchEntries('Вторая'), [])
    assert.deepEqual(store.diary('Вторая'), [])
    assert.equal(store.catalog().find(item => item.id === id).noteCount, 1)
    assert.equal(store.public(share.url.slice(3)).entry.thoughts, 'Вторая')
    const last = store.removeNote(id, third.id, removed.entry.updatedAt)
    assert.equal(last.entry.noteCount, 0)
    const fresh = store.saveNote(id, { updatedAt: last.entry.updatedAt, date, text: 'Новая' })
    assert.equal(fresh.entry.noteCount, 1)
    assert.deepEqual(store.notes(id).map(note => note.text), ['Новая'])
  } finally { store.close() }
})

test('note links stay private, versioned and scoped across edits and first-slot reuse', async t => {
  const dir = scratch(t)
  let clock = Date.now()
  const store = archive(dir, () => clock)
  try {
    const origin = randomUUID()
    const key = sessionKey(store.signIn('setup', randomUUID(), '', origin))
    const { id, updatedAt } = await store.save(key, origin, null, { type:'film', title:'Фильм', thoughts:'Текст' })
    const date = '2026-02-01'
    const second = store.saveNote(id, { updatedAt, date, text:'Текст' })
    const publish = noteId => store.share(id, {fields:['thoughts'], noteId, updatedAt:store.detail(id).updatedAt}).url.slice(3)
    const link = publish('initial')
    const unrelated = publish(second.id)
    assert.deepEqual(Object.keys(store.public(link).entry).sort(), ['cover','thoughts','title'])
    const info = () => store.notes(id).find(n => n.id === 'initial')
    const old = info()
    assert.equal(old.links.count,1)
    assert.equal(old.createdAt,clock)
    clock += 3000
    const saved = store.saveNote(id, {id:'initial', date, text:'Другой текст',updatedAt:second.entry.updatedAt})
    assert.equal(info().createdAt,old.createdAt)
    const another = publish('initial')
    const remove = linkVersion => store.removeNote(id,'initial',saved.entry.updatedAt,{linkVersion,revokeLinks:true})
    assert.throws(()=>remove(old.links.version),{status:409})
    assert.throws(()=>remove(undefined),{status:409})
    assert.equal(info().links.count,2)
    const result = remove(info().links.version)
    for (const secret of [link,another]) assert.throws(()=>store.public(secret),{status:404})
    assert.equal(store.public(unrelated).entry.thoughts,'Текст')
    const fresh = store.saveNote(id,{date,text:'Новая',updatedAt:result.entry.updatedAt})
    const kept = publish('initial')
    const cleared = store.removeNote(id,'initial',fresh.entry.updatedAt,{linkVersion:info().links.version})
    store.saveNote(id,{date,text:'Новая',updatedAt:cleared.entry.updatedAt})
    assert.equal(info().links,undefined)
    assert.equal(store.public(kept).entry.thoughts,'Новая')
    clock += 86400000
    assert.ok(store.notes(id).every(n=>!n.links))
  } finally { store.close() }
})

test('legacy links match only unique text in the same work and never revoke ambiguous copies', async t => {
  const dir = scratch(t)
  let store = archive(dir)
  const origin = randomUUID()
  const key = sessionKey(store.signIn('setup', randomUUID(), '', origin))
  const { id, updatedAt } = await store.save(key, origin, null, { type: 'book', title: 'Книга', thoughts: 'Первая' })
  const date = '2026-02-01'
  const second = store.saveNote(id, { updatedAt, date, text: 'Повтор' })
  const third = store.saveNote(id, { updatedAt: second.entry.updatedAt, date, text: 'Повтор' })
  const publish = noteId => store.share(id, { fields: ['thoughts'], noteId, updatedAt: third.entry.updatedAt }).url.slice(3)
  const unique = publish('initial')
  const ambiguous = publish(second.id)
  store.close()
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  db.exec('DROP INDEX shared_notes; ALTER TABLE shares DROP COLUMN noteRef')
  db.close()
  store = archive(dir)
  try {
    const notes = store.notes(id)
    assert.ok(notes.every(note => note.uncertainLinks))
    const first = notes.find(note => note.id === 'initial')
    assert.equal(first.links.count, 1)
    assert.equal(notes.filter(note => note.links).length, 1)
    store.removeNote(id, first.id, third.entry.updatedAt, { linkVersion: first.links.version, revokeLinks: true })
    assert.throws(() => store.public(unique), { status: 404 })
    assert.equal(store.public(ambiguous).entry.thoughts, 'Повтор')
  } finally { store.close() }
})
