import { prose } from './typography'
import { coverUrl } from './covers'
import type { CatalogEntry as Entry } from './types'
import { escape, go, icon, types } from './ui'

const normalize = (s: string) => s.toLowerCase().replaceAll('ё', 'е')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const title = (e: Entry) => normalize(e.title).replace(/ (?:часть|том|книга|сезон) (?:\d+|[ivx]+)$/, '')
const creators = (e: Entry) => e.creator.split(/[,;·]/).map(s => s.trim()).filter(Boolean)

function relatedEntries(item: Entry, entries: Entry[]) {
  const name = title(item)
  const people = new Set(creators(item).map(normalize).filter(Boolean))
  const genres = new Set(item.genres.map(normalize).filter(Boolean))
  const frequency = new Map<string, number>()
  for (const entry of entries) {
    for (const genre of new Set(entry.genres.map(normalize))) {
      frequency.set(genre, (frequency.get(genre) ?? 0) + 1)
    }
  }

  const matches = []
  for (const other of entries) {
    if (item.id === other.id) continue
    const base = title(other)
    const sameName = !!name && name === base
    const person = creators(other).find(s => people.has(normalize(s)))
    const shared = other.genres.filter(g => genres.has(normalize(g)))
    if (!sameName && !person && !shared.length) continue

    // Prefer specific matches over a broad genre covering much of the archive.
    const sameType = item.type === other.type
    const specificity = shared.reduce((sum, g) =>
      sum + 1 / Math.sqrt(frequency.get(normalize(g))!), 0)
    const score = specificity / Math.max(genres.size, other.genres.length, 1)
      + (sameType ? .05 : 0)
    const distance = item.year && other.year ? Math.abs(item.year - other.year) : Infinity
    let reason = person || shared.slice(0, 2).join(' · ')
    if (sameName) {
      reason = sameType && normalize(item.title) !== normalize(other.title)
        ? 'Другая часть' : creators(other)[0] || 'Совпадает название'
    }
    const priority = sameName ? 2 : person ? 1 : 0
    matches.push({ other, priority, score, reason, distance, base })
  }
  matches.sort((a, b) => b.priority - a.priority || b.score - a.score || a.distance - b.distance)

  // When the link is only a genre, avoid filling the rail with one franchise.
  const seen = new Set<string>()
  const picks = []
  for (const match of matches) {
    const prefix = match.base.split(' ').slice(0, 2).join(' ')
    const key = prefix.length >= 9 ? prefix : match.base
    if (!match.priority && seen.has(key)) continue
    seen.add(key)
    picks.push(match)
    if (picks.length === 3) break
  }
  return picks
}

export function relatedPanel(item: Entry, entries: Entry[]) {
  const items = relatedEntries(item, entries)
  if (!items.length) return
  const panel = document.createElement('aside')
  panel.className = 'related'
  panel.setAttribute('aria-labelledby', 'related-heading')
  panel.innerHTML = '<h3 id="related-heading">Связанные карточки</h3>'
  for (const { other, reason } of items) {
    const button = document.createElement('button')
    button.className = 'related-item'
    button.dataset.entryId = other.id
    button.innerHTML = `
      <span class="related-cover">${icon(other.type)}</span>
      <span class="related-text">
        <small>${types[other.type]}${other.year ? ' · ' + other.year : ''}</small>
        <b>${prose(other.title)}</b>
        <span>${escape(reason)}</span>
      </span>`
    if (other.cover) {
      const img = document.createElement('img')
      img.alt = ''
      img.draggable = false
      img.onerror = () => img.remove()
      img.src = coverUrl(other.cover, 120)
      button.querySelector('.related-cover')!.append(img)
    }
    button.onclick = () => go('work/' + other.id)
    panel.append(button)
  }
  return panel
}
