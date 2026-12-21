import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID, randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto'
import { createTops } from './tops.mjs'
import { createCatalog } from './catalog.mjs'
import { resize, thumbnails, widths } from './thumbnails.mjs'
import { coverService } from './covers.mjs'
import starterWorks from './genres.json' with { type: 'json' }

const day = 86_400_000
const types = ['book', 'film', 'series', 'play', 'other']
const optional = ['type', 'description', 'creator', 'thoughts', 'rating', 'recommendation']
const token = () => randomBytes(32).toString('hex')
const digest = value => createHash('sha256').update(value).digest('hex')
const validRating = rating => rating === null || (Number.isInteger(rating) && rating >= 1 && rating <= 10)
const normalize = title => title.trim().replace(/\s+/gu, ' ').normalize().toLowerCase()

export function fail(status, error = 'Запись не найдена', extra = {}) {
  throw Object.assign(new Error(error), { status, body: { error, ...extra } })
}

function check(ok) {
  if (!ok) fail(400, 'Проверьте заполнение полей')
}

function field(value = '', max = 100000) {
  check(typeof value === 'string' && value.length <= max && !value.includes('\0'))
  return value
}

function starterGenres(title, type) {
  return starterWorks.find(work => work.title === title && work.type === type)?.genres.slice() ?? []
}

function readEntry(row) {
  const entry = JSON.parse(row.json)
  entry.activityDate ??= null
  entry.genres ??= starterGenres(entry.title, entry.type)
  return entry
}

function visibleEntry({ notes, thoughtOrder, thoughtCreatedAt, ...entry }) {
  return entry
}

function entryNotes(entry) {
  const notes = entry.notes?.slice() ?? []
  if (entry.thoughts?.trim()) notes.push({
    ...(entry.thoughtCreatedAt != null && { createdAt: entry.thoughtCreatedAt }),
    id: 'initial', date: entry.thoughtDate ?? null, text: entry.thoughts, order: entry.thoughtOrder ?? 0
  })
  return notes.map(note => ({ ...note, entryId: entry.id }))
}

// The first slot may be reused after deletion. Its order belongs to one generation only.
const noteRef = note => note.id === 'initial' ? 'initial-' + note.order : note.id
const fold = value => normalize(value).replaceAll('ё', 'е')

function excerpt(text, term) {
  if (term) {
    // Whitespace in a query can span paragraphs. Keep the match in the first
    // visible line even when the preview is clamped on a narrow phone.
    const line = text.trim().replace(/\s+/gu, ' ').normalize()
    const index = fold(line).indexOf(term)
    if (index >= 0) {
      const prefix = Array.from(line.slice(Math.max(0, index - 50), index))
      if (prefix.length > 24) {
        const context = prefix.slice(-24).join('').replace(/^\S*\s/u, '')
        return '…' + context + Array.from(line.slice(index, index + 460)).slice(0, 230).join('')
      }
      if (text.length > 100) text = line
    }
  }
  return Array.from(text.slice(0, 520)).slice(0, 260).join('')
}

function sortedNotes(notes, preview = false, term = '') {
  return notes.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.order - a.order)
    .map(({ order, text, ...note }) => ({
      ...note, text: preview ? excerpt(text, term) : text
    }))
}

function genreList(values) {
  check(Array.isArray(values) && values.length <= 12)
  const genres = new Map()
  for (const value of values) {
    const genre = field(value).trim()
    check(genre && genre.length <= 50)
    const key = normalize(genre)
    if (!genres.has(key)) genres.set(key, genre)
  }
  return [...genres.values()]
}

function validYear(year) {
  return year === null || (Number.isInteger(year) && year >= 1000 && year <= 9999)
}

function validDay(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, date] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date)).toISOString().slice(0, 10) === value
}

function collectionFilter(value) {
  if (value === null) return null
  check(value && typeof value === 'object' && !Array.isArray(value))
  const { type, year } = value
  check((type === '' || types.includes(type)) && validYear(year))
  check(typeof value.genre === 'string')
  const genre = field(value.genre).trim()
  const { rating, minRating } = value
  check(genre.length <= 50 && (type || year || genre || rating !== undefined))
  if (rating !== undefined) check(Number.isInteger(rating) && rating >= 0 && rating <= 10)
  if (minRating !== undefined) check(typeof minRating === 'boolean' && (!minRating || rating > 0))
  const filter = { type, year, genre }
  if (rating !== undefined) {
    filter.rating = rating
    if (minRating !== undefined) filter.minRating = minRating
  }
  return filter
}

