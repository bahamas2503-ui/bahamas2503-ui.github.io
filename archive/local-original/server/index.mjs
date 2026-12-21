import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { archive, fail, sessionKey } from './archive.mjs'

const root = join(import.meta.dirname, '..')
const unavailable = `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ссылка недоступна</title>
</head><body>${readFileSync(join(root, 'src/unavailable.html'), 'utf8')}</body></html>`
const mime = { '.webp': 'image/webp', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

async function readJson(req, limit) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415, 'Ожидается JSON')
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > limit) fail(413, 'Слишком большой запрос')
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch {}
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Неверный формат запроса')
  return body
}

export function createArchiveServer({ directory = process.env.DATA_DIR || join(root, 'data'),
  dist = join(root, 'dist'), now = Date.now } = {}) {
  const store = archive(directory, now)
  store.backfill().catch(() => console.warn('Не удалось обработать обложки архива'))
  let attempts = []
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
    const send = (data, type = 'application/json; charset=utf-8') => {
      res.setHeader('Content-Type', type)
      res.end(type.startsWith('application/json') ? JSON.stringify(data) : data)
    }
    const { method, headers } = req
    const get = method === 'GET' || method === 'HEAD'
    const post = method === 'POST'
    try {
      const host = headers.host
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host)) fail(403, 'Недопустимый адрес')
      if (!get && ((headers.origin && headers.origin !== 'http://' + host) ||
          (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin')))
        fail(403, 'Недопустимый источник')
      if (!req.url.startsWith('/') || req.url.startsWith('//')) fail(400, 'Ошибка адреса')
      const { pathname: path, searchParams } = new URL(req.url, 'http://localhost')
      const forwarded = Object.keys(headers).some(h => /^(forwarded$|x-forwarded-|x-real-ip$|via$)/.test(h))
      if (forwarded && !(get && /^\/(?:s|assets|api\/public)\//.test(path))) fail(403, 'Доступ возможен только локально')
      const publicRoute = path.match(/^\/api\/public\/([^/]+)(\/cover(?:\/(0|[1-9]\d?))?)?$/)
      if (get && publicRoute) {
        const image = Boolean(publicRoute[2])
        return send(store.public(publicRoute[1], image, publicRoute[3]), image ? 'image/jpeg' : undefined)
      }
      if (get && path.startsWith('/s/')) {
        store.public(path.slice(3), false)
        return send(readFileSync(join(dist, 'index.html')), 'text/html; charset=utf-8')
      }
      if (get && !path.startsWith('/api/')) {
        if (path === '/' || path === '/index.html')
          return send(readFileSync(join(dist, 'index.html')), 'text/html; charset=utf-8')
        if (/^\/assets\/[\w.-]+$/.test(path) && mime[extname(path)]) {
          try { return send(readFileSync(join(dist, path)), mime[extname(path)]) }
          catch { fail(404) }
        }
        fail(404)
      }
      const key = sessionKey(headers.cookie?.match(/(?:^|;\s*)archive=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
      const cookie = (value = '') => res.setHeader('Set-Cookie',
        'archive=' + value + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' + (value ? 2592000 : 0))
      const localKey = headers['x-archive-key']
      const originKey = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(localKey)
        ? sessionKey(localKey) : null
      if (get && path === '/api/session') return send({ authenticated: !!store.session(key, originKey), setup: store.setup() })
      if (post && ['/api/setup', '/api/login'].includes(path)) {
        if (!originKey) fail(403, 'Отсутствует ключ браузера')
        if (req.socket.remoteAddress !== '127.0.0.1') fail(403, 'Вход возможен только локально')
        const { password } = await readJson(req, 4096)
        attempts = attempts.filter(time => now() - time < 60000)
        if (attempts.length >= 8) fail(429, 'Повторите вход через минуту')
        attempts.push(now())
        cookie(store.signIn(path.slice(5), password, key, originKey))
        attempts = []
        return send({})
      }
      if (get && /^\/api\/(images|choices)\/[\w-]+$/.test(path)) {
        if (!store.imageSession(key)) fail(401, 'Войдите в архив')
        if (searchParams.has('w')) {
          const values = searchParams.getAll('w')
          if (values.length !== 1 || !/^\d+$/.test(values[0]) || !path.startsWith('/api/images/'))
            fail(400, 'Неверный размер обложки')
          const image = await store.thumbnail(path, Number(values[0]))
          if (!store.imageSession(key)) fail(401, 'Войдите в архив')
          return send(image, 'image/jpeg')
        }
        return send(store.image(path), 'image/jpeg')
      }
      if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
      if (post && path === '/api/logout') {
        await readJson(req, 4096)
        store.logout(key)
        cookie()
        return send({})
      }
      if (get && path === '/api/tops') return send(store.tops.list())
      const top = path.match(/^\/api\/tops\/([\w-]+)$/)
      const links = path.match(/^\/api\/tops\/([\w-]+)\/shares$/)
      const link = path.match(/^\/api\/tops\/([\w-]+)\/shares\/([\w-]+)$/)
      if (get && links) return send(store.tops.links(links[1]))
      if ((post && (path === '/api/tops' || links)) || (method === 'PUT' && top) ||
          (method === 'DELETE' && (top || link))) {
        const body = await readJson(req, top || path === '/api/tops' ? 20 * 1024 * 1024 : 4096)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        if (links) return send(store.tops.publish(links[1], body))
        if (link) return send(store.tops.revoke(link[1], link[2]))
        if (method === 'DELETE') return send(store.tops.remove(top[1], body))
        return send(store.tops.save(top?.[1], body))
      }
      if (get && path === '/api/collections') return send(store.collections())
      const count = get && path.match(/^\/api\/entries\/([\w-]+)\/collection-count$/)
      if (count) return send(store.collectionCount(count[1]))
      const create = post && path === '/api/collections'
      const membership = method === 'PUT' && path.match(/^\/api\/collections\/([\w-]+)\/entries\/([\w-]+)$/)
      const deletion = method === 'DELETE' && path.match(/^\/api\/collections\/([\w-]+)$/)
      if (create || membership || deletion) {
        const body = await readJson(req, 4096)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        if (create) return send(store.createCollection(body))
        if (membership) return send(store.setMembership(membership[1], membership[2], body.included))
        store.removeCollection(deletion[1])
        return send({})
      }
      if (get && path === '/api/diary') return send(store.diary())
      const rating = method === 'PUT' && path.match(/^\/api\/entries\/([\w-]+)\/rating$/)
      if (rating) {
        const data = await readJson(req, 4096)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        return send(store.setRating(rating[1], data))
      }
      const notes = path.match(/^\/api\/entries\/([\w-]+)\/notes$/)
      if (get && notes) return send(store.notes(notes[1]))
      if (post && notes) {
        const data = await readJson(req, 610000)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        return send(store.saveNote(notes[1], data))
      }
      const note = method === 'DELETE' && path.match(/^\/api\/entries\/([\w-]+)\/notes\/([\w-]+)$/)
      if (note) {
        const { updatedAt, linkVersion, revokeLinks } = await readJson(req, 4096)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        return send(store.removeNote(note[1], note[2], updatedAt, { linkVersion, revokeLinks }))
      }
      if (get && path === '/api/catalog') return send(store.catalog())
      if (post && (path === '/api/search' || path === '/api/diary/search')) {
        const { query } = await readJson(req, 610000)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        if (typeof query !== 'string') fail(400, 'Проверьте заполнение полей')
        return send(path === '/api/search' ? store.searchEntries(query) : store.diary(query))
      }
      if (get && path === '/api/entries') return send(store.list())
      if (get && path === '/api/covers') return send(await store.search(searchParams.get('type'), searchParams.get('title')))
      const edit = path.match(/^\/api\/entries\/([\w-]+)$/)
      if (get && edit) return send(store.detail(edit[1]))
      if (method === 'DELETE' && edit) {
        const { updatedAt, allowUndo } = await readJson(req, 4096)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        return send(store.remove(edit[1], updatedAt, allowUndo === true ? key : undefined))
      }
      const restore = post && path.match(/^\/api\/entries\/([\w-]+)\/restore$/)
      if (restore) {
        const { undo } = await readJson(req, 4096)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        return send(store.restore(restore[1], undo, key))
      }
      if ((post && path === '/api/entries') || (method === 'PUT' && edit)) {
        const body = await readJson(req, 14 * 1024 * 1024)
        return send(await store.save(key, originKey, edit?.[1], body))
      }
      const shares = path.match(/^\/api\/entries\/([\w-]+)\/shares$/)
      if (get && shares) return send(store.shares(shares[1]))
      if (post && shares) {
        const data = await readJson(req, 4096)
        if (!store.session(key, originKey)) fail(401, 'Войдите в архив')
        return send(store.share(shares[1], data))
      }
      const revoke = path.match(/^\/api\/shares\/([\w-]+)$/)
      if (method === 'DELETE' && revoke) {
        store.revoke(revoke[1])
        return send({})
      }
      fail(404)
    } catch (error) {
      res.statusCode = error.body ? error.status : 500
      if (req.url.startsWith('/s/')) return send(unavailable, 'text/html; charset=utf-8')
      send(error.body || { error: 'Ошибка сервера' })
    }
  })
  server.on('close', store.close)
  return server
}

if (import.meta.main) {
  process.umask(0o077)
  const port = Number(process.env.PORT || 4173)
  createArchiveServer().listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
}
