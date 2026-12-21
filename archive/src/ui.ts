import { demo } from './demo'
import { escape, prose } from './typography'
export { escape } from './typography'
import type { Entry } from './types'

export const types = {
  book: 'Книга', film: 'Фильм', series: 'Сериал', play: 'Спектакль', other: 'Другое'
}

export function el<T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T {
  return root.querySelector<T>(selector)!
}

const paths = {
  diary: '<rect x="4" y="2.5" width="16" height="19" rx="1.5"/><path d="M8 3v18"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M7 2v6m10-6v6M3 10h18"/><circle cx="8" cy="15" r="1" fill="currentColor"/>',
  bookmark: '<path d="M5 3h14v18l-7-5-7 5z"/>',
  collections: '<path d="M3 5v15h4V5zM10 5v15h3V5zM16 5l4 15 3-1-4-15z"/>',
  book: '<path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15"/>',
  film: '<rect x="2" y="3" width="20" height="18" rx="1"/><path d="M2 7h20M2 17h20M8.7 3v4m6.6-4v4M8.7 17v4m6.6-4v4"/>',
  series: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/>',
  play: '<g transform="rotate(-12 12 12)" stroke-linejoin="round"><path d="M3 3q9 4 18 0v7c0 6-5 12-9 12S3 16 3 10z"/><path fill="currentColor" stroke="none" d="M5.5 9q3-2 5 1-3 2-5-1m13 0q-3-2-5 1 3 2 5-1M7 13q5 3 10 0-5 10-10 0"/></g>',
  other: '<g fill="currentColor" stroke="none"><circle cx="4" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="20" cy="12" r="1.6"/></g>',
  check: '<path pathLength="1" d="m3 12 6 6L21 6"/>',
  star: '<path vector-effect="non-scaling-stroke" stroke-width="1" stroke-linejoin="round" d="m12 2 3.1 6.4 7.1 1-5.1 5 1.2 7.1L12 18.2l-6.3 3.3 1.2-7.1-5.1-5 7.1-1z"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 6 6"/>',
  reset: '<path d="M4 4v6h6M4 10a8.3 8.3 0 1 1 .8 6"/>',
  filter: '<path d="M2 7h5m5 0h10M2 17h10m5 0h5"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
  edit: '<path d="m3 21 1-5L17.5 2.5l4 4L8 20zM15 5l4 4"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="1"/><path d="M16 5V3H3v13h2"/>',
  share: '<path d="M8 9H4v12h16V9h-4M12 15V2m-5 5 5-5 5 5"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7"/>',
  plus: '<path d="M3 12h18M12 3v18"/>',
  logout: '<path d="M11 3H3v18h8m-2-9h13m-5-5 5 5-5 5"/>',
  back: '<path d="M22 12H2m8-8-8 8 8 8"/>',
  close: '<path d="m4 4 16 16M4 20 20 4"/>'
}

export function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">${paths[name]}</svg>`
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public id?: string) { super(message) }
}

export async function api<T>(path: string, data?: object, method = data ? 'POST' : 'GET', signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted()
  return demo(path,data||{},method) as T
}

export function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : 'Нет связи с архивом. Проверьте соединение и попробуйте снова.'
}

export function poster(src = '') {
  return src ? `<img class="poster" src="${escape(src)}" alt="Обложка">` : '<div class="poster blank" aria-label="Без обложки"></div>'
}

export const ratingSteps = Array.from({ length: 10 }, (_, i) => i + 1)

export function score(rating: number) {
  return `<div class="score" role="img" aria-label="Оценка ${rating} из 10">
    ${ratingSteps.map(n => `<span${n <= rating ? ' class="filled"' : ''}>${icon('star')}</span>`).join('')}
  </div>`
}

export function work(entry: Partial<Entry>) {
  const { title, type, creator, rating, thoughts, recommendation, cover } = entry
  return `<article class="work">
    ${cover ? poster(cover) : ''}
    <div class="work-text">
      <div class="info">
        ${cover && type ? `<p>${types[type]}</p>` : ''}
        <h1>${prose(title)}</h1>
        ${!cover && type ? `<p>${types[type]}</p>` : ''}
        ${creator ? `<p>${prose(creator)}</p>` : ''}
        ${rating ? score(rating) : ''}
      </div>
      ${recommendation ? `<div class="note recommendation"><h2>Рекомендация</h2><p>${prose(recommendation)}</p></div>` : ''}
      ${thoughts ? `<div class="note thoughts"><h2>Мои мысли</h2><p>${prose(thoughts)}</p></div>` : ''}
      ${entry.description ? `<div class="note"><h2>Краткое описание</h2><p>${prose(entry.description)}</p></div>` : ''}
    </div>
  </article>`
}

export const page = el('#page')
export const header = el('#header')
export const brand = '<div class="brand">Культурный архив</div>'

// While the old screen is still interactive, another selection supersedes
// the unrendered destination and keeps its original return path.
let pendingRoute: string | undefined
export function setRoutePending(pending: boolean) {
  pendingRoute = pending ? location.hash : undefined
}

export function go(route = '', replace = false) {
  if (replace || pendingRoute === location.hash) history.replaceState(history.state, '', location.pathname + (route && '#' + route))
  else {
    const from = location.hash.slice(1)
    const collection = from.startsWith('collection/') ? from : history.state?.collection
    const state = route.startsWith('work/') ? { from, collection }
      : route.startsWith('edit/') && from === 'work/' + route.slice(5)
        ? { from, viaWork: typeof history.state?.from === 'string' }
      : from === 'calendar' && route === 'new' ? { from, calendarDay: history.state?.calendarDay }
      : { from }
    history.pushState(state, '', '#' + route)
  }
  window.dispatchEvent(new Event('popstate'))
}

export function back(route = '') {
  if (history.state?.from === route) history.back()
  else go(route, true)
}

export function bar(route = '', label = 'В архив', actions = '') {
  header.innerHTML = `<button id="back" aria-label="${label}">${icon('back')}<span>${label}</span></button>${brand}<div class="tools">${actions}</div>`
  el('#back').onclick = () => back(route)
}
