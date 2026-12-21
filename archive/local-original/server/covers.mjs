import sharp from 'sharp'
import { randomUUID } from 'node:crypto'

const labels = { book: 'книга', film: 'фильм', series: 'телесериал', play: 'спектакль', other: '' }
const maxBytes = 8 * 1024 * 1024

async function request(url, limit) {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'error', headers: { 'User-Agent': 'CulturalArchive/1.0 (local archive cover search)' } })
  if (!response.ok) throw Error()
  const buffers = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > limit) throw Error()
    buffers.push(chunk)
  }
  return Buffer.concat(buffers)
}

async function encode(buffer) {
  if (!buffer.length || buffer.length > maxBytes) throw Error()
  const photo = sharp(buffer, { limitInputPixels: 32_000_000 })
  const { format } = await photo.metadata()
  if (!['jpeg', 'png', 'webp', 'gif', 'heif'].includes(format)) throw Error()
  return photo.rotate().resize(1000, 1400, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: 'white' }).jpeg({ quality: 87 }).toBuffer()
}

export function coverService() {
  const choices = new Map()
  function get(path) {
    const item = choices.get(path)
    if (item) return item.image
  }

  async function search(type, title) {
    const query = new URLSearchParams({
      action: 'query', generator: 'search', gsrsearch: title + ' ' + labels[type],
      gsrlimit: '4', prop: 'pageimages', pilicense: 'any', pithumbsize: '400', format: 'json'
    })
    const response = await request('https://ru.wikipedia.org/w/api.php?' + query, 1024 * 1024)
    const pages = Object.values(JSON.parse(response).query?.pages || {})
    const urls = new Set(pages.sort((a, b) => a.index - b.index).map(row => row.thumbnail?.source))
    const results = await Promise.allSettled([...urls].slice(0, 4).map(async value => {
      const url = new URL(value)
      if (!/^https:\/\/(?:thumb|upload)\.wikimedia\.org\/wikipedia\//.test(url.href)) throw Error()
      const image = await encode(await request(url, maxBytes))
      const path = '/api/choices/' + randomUUID()
      if (choices.size >= 96) choices.delete(choices.keys().next().value)
      choices.set(path, { image })
      return path
    }))
    return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
  }

  async function resolve(value) {
    const image = get(value)
    if (image) return image
    const match = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,([A-Za-z0-9+/]+=*)$/i.exec(value)
    if (!match) throw Error()
    return encode(Buffer.from(match[1], 'base64'))
  }

  return { get, search, resolve }
}
