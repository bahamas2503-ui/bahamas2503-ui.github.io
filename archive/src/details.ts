import type { CatalogEntry, Entry } from './types'
import { api, ApiError } from './ui'

// Only keep recent panels. Cache hits must match the catalogue revision exactly.
const recent = new Map<string, Entry>()
const pending = new Map<string, Promise<Entry>>()

export function rememberDetails(entry: Entry): CatalogEntry {
  recent.delete(entry.id)
  recent.set(entry.id, entry)
  if (recent.size > 24) recent.delete(recent.keys().next().value!)
  const { description, thoughts, recommendation, ...summary } = entry
  return summary
}

export function forgetDetails(id: string) {
  recent.delete(id)
}

export function cachedDetails(item: CatalogEntry) {
  const cached = recent.get(item.id)
  return cached?.updatedAt === item.updatedAt ? cached : undefined
}

export function loadDetails(item: CatalogEntry): Promise<Entry> {
  const cached = cachedDetails(item)
  if (cached) return Promise.resolve(cached)
  const key = item.id + ':' + item.updatedAt
  const loading = pending.get(key)
  if (loading) return loading
  const request = api<Entry>('entries/' + encodeURIComponent(item.id)).then(entry => {
    if (entry.id !== item.id || entry.updatedAt !== item.updatedAt)
      throw new ApiError(409, 'Карточка изменилась. Обновите страницу.')
    rememberDetails(entry)
    return entry
  }).finally(() => pending.delete(key))
  pending.set(key, request)
  return request
}
