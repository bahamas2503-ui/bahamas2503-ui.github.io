import sharp from 'sharp'

export const widths = [120, 320, 720]

export async function resize(image) {
  return Promise.all(widths.map(width => sharp(image, { limitInputPixels: 32_000_000 })
    .resize({ width, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()))
}

export function thumbnails(db) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS image_path ON entries(path);
    CREATE TABLE IF NOT EXISTS thumbnails(path TEXT PRIMARY KEY, w120 BLOB, w320 BLOB, w720 BLOB);
    CREATE TRIGGER IF NOT EXISTS remove_image AFTER DELETE ON entries BEGIN
      DELETE FROM thumbnails WHERE path=old.path;
    END;
    CREATE TRIGGER IF NOT EXISTS replace_image AFTER UPDATE OF path ON entries WHEN old.path IS NOT new.path BEGIN
      DELETE FROM thumbnails WHERE path=old.path;
    END;
  `)
  const cache = new Map()
  let bytes = 0
  function evict(key) {
    bytes -= cache.get(key)?.length ?? 0
    cache.delete(key)
  }
  function forget(path) {
    for (const width of [0, ...widths]) evict(path + ':' + width)
  }
  const original = db.prepare('SELECT image FROM entries WHERE path=?')
  const variants = new Map(widths.map(width => [width, db.prepare(`SELECT w${width} AS image FROM thumbnails WHERE path=?`)]))
  function read(path, width = 0) {
    const key = path + ':' + width
    const image = cache.get(key) || (width ? variants.get(width) : original).get(path)?.image
    if (image) {
      evict(key)
      cache.set(key, image)
      bytes += image.length
      while (cache.size > 512 || bytes > 16 * 1024 * 1024) evict(cache.keys().next().value)
    }
    return image
  }
  const insert = db.prepare(`INSERT OR IGNORE INTO thumbnails SELECT ?,?,?,?
    WHERE EXISTS (SELECT 1 FROM entries WHERE path=?)`)
  const save = (path, images) => insert.run(path, ...images, path)
  const pending = new Map()
  async function generate(path) {
    const image = original.get(path)?.image
    if (!image) return
    const images = await resize(image)
    if (db.isOpen) save(path, images)
  }
  function ensure(path) {
    if (!pending.has(path)) pending.set(path, generate(path).finally(() => pending.delete(path)))
    return pending.get(path)
  }
  async function backfill() {
    // Process only one original at a time. Deleted and replaced paths cannot be reinserted.
    const next = db.prepare(`SELECT path FROM entries e WHERE path>?
      AND NOT EXISTS (SELECT 1 FROM thumbnails WHERE path=e.path) ORDER BY path LIMIT 1`)
    let path = ''
    while (db.isOpen && (path = next.get(path)?.path)) {
      try { await ensure(path) }
      catch { console.warn('Не удалось создать миниатюры обложки') }
    }
  }
  return { read, save, forget, ensure, backfill }
}
