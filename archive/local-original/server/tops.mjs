import { randomUUID } from 'node:crypto'

const allowed = ['creator', 'year', 'rating', 'comment', 'description']

export function createTops(db, { now, check, field, fail, token, digest, day }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tops (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, intro TEXT NOT NULL,
      capacity INTEGER NOT NULL, items TEXT NOT NULL, updatedAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS top_shares (
      id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, top TEXT NOT NULL REFERENCES tops(id) ON DELETE CASCADE,
      expiresAt INTEGER NOT NULL, json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS top_links ON top_shares(top,expiresAt);
    CREATE TABLE IF NOT EXISTS top_snapshots (
      share TEXT NOT NULL REFERENCES top_shares(id) ON DELETE CASCADE,
      position INTEGER NOT NULL, entry TEXT NOT NULL, image BLOB,
      PRIMARY KEY(share,position)
    );
    CREATE INDEX IF NOT EXISTS snapshot_entries ON top_snapshots(entry);
  `)
  const sql = query => db.prepare(query)
  const read = ({ capacity, items, ...rest }) => ({ ...rest, limit: capacity, items: JSON.parse(items) })
  function current(id, version) {
    const row = sql('SELECT * FROM tops WHERE id=?').get(id)
    if (!row) fail(404, 'Топ не найден')
    if (version !== undefined && row.updatedAt !== version) fail(409, 'Топ изменился. Откройте его заново')
    return read(row)
  }

  function write(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      db.exec('COMMIT')
      return result
    } finally {
      if (db.isTransaction) db.exec('ROLLBACK')
    }
  }

  function save(id, data) {
    if (id) check(Number.isSafeInteger(data.updatedAt))
    const previous = id && current(id, data.updatedAt)
    const name = field(data.name, 120).trim()
    const intro = field(data.intro, 5000)
    const { limit } = data
    check(name && Number.isInteger(limit) && limit >= 1 && limit <= 30)
    check(Array.isArray(data.items) && data.items.length <= limit)
    const unique = new Set()
    const exists = sql('SELECT 1 FROM entries WHERE id=?')
    const items = data.items.map(item => {
      const entryId = field(item?.entryId, 100)
      check(entryId && !unique.has(entryId))
      unique.add(entryId)
      if (!exists.get(entryId)) fail(404, 'Произведение не найдено')
      return { entryId, comment: field(item.comment) }
    })
    id ??= randomUUID()
    const updatedAt = Math.max(now(), (previous?.updatedAt ?? 0) + 1)
    sql(`INSERT INTO tops(id,name,intro,capacity,items,updatedAt) VALUES(?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, intro=excluded.intro,
      capacity=excluded.capacity, items=excluded.items, updatedAt=excluded.updatedAt`)
      .run(id, name, intro, limit, JSON.stringify(items), updatedAt)
    return { id, name, intro, limit, items, updatedAt }
  }

  const purge = () => sql('DELETE FROM top_shares WHERE expiresAt<=?').run(now())
  function publish(id, { fields, versions, updatedAt }) {
    check(Number.isSafeInteger(updatedAt))
    const top = current(id, updatedAt)
    check(Array.isArray(fields) && fields.length <= allowed.length && fields.every(f => allowed.includes(f)))
    check(top.items.length && Array.isArray(versions) && versions.length === top.items.length)
    const lookup = sql('SELECT json FROM entries WHERE id=?')
    const items = top.items.map(({ entryId, comment }, index) => {
      const entry = JSON.parse(lookup.get(entryId).json)
      if (entry.updatedAt !== versions[index]) fail(409, 'Карточка изменилась. Проверьте предпросмотр заново')
      const result = { title: entry.title, cover: Boolean(entry.cover) }
      for (const key of fields) {
        const value = key === 'comment' ? comment : entry[key]
        if (value != null && value !== '') result[key] = value
      }
      return result
    })
    purge()
    const share = randomUUID()
    const secret = token()
    const expiresAt = now() + day
    sql('INSERT INTO top_shares(id,key,top,expiresAt,json) VALUES(?,?,?,?,?)')
      .run(share, digest(secret), id, expiresAt, JSON.stringify({ name: top.name, intro: top.intro, items }))
    // Freeze only the display thumbnail. Replacing the original removes its live thumbnails.
    const copy = sql(`INSERT INTO top_snapshots(share,position,entry,image)
      SELECT ?,?,e.id,t.w720 FROM entries e LEFT JOIN thumbnails t ON e.path=t.path
      WHERE e.id=? AND (e.path='' OR t.w720 IS NOT NULL)`)
    top.items.forEach(({ entryId }, i) => {
      if (!copy.run(share, i, entryId).changes) fail(409, 'Обложка ещё не готова. Повторите позже')
    })
    return { id: share, url: '/s/' + secret, expiresAt }
  }

  return {
    purge,
    list: () => sql('SELECT * FROM tops ORDER BY updatedAt DESC,rowid DESC').all().map(read),
    save: (id, data) => write(() => save(id, data)),
    remove: (id, { updatedAt }) => write(() => {
      check(Number.isSafeInteger(updatedAt))
      current(id, updatedAt)
      sql('DELETE FROM tops WHERE id=?').run(id)
      return {}
    }),
    publish: (id, data) => write(() => publish(id, data)),
    links(id) {
      current(id)
      return sql('SELECT id,expiresAt FROM top_shares WHERE top=? AND expiresAt>? ORDER BY expiresAt DESC').all(id, now())
    },
    revoke(id, share) {
      if (!sql('DELETE FROM top_shares WHERE top=? AND id=?').run(id, share).changes) fail(404)
      return {}
    },
    public(key, time, index) {
      if (index !== undefined)
        return sql(`SELECT image FROM top_snapshots s JOIN top_shares l ON l.id=s.share
          WHERE l.key=? AND l.expiresAt>? AND s.position=?`).get(key, time, index)?.image
      const row = sql('SELECT json,expiresAt FROM top_shares WHERE key=? AND expiresAt>?').get(key, time)
      if (row) return { top: JSON.parse(row.json), expiresAt: row.expiresAt, now: time }
    },
    // Called inside the entry deletion/undo transactions. Snapshots can outlive a lineup edit.
    detach(entryId) {
      sql('DELETE FROM top_shares WHERE id IN (SELECT share FROM top_snapshots WHERE entry=?)').run(entryId)
      const rows = sql(`SELECT tops.* FROM tops WHERE EXISTS (
        SELECT 1 FROM json_each(tops.items) WHERE json_extract(value,'$.entryId')=?)`).all(entryId)
      return rows.map(row => {
        const top = read(row)
        const index = top.items.findIndex(item => item.entryId === entryId)
        const [item] = top.items.splice(index, 1)
        save(top.id, top)
        return { id: top.id, index, item }
      })
    },
    restore(positions) {
      for (const { id, index, item } of positions) {
        const row = sql('SELECT * FROM tops WHERE id=?').get(id)
        if (!row) continue
        const top = read(row)
        if (top.items.length >= top.limit) continue
        top.items.splice(index, 0, item)
        save(id, top)
      }
    }
  }
}