export function archive(directory, now = Date.now) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, 'archive.sqlite'))
  const covers = coverService()
  // Keep the original row briefly in memory only. Shares are revoked permanently.
  const deletions = new Map()
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS imported (id INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT, hash BLOB);
    CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, expires INTEGER, originKey TEXT);
    CREATE TABLE IF NOT EXISTS entries (
      id TEXT, name TEXT, type TEXT, created INTEGER, updated INTEGER, json TEXT,
      path TEXT, image BLOB, PRIMARY KEY(id)
    );
    CREATE INDEX IF NOT EXISTS titles ON entries(type,name);
    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, normalized TEXT UNIQUE NOT NULL, filter TEXT
    );
    CREATE TABLE IF NOT EXISTS collection_entries (
      collection TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      entry TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
      PRIMARY KEY(collection, entry)
    );
    CREATE INDEX IF NOT EXISTS by_entry ON collection_entries(entry);
    CREATE TABLE IF NOT EXISTS diary_order (position INTEGER NOT NULL);
    INSERT INTO diary_order SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM diary_order);
    CREATE TABLE IF NOT EXISTS shares (
      id TEXT PRIMARY KEY, key TEXT UNIQUE, entry TEXT, expiresAt INTEGER, json TEXT, image BLOB
    );
  `)
  const sql = query => db.prepare(query)
  if (!sql('PRAGMA table_info(sessions)').all().some(column => column.name === 'originKey')) {
    db.exec(`
      BEGIN;
      DELETE FROM sessions;
      ALTER TABLE sessions ADD COLUMN originKey TEXT;
      UPDATE shares SET json=json_remove(json, '$.cover');
      COMMIT;
    `)
  }
  if (!sql('PRAGMA table_info(shares)').all().some(column => column.name === 'noteRef')) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('ALTER TABLE shares ADD COLUMN noteRef TEXT')
      // Older snapshots only stored the shared text. Never guess between duplicates.
      const legacy = sql(`SELECT s.id, s.json, e.json AS work FROM shares s JOIN entries e
        ON e.id=s.entry WHERE s.expiresAt>? AND json_extract(s.json,'$.thoughts') IS NOT NULL`)
      const bind = sql('UPDATE shares SET noteRef=? WHERE id=?')
      for (const row of legacy.all(now())) {
        const { thoughts } = JSON.parse(row.json)
        const matches = entryNotes(JSON.parse(row.work)).filter(note => note.text === thoughts)
        bind.run(matches.length === 1 ? noteRef(matches[0]) : 'unknown', row.id)
      }
      db.exec('COMMIT')
    } finally {
      if (db.isTransaction) db.exec('ROLLBACK')
    }
  }
  db.exec('CREATE INDEX IF NOT EXISTS shared_notes ON shares(entry,noteRef,expiresAt)')
  const catalog = createCatalog(db)
  const images = thumbnails(db)
  const tops = createTops(db, { now, check, field, fail, token, digest, day })
  const owner = () => sql('SELECT * FROM owner').get()
  const imageSession = key => sql('SELECT originKey FROM sessions WHERE key=? AND expires>?').get(key, now())?.originKey
  const session = (key, originKey) => !!originKey && imageSession(key) === originKey

  function signIn(mode, password, oldKey, originKey) {
    const account = owner()
    if (mode === 'setup' && account) fail(409, 'Пароль уже установлен')
    if (typeof password !== 'string' || password.trim().length < 10 || password.length > 256)
      fail(400, 'Введите пароль от 10 до 256 символов')
    const salt = account?.salt || token()
    const hash = scryptSync(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 })
    if (mode === 'setup') sql('INSERT INTO owner VALUES(1,?,?)').run(salt, hash)
    else if (!account || !timingSafeEqual(hash, account.hash)) fail(401, 'Неверный пароль')
    const value = token()
    sql('DELETE FROM sessions WHERE expires<=? OR key=?').run(now(), oldKey)
    sql('DELETE FROM shares WHERE expiresAt<=?').run(now())
    tops.purge()
    sql('INSERT INTO sessions VALUES(?,?,?)').run(digest(value), now() + 30 * day, originKey)
    return value
  }

  function find(id) {
    const row = sql('SELECT * FROM entries WHERE id=?').get(id)
    if (!row) fail(404)
    return { entry: readEntry(row), image: row.image }
  }

  const nextOrder = () => sql('UPDATE diary_order SET position=position+1 RETURNING position').get().position

  function detail(id) {
    const row = sql('SELECT json FROM entries WHERE id=?').get(id)
    if (!row) fail(404)
    const entry = readEntry(row)
    entry.noteCount ??= entryNotes(entry).length
    return entry
  }

  async function save(key, originKey, id, data, importedAt) {
    const title = field(data.title, 300).trim()
    const { type, rating = null, cover = '' } = data
    check(title && types.includes(type) && typeof cover === 'string')
    check(validRating(rating))
    const original = id && find(id)
    const year = data.year === undefined ? original?.entry.year ?? null : data.year
    check(validYear(year))
    const activityDate = data.activityDate === undefined ? original?.entry.activityDate ?? null : data.activityDate
    check(activityDate === null || validDay(activityDate))
    const genres = data.genres === undefined
      ? original?.entry.genres ?? (importedAt === undefined ? [] : starterGenres(title, type))
      : genreList(data.genres)
    const entry = {
      id: id || randomUUID(), title, type, year, activityDate, genres, creator: field(data.creator, 1000),
      description: field(data.description === undefined ? original?.entry.description : data.description),
      thoughts: field(data.thoughts === undefined ? original?.entry.thoughts : data.thoughts),
      recommendation: field(data.recommendation === undefined ? original?.entry.recommendation : data.recommendation),
      rating, cover
    }
    if (original?.entry.notes) entry.notes = original.entry.notes
    if (data.thoughtDate !== undefined) check(data.thoughtDate === null || validDay(data.thoughtDate))
    if (entry.thoughts.trim()) {
      entry.thoughtDate = data.thoughtDate === undefined ? original?.entry.thoughtDate ?? null : data.thoughtDate
      entry.thoughtOrder = original?.entry.thoughtOrder
      entry.thoughtCreatedAt = original?.entry.thoughtCreatedAt
    }
    entry.noteCount = entryNotes(entry).length
    if (original && (data.updatedAt !== undefined || data.activityDate !== undefined ||
        data.thoughts !== undefined || data.thoughtDate !== undefined) && original.entry.updatedAt !== data.updatedAt)
      fail(409, 'Карточка изменилась. Откройте её заново')
    if (original?.entry.thoughts?.trim() && !entry.thoughts.trim())
      fail(400, 'Удалите запись в разделе «Мои мысли»')
    let variants
    let image = null
    if (cover && cover === original?.entry.cover) image = original.image
    else if (cover) {
      try {
        image = await covers.resolve(cover)
        variants = await resize(image)
        entry.cover = '/api/images/' + randomUUID()
      } catch {
        fail(400, 'Не удалось прочитать обложку. Выберите другую или уберите изображение')
      }
    }
    if (importedAt === undefined && !session(key, originKey)) fail(401, 'Войдите снова')
    if (id && detail(id).updatedAt !== original.entry.updatedAt)
      fail(409, 'Карточка изменилась. Откройте её заново')
    const name = normalize(title)
    if (data.separate !== true && (!original || original.entry.type !== type || normalize(original.entry.title) !== name)) {
      const other = sql('SELECT id FROM entries WHERE type=? AND name=? AND id<>?').get(type, name, entry.id)
      if (other) fail(409, 'Такое произведение уже есть', { id: other.id })
    }
    entry.updatedAt = importedAt ?? Math.max(now(), (original?.entry.updatedAt ?? 0) + 1)
    db.exec('SAVEPOINT save_entry')
    try {
      if (entry.thoughts.trim() && !original?.entry.thoughts?.trim()) {
        entry.thoughtOrder = nextOrder()
        if (importedAt === undefined) entry.thoughtCreatedAt = now()
      }
      sql(`INSERT INTO entries VALUES(?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name, type=excluded.type, updated=excluded.updated,
           json=excluded.json, path=excluded.path, image=excluded.image`)
        .run(entry.id, name, type, entry.updatedAt, entry.updatedAt, JSON.stringify(entry), entry.cover, image)
      catalog.add(entry)
      if (variants) images.save(entry.cover, variants)
      db.exec('RELEASE save_entry')
    } catch (error) {
      db.exec('ROLLBACK TO save_entry; RELEASE save_entry')
      throw error
    }
    if (original && original.entry.cover !== entry.cover) images.forget(original.entry.cover)
    return visibleEntry(entry)
  }

  function changeEntry(entryId, updatedAt, apply) {
    check(Number.isSafeInteger(updatedAt))
    db.exec('BEGIN IMMEDIATE')
    try {
      const entry = detail(entryId)
      if (entry.updatedAt !== updatedAt) fail(409, 'Карточка изменилась. Откройте её заново')
      const result = apply(entry)
      entry.updatedAt = Math.max(now(), entry.updatedAt + 1)
      sql('UPDATE entries SET updated=?,json=? WHERE id=?').run(entry.updatedAt, JSON.stringify(entry), entryId)
      catalog.add(entry)
      db.exec('COMMIT')
      return { entry: visibleEntry(entry), result }
    } finally {
      if (db.isTransaction) db.exec('ROLLBACK')
    }
  }

  function setRating(entryId, { rating, updatedAt }) {
    check(validRating(rating))
    return changeEntry(entryId, updatedAt, entry => {
      entry.rating = rating
    }).entry
  }

  function changeNote(entryId, id, updatedAt, apply) {
    const { entry, result } = changeEntry(entryId, updatedAt, entry => {
      const previous = id === undefined ? undefined : entryNotes(entry).find(note => note.id === id)
      if (id !== undefined && !previous) fail(404)
      const noteId = apply(entry, previous)
      entry.noteCount = entryNotes(entry).length
      return noteId
    })
    return { entry, id: result }
  }

  function saveNote(entryId, { id, date, text, updatedAt }) {
    check(field(text).trim() && (id === undefined || typeof id === 'string'))
    return changeNote(entryId, id, updatedAt, (entry, previous) => {
      check(validDay(date) || (date === null && previous?.date === null))
      const order = previous?.order ?? nextOrder()
      const createdAt = previous ? previous.createdAt : now()
      id ??= entry.thoughts?.trim() ? randomUUID() : 'initial'
      if (id === 'initial') {
        entry.thoughts = text
        entry.thoughtDate = date
        entry.thoughtOrder = order
        entry.thoughtCreatedAt = createdAt
      } else {
        entry.notes ??= []
        const note = { id, date, text, order, createdAt }
        if (previous) entry.notes[entry.notes.findIndex(item => item.id === id)] = note
        else entry.notes.push(note)
      }
      return id
    })
  }

  function activeLinks(entryId) {
    const groups = new Map()
    const rows = sql(`SELECT id,noteRef FROM shares WHERE entry=? AND noteRef IS NOT NULL
      AND expiresAt>? ORDER BY id`).all(entryId, now())
    for (const { id, noteRef } of rows) {
      if (!groups.has(noteRef)) groups.set(noteRef, [])
      groups.get(noteRef).push(id)
    }
    return groups
  }

  function notesForWork(entryId) {
    const notes = entryNotes(detail(entryId))
    const links = activeLinks(entryId)
    for (const note of notes) {
      const ids = links.get(noteRef(note))
      if (ids) note.links = { count: ids.length, version: digest(ids.join(',')) }
      if (links.has('unknown')) note.uncertainLinks = true
    }
    return sortedNotes(notes)
  }

  function removeNote(entryId, id, updatedAt, { linkVersion, revokeLinks = false } = {}) {
    check(typeof id === 'string' && typeof revokeLinks === 'boolean')
    return changeNote(entryId, id, updatedAt, (entry, previous) => {
      const ref = noteRef(previous)
      const ids = activeLinks(entryId).get(ref)
      // Shares can change in another tab without changing the work revision.
      if (ids && linkVersion !== digest(ids.join(',')))
        fail(409, 'Ссылки изменились. Проверьте запись ещё раз.')
      if (ids && revokeLinks) sql('DELETE FROM shares WHERE entry=? AND noteRef=?').run(entryId, ref)
      if (id === 'initial') {
        entry.thoughts = ''
        delete entry.thoughtDate
        delete entry.thoughtOrder
        delete entry.thoughtCreatedAt
      } else {
        entry.notes = entry.notes.filter(note => note.id !== id)
      }
      return id
    })
  }

  const collectionQuery = `SELECT id, name, filter,
    (SELECT json_group_array(entry) FROM collection_entries WHERE collection=collections.id) AS entryIds
    FROM collections`
  const readCollection = row => ({
    id: row.id, name: row.name, filter: JSON.parse(row.filter), entryIds: JSON.parse(row.entryIds)
  })

  function createCollection({ name, filter = null }) {
    name = field(name).trim()
    check(name && name.length <= 100)
    filter = collectionFilter(filter)
    const id = randomUUID()
    const result = sql('INSERT INTO collections VALUES(?,?,?,?) ON CONFLICT(normalized) DO NOTHING')
      .run(id, name, normalize(name), filter && JSON.stringify(filter))
    if (!result.changes) fail(409, 'Коллекция с таким названием уже есть')
    return { id, name, filter, entryIds: [] }
  }

  function setMembership(id, entry, included) {
    check(typeof included === 'boolean')
    const row = sql('SELECT filter FROM collections WHERE id=?').get(id)
    if (!row) fail(404, 'Коллекция не найдена')
    if (row.filter) fail(400, 'Состав этой коллекции определяется фильтром')
    if (!sql('SELECT id FROM entries WHERE id=?').get(entry)) fail(404)
    if (included) sql('INSERT OR IGNORE INTO collection_entries VALUES(?,?)').run(id, entry)
    else sql('DELETE FROM collection_entries WHERE collection=? AND entry=?').run(id, entry)
    return readCollection(sql(collectionQuery + ' WHERE id=?').get(id))
  }

  function share(id, { fields, updatedAt, noteId }) {
    const { entry, image } = find(id)
    if (entry.updatedAt !== updatedAt) fail(409, 'Карточка изменилась. Проверьте предпросмотр заново')
    check(Array.isArray(fields) && fields.every(f => [...optional, 'title', 'cover'].includes(f)))
    let ref = null
    if (fields.includes('thoughts')) {
      const notes = entryNotes(entry)
      check(noteId !== undefined || notes.length <= 1)
      const note = noteId === undefined ? notes[0] : notes.find(item => item.id === noteId)
      check(noteId === undefined || note)
      entry.thoughts = note?.text ?? ''
      if (note) ref = noteRef(note)
    }
    const snapshot = { title: entry.title }
    for (const field of optional)
      if (fields.includes(field) && entry[field] !== null && entry[field] !== '') snapshot[field] = entry[field]
    const secret = token()
    const shareId = randomUUID()
    const expiresAt = now() + day
    sql('INSERT INTO shares(id,key,entry,expiresAt,json,image,noteRef) VALUES(?,?,?,?,?,?,?)')
      .run(shareId, digest(secret), id, expiresAt, JSON.stringify(snapshot), image, ref)
    return { id: shareId, url: '/s/' + secret, expiresAt }
  }

  return {
    close: () => db.close(),
    async importSeed() {
      db.exec('BEGIN IMMEDIATE')
      try {
        if (sql('SELECT id FROM imported').get()) return 0
        const entries = JSON.parse(readFileSync(join(directory, 'seed.json'), 'utf8'))
        check(Array.isArray(entries) && entries.length)
        const start = now()
        let count = 0
        for (const [i, entry] of entries.entries()) {
          const matches = sql('SELECT json FROM entries WHERE name=? AND type=?').all(normalize(entry.title), entry.type)
          if (matches.some(row => normalize(JSON.parse(row.json).creator) === normalize(entry.creator || ''))) continue
          if (entry.cover) {
            check(/^\/seed\/covers\/[\p{L}\p{N}_. -]+\.jpe?g$/iu.test(entry.cover))
            entry.cover = 'data:image/jpeg;base64,' + readFileSync(join(directory, entry.cover.slice(6)), 'base64')
          }
          await save(null, null, null, { ...entry, separate: true }, start - i)
          count++
        }
        sql('INSERT INTO imported VALUES(1)').run()
        db.exec('COMMIT')
        return count
      } finally {
        if (db.isTransaction) db.exec('ROLLBACK')
      }
    },
    setup: () => !owner(),
    signIn, session, imageSession, save, setRating, share, tops,
    createCollection, setMembership, saveNote, removeNote,
    detail: id => visibleEntry(detail(id)),
    notes: notesForWork,
    diary(query = '') {
      check(typeof query === 'string')
      const term = fold(field(query))
      const notes = []
      for (const row of sql('SELECT json FROM entries ORDER BY rowid DESC').iterate()) {
        const entry = JSON.parse(row.json)
        const match = !term || fold(entry.title).includes(term) || fold(entry.creator ?? '').includes(term)
        for (const note of entryNotes(entry))
          if (match || fold(note.text).includes(term)) notes.push(note)
      }
      return sortedNotes(notes, true, term)
    },
    catalog: () => catalog.list().map(readEntry),
    searchEntries: query => {
      check(typeof query === 'string')
      return catalog.search(field(query))
    },
    backfill: images.backfill,
    collections: () => sql(collectionQuery + ' ORDER BY rowid DESC').all().map(readCollection),
    collectionCount(id) {
      // Only manually added entries have rows in collection_entries (indexed by entry).
      const row = sql(`SELECT (SELECT count(*) FROM collection_entries WHERE entry=entries.id) AS count
        FROM entries WHERE id=?`).get(id)
      if (!row) fail(404)
      return row
    },
    removeCollection(id) {
      if (!sql('DELETE FROM collections WHERE id=?').run(id).changes) fail(404, 'Коллекция не найдена')
    },
    logout: key => sql('DELETE FROM sessions WHERE key=?').run(key),
    list: () => sql('SELECT json FROM entries ORDER BY updated DESC,rowid DESC')
      .all().map(row => visibleEntry(readEntry(row))),
    remove(id, updatedAt, undoSession) {
      check(Number.isSafeInteger(updatedAt))
      db.exec('BEGIN IMMEDIATE')
      try {
        const row = sql('SELECT * FROM entries WHERE id=?').get(id)
        if (!row) fail(404)
        if (row.updated !== updatedAt) fail(409, 'Карточка изменилась. Откройте её заново')
        const memberships = undoSession && sql('SELECT collection FROM collection_entries WHERE entry=?').all(id)
        const positions = tops.detach(id)
        sql('DELETE FROM shares WHERE entry=?').run(id)
        sql('DELETE FROM entries WHERE id=?').run(id)
        db.exec('COMMIT')
        images.forget(row.path)
        if (!undoSession) return {}
        const undo = token()
        const ttl = 12000
        deletions.set(undo, { row, memberships, positions, undoSession, expires: now() + ttl })
        setTimeout(() => deletions.delete(undo), ttl).unref()
        return { undo }
      } finally {
        if (db.isTransaction) db.exec('ROLLBACK')
      }
    },
    restore(id, undo, session) {
      const item = deletions.get(undo)
      if (!item || item.row.id !== id || item.undoSession !== session || item.expires <= now())
        fail(410, 'Срок отмены удаления истёк.')
      const { row, memberships } = item
      db.exec('BEGIN IMMEDIATE')
      try {
        sql('INSERT INTO entries VALUES(?,?,?,?,?,?,?,?)')
          .run(id, row.name, row.type, row.created, row.updated, row.json, row.path, row.image)
        catalog.add(readEntry(row))
        tops.restore(item.positions)
        const add = sql('INSERT INTO collection_entries SELECT id, ? FROM collections WHERE id=?')
        for (const { collection } of memberships) add.run(id, collection)
        db.exec('COMMIT')
        if (row.image) images.ensure(row.path).catch(() => {})
        deletions.delete(undo)
        return visibleEntry(readEntry(row))
      } finally {
        if (db.isTransaction) db.exec('ROLLBACK')
      }
    },
    shares(id) {
      find(id)
      return sql('SELECT id,expiresAt FROM shares WHERE entry=? AND expiresAt>? ORDER BY expiresAt DESC')
        .all(id, now())
    },
    revoke(id) {
      if (!sql('DELETE FROM shares WHERE id=?').run(id).changes) fail(404)
    },
    public(secret, image, index) {
      const time = now()
      const key = digest(secret)
      if (!image || index !== undefined) {
        const snapshot = tops.public(key, time, index)
        if (snapshot) return snapshot
        if (index !== undefined) fail(404)
      }
      const row = sql('SELECT ' + (image ? 'image' : 'json,expiresAt,image IS NOT NULL AS hasImage') + ' FROM shares WHERE key=? AND expiresAt>?')
        .get(key, time)
      if (!row || (image && !row.image)) fail(404, 'Ссылка недоступна. Попросите отправителя прислать новую')
      if (image) return row.image
      const entry = JSON.parse(row.json)
      entry.cover = row.hasImage ? '/api/public/' + secret + '/cover' : ''
      return { entry, expiresAt: row.expiresAt, now: time }
    },
    async thumbnail(path, width) {
      check(widths.includes(width))
      const cached = images.read(path, width)
      if (cached) return cached
      await images.ensure(path)
      const image = images.read(path, width)
      if (!image) fail(404)
      return image
    },
    image(path) {
      const image = covers.get(path) || images.read(path)
      if (!image) fail(404)
      return image
    },
    async search(type, title) {
      check(types.includes(type) && field(title, 300).trim())
      try { return await covers.search(type, title.trim()) }
      catch { fail(502, 'Поиск обложек временно недоступен') }
    }
  }
}

export const sessionKey = digest
