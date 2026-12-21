import type { CatalogEntry } from './types'
import { api } from './ui'
import { escape, prose } from './typography'

const labels = {
  creator: 'Автор', thoughts: 'Мои мысли',
  recommendation: 'Рекомендация', description: 'Описание'
}
type Hit = {
  id: string, rank: number, field: 'title' | keyof typeof labels, snippet?: string, noteId?: string
}
export type Match = Hit & { type: CatalogEntry['type'], order: number }

export function rankMatches(matches: Match[], excluded: ReadonlySet<string>) {
  const rank = (hit: Match) => hit.rank + Number(excluded.has(hit.type))
  return [...matches].sort((a, b) => rank(a) - rank(b) || a.order - b.order)
}

export async function findMatches(entries: CatalogEntry[], query: string, excluded: ReadonlySet<string>, signal: AbortSignal) {
  const hits = await api<Hit[]>('search', { query }, 'POST', signal)
  const types = new Map(entries.map(entry => [entry.id, entry.type]))
  const matches: Match[] = []
  // Keep the catalogue order when filters change, and ignore new rows from other tabs.
  hits.forEach((hit, order) => {
    const type = types.get(hit.id)
    if (type) matches.push({ ...hit, type, order })
  })
  return rankMatches(matches, excluded)
}

const fold = (text: string) => text.toLowerCase().replaceAll('ё', 'е')

export function highlighted(text: string, query: string, compact = false) {
  const term = fold(query.trim())
  const index = fold(text).indexOf(compact ? term.slice(0, 90) : term)
  if (index < 0 || !term) return prose(text)
  const length = compact ? Math.min(term.length, 90) : term.length
  if (!compact || index <= 16) return prose(text, index, length)
  const prefix = '…' + Array.from(text.slice(0, index)).slice(-14).join('')
  return prose(prefix + text.slice(index), prefix.length, length)
}

export function matchDetail(hit: Match, item: CatalogEntry, query: string, meta: string) {
  const field = hit.field ?? 'title'
  if (field === 'title') {
    const title = highlighted(item.title, query, item.title.length > 55)
    return `<b class="fragment">${title}</b><small>${escape(meta)}</small>`
  }
  const source = `<small>${escape(meta)} · ${labels[field]}</small>`
  const text = hit.snippet ?? item.creator
  return `<b>${prose(item.title)}</b>${source}<span class="fragment">${highlighted(text, query, true)}</span>`
}

// Keep the private search target in memory, separate from sharing and history.
let target: { id: string, noteId: string, query: string } | undefined
export function trackMatch(hit?: Match, query = '') {
  target = hit?.noteId ? { id: hit.id, noteId: hit.noteId, query } : undefined
}

export function matchedNote(id: string) {
  return target?.id === id ? target : undefined
}
