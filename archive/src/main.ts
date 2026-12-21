import { playBrandIntro, startBrandMotion, shiftWorkTitle } from './brand-motion'
import { prose } from './typography'
import './shell.css'
import { discardNotes } from './notes'
import { showDiary } from './diary'
import { coverUrl } from './covers'
import { virtualList } from './virtual-list'
import './panels.css'
import { slideOut } from './panel-motion'
import { mountTunnel } from './tunnel'
import { findMatches, matchDetail, trackMatch, rankMatches, type Match } from './search'
import { Grid } from './grid'
import type { Entry, CatalogEntry } from './types'
import { pendingRating, pendingRatings } from './rating'
import { cachedDetails, loadDetails, rememberDetails, forgetDetails } from './details'
import { api, back, bar, brand, el, errorText, escape, go, header, icon, page, setRoutePending, types } from './ui'
import { showTop } from './top-view'
import { chooseCollection, showGallery } from './collections'
import { editor, forgetDrafts, guardBack } from './editor'
import { openCalendar } from './calendar'
import { isDay, today } from './dates'
import { guest, preview } from './sharing'

import './focus.css'

// Track keyboard focus across dialogs, including Escape back to the calendar.
document.addEventListener('keydown', () => document.body.classList.add('keyboard'), true)
document.addEventListener('pointerdown', () => document.body.classList.remove('keyboard'), true)

const archive = el('#archive')
const empty = el('#empty')
const actions = el('#archive-nav')
const excluded = new Set<string>()
let entries: CatalogEntry[] = []
let query = ''
let grid: Grid
let searchOpen = false
let filterOpen = false

let matches: Match[] = []
let current = 0
let searchTimer = 0

let renderedMatches: Match[] | undefined
let options: ReturnType<typeof virtualList<HTMLElement>> | undefined
let request: AbortController | undefined
let pendingSteps = 0
let pendingEnter: HTMLInputElement | undefined
let searchFailed = false

function suggestions(open: boolean) {
  const list = header.querySelector<HTMLElement>('#suggestions')
  if (!list) return
  const input = el<HTMLInputElement>('#search-box input')
  list.hidden = !open || !matches.length || !searchOpen
  input.setAttribute('aria-expanded', String(!list.hidden))
  input.removeAttribute('aria-activedescendant')
  if (list.hidden) return
  if (renderedMatches !== matches || !list.childElementCount) {
    options ??= virtualList(list, 96)
    renderResults(options)
    renderedMatches = matches
  }
  list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected', 'false')
  const active = options!.reveal(current)
  active.setAttribute('aria-selected', 'true')
  input.setAttribute('aria-activedescendant', active.id)
}

function renderResults(rows: ReturnType<typeof virtualList<HTMLElement>>) {
  const byId = new Map(entries.map(entry => [entry.id, entry]))
  const results = matches
  rows.reset(results.length, index => {
    const { id } = results[index]
    const item = byId.get(id)!
    const option = document.createElement('div')
    option.id = 'result-' + index
    option.role = 'option'
    option.setAttribute('aria-posinset', String(index + 1))
    option.setAttribute('aria-setsize', String(results.length))
    option.setAttribute('aria-selected', 'false')
    const image = item.cover ? `<img loading="lazy" src="${escape(coverUrl(item.cover, 120))}" alt="">` : icon(item.type)
    const meta = types[item.type] + (item.year ? ' · ' + item.year : '')
    option.innerHTML = `${image}<span>${matchDetail(results[index], item, query, meta)}</span>`
    option.onmousedown = e => e.preventDefault()
    option.onclick = () => {
      current = index
      selectResult()
    }
    return option
  })
}

function closeSearch(restoreFocus = false) {
  searchOpen = false
  query = el<HTMLInputElement>('#search-box input').value = ''
  el('#finder').classList.remove('expanded')
  const trigger = el('#search')
  trigger.setAttribute('aria-expanded', 'false')
  if (restoreFocus) trigger.focus({ preventScroll: true })
  el('#search-box').inert = true
  search()
}

function selectResult(keyboard = false) {
  const input = el<HTMLInputElement>('#search-box input')
  if (!keyboard) input.blur()
  showMatch(true, keyboard ? input : undefined)
}

function showMatch(center = false, focusFrom?: HTMLInputElement) {
  const result = matches[current]
  trackMatch(result, query)
  grid.setHighlights(excluded, result?.id)
  if (center && page.hidden && !location.hash && result) grid.centerOn(result.id, focusFrom)
  const status = header.querySelector('#match-count')
  if (!status) return
  status.textContent = !query.trim() || request ? '' : searchFailed ? 'Сбой поиска' : result ? `${current + 1} / ${matches.length}` : 'Нет совпадений'
  el('#search-retry').hidden = !searchFailed
  el('#steps').hidden = matches.length < 2
  suggestions(!focusFrom && document.activeElement === header.querySelector('#search-box input'))
}

function cancelSearch() {
  clearTimeout(searchTimer)
  searchTimer = 0
  options?.clear()
  renderedMatches = undefined
  request?.abort()
  request = undefined
  pendingSteps = 0
  pendingEnter = undefined
  trackMatch()
  searchFailed = false
}

async function search(preserve = false) {
  const previous = preserve && matches[current]?.id
  cancelSearch()
  matches = []
  current = 0
  if (!query.trim()) return showMatch()
  const controller = request = new AbortController()
  showMatch()
  try {
    const hits = await findMatches(entries, query, excluded, controller.signal)
    if (controller.signal.aborted) return
    matches = hits
    current = previous ? Math.max(0, matches.findIndex(item => item.id === previous)) : 0
    if (matches.length) current = (current + pendingSteps % matches.length + matches.length) % matches.length
  } catch {
    if (controller.signal.aborted) return
    searchFailed = true
  }
  request = undefined
  if (pendingEnter === document.activeElement && page.hidden && !location.hash && matches[current]) selectResult(true)
  else showMatch(!preserve || matches[current]?.id !== previous)
  pendingEnter = undefined
}

function apply(resetCamera = true) {
  grid.setEntries(entries, resetCamera)
  empty.hidden = entries.length > 0
  if (!entries.length) empty.innerHTML = '<p>' + prose('В архиве пока пусто. Нажмите «Добавить», чтобы создать первую карточку.') + '</p>'
  search(true)
}

function reset() {
  cancelSearch()
  query = ''
  excluded.clear()
  searchOpen = false
  filterOpen = false
  if (page.hidden) navigation()
  apply()
}

function navigation() {
  options?.clear()
  options = undefined
  renderedMatches = undefined
  const plural = { book: 'Книги', film: 'Фильмы', series: 'Сериалы', play: 'Спектакли', other: 'Другое' }
  header.innerHTML = `<div class="tools discover">
    <div id="finder" role="search" class="${searchOpen ? 'expanded' : ''}">
      <button id="search" aria-label="Поиск" aria-controls="search-box" aria-expanded="${searchOpen}">${icon('search')}<span>Поиск</span></button>
      <div id="search-box">
        <input type="search" role="combobox" aria-controls="suggestions" aria-expanded="false" aria-autocomplete="list" placeholder="Поиск по архиву" aria-label="Поиск по архиву" autocomplete="off">
        <span id="match-count" role="status"></span>
        <div id="steps" hidden>
          <button id="prev" aria-label="Предыдущий результат">${icon('back')}</button>
          <button id="next" aria-label="Следующий результат">${icon('back')}</button>
        </div>
        <button id="clear" aria-label="Закрыть поиск">${icon('close')}</button>
      </div>
    </div>
    <div id="search-retry" hidden><span>Не удалось выполнить поиск</span><button class="under">Повторить</button></div>
    <div id="suggestions" role="listbox" aria-label="Результаты поиска" hidden></div>
    <button id="filter" aria-label="Фильтр" aria-controls="filters" aria-expanded="${filterOpen}">${icon('filter')}<span>Фильтр</span></button>
    <section id="filters" class="side-panel" aria-labelledby="filter-title" ${filterOpen ? '' : 'hidden'}>
      <div class="row"><h2 id="filter-title">Показывать в цвете</h2>
        <button id="dismiss" aria-label="Закрыть фильтр">${icon('close')}</button>
      </div>
      ${(Object.keys(types) as Entry['type'][]).map(key =>
        `<label class="panel-section">${icon(key)}<span>${plural[key]}</span>
          <small>${entries.filter(entry => entry.type === key).length}</small>
          <input class="panel-switch" type="checkbox" value="${key}" ${excluded.has(key) ? '' : 'checked'}>
        </label>`).join('')}
      <button id="all">${icon('reset')}Сбросить фильтр</button>
    </section>
  </div>
  ${brand}
  <div class="tools actions">
    <button id="logout" title="Выйти" aria-label="Выйти">${icon('logout')}</button>
  </div>`
  actions.innerHTML = `
    <button id="collections" aria-label="Подборки" aria-haspopup="dialog">${icon('collections')}<span>Подборки</span></button>
    <button id="calendar" aria-label="Календарь" aria-haspopup="dialog">${icon('calendar')}<span>Календарь</span></button>
    <button id="diary" aria-label="Дневник">${icon('diary')}<span>Дневник</span></button>
    <button id="add" class="primary" aria-label="Добавить" aria-haspopup="dialog">${icon('plus')}<span>Добавить</span></button>`

  const filter = el('#filter')
  const panel = el('#filters')
  function toggle() {
    filterOpen = !filterOpen
    filter.setAttribute('aria-expanded', String(filterOpen))
    if (!filterOpen) slideOut(panel)
    panel.hidden = !filterOpen
  }
  function updateFilter() {
    filter.classList.toggle('active', !!excluded.size)
    const previous = matches[current]?.id
    if (previous) {
      matches = rankMatches(matches, excluded)
      current = matches.findIndex(match => match.id === previous)
    }
    showMatch()
  }
  filter.onclick = toggle
  filter.classList.toggle('active', !!excluded.size)
  el('#dismiss').onclick = () => {
    toggle()
    filter.focus({ preventScroll: true })
  }
  panel.querySelectorAll('input').forEach(input => {
    input.onchange = () => {
      if (input.checked) excluded.delete(input.value)
      else excluded.add(input.value)
      updateFilter()
    }
  })
  el('#all').onclick = () => {
    excluded.clear()
    panel.querySelectorAll('input').forEach(input => { input.checked = true })
    toggle()
    updateFilter()
    filter.focus()
  }

  const finder = el('#finder')
  const trigger = el('#search')
  const box = el('#search-box')
  const input = el<HTMLInputElement>('input', box)
  input.value = query
  box.inert = !searchOpen
  showMatch()
  trigger.onclick = () => {
    if (filterOpen) toggle()
    searchOpen = true
    box.inert = false
    finder.classList.add('expanded')
    trigger.setAttribute('aria-expanded', 'true')
    input.focus({ preventScroll: true })
  }
  const step = (direction: number) => {
    if (searchTimer || searchFailed) search()
    if (request) {
      pendingSteps += direction
    } else if (matches.length) {
      current = (current + direction + matches.length) % matches.length
      showMatch(true)
    }
  }
  el('#prev').onclick = () => step(-1)
  el('#next').onclick = () => step(1)
  el('#search-retry button').onclick = () => {
    input.focus({ preventScroll: true })
    search()
  }
  input.onfocus = input.onclick = () => suggestions(true)
  input.oninput = () => {
    suggestions(false)
    query = input.value
    cancelSearch()
    matches = []
    current = 0
    grid.setHighlights(excluded)
    el('#search-retry').hidden = true
    el('#steps').hidden = true
    el('#match-count').textContent = ''
    searchTimer = query.trim() ? window.setTimeout(() => {
      searchTimer = 0
      search()
    }, 140) : 0
  }
  input.onkeydown = event => {
    if (event.isComposing || !['Enter','ArrowDown','ArrowUp'].includes(event.key)) return
    event.preventDefault()
    if (event.key === 'Enter') {
      if (searchTimer || searchFailed) search()
      if (request) pendingEnter = input
      else if (matches[current] && !event.repeat) selectResult(true)
      return
    }
    step(event.key === 'ArrowUp' ? -1 : 1)
  }
  el('#clear').onclick = () => closeSearch(true)
  el('#diary').onclick = () => go('diary')
  el('#calendar').onclick = () => go('calendar')
  el('#collections').onclick = () => chooseCollection(entries)
  el('#add').onclick = () => go('new')
  el('#logout').onclick = async () => {
    try {
      await api('logout', {})
      forgetDrafts()
      try {
        localStorage.setItem('archive-logout', String(Date.now()))
      } finally {
        location.replace(location.pathname)
      }
    } catch (e) {
      window.alert(errorText(e))
    }
  }
}

function updateEntry(saved: Entry, added = false) {
  const index = entries.findIndex(entry => entry.id === saved.id)
  if (index < 0) entries.unshift(rememberDetails(saved))
  else if (entries[index].updatedAt <= saved.updatedAt) entries[index] = rememberDetails(saved)
  if (added) reset()
  else apply(false)
}

async function refreshEntry(id: string) {
  const current = await api<Entry>('entries/' + encodeURIComponent(id))
  updateEntry(current)
  return current
}

// Pass the merged form once, keeping the unsaved draft out of history and the grid.
let pendingDraft: Entry | undefined
function openDraft(draft: Entry) {
  pendingDraft = draft
  go('edit/' + draft.id, true)
  pendingDraft = undefined
}

function offerUndo(id: string, undo: string, index: number) {
  const panel = document.querySelector('#calendar-panel[open]') ?? document.body
  const notice = document.createElement('div')
  notice.className = 'undo-notice'
  notice.innerHTML = '<span role="status">Карточка удалена</span><button>Отменить</button>'
  const button = el<HTMLButtonElement>('button', notice)
  const status = el('span', notice)
  const timeout = window.setTimeout(() => notice.remove(), 10000)
  button.onclick = async () => {
    button.disabled = true
    try {
      const restored = await api<Entry>('entries/' + id + '/restore', { undo })
      clearTimeout(timeout)
      notice.remove()
      entries.splice(index, 0, rememberDetails(restored))
      apply(false)
      if (location.hash.startsWith('#collection/') || location.hash.startsWith('#top/') || location.hash === '#calendar' || location.hash === '#diary') route()
    } catch (error) {
      status.textContent = errorText(error)
      button.disabled = false
    }
  }
  panel.append(notice)
  if (document.body.classList.contains('keyboard')) button.focus({ preventScroll: true })
}

function removeEntry(id: string, undo: string) {
  const index = entries.findIndex(entry => entry.id === id)
  if (index < 0) return
  forgetDetails(id)
  entries.splice(index, 1)
  apply(false)
  const show = () => offerUndo(id, undo, index)
  const work = location.hash === '#work/' + id
  if (!work && location.hash !== '#edit/' + id) return show()
  activeGallery?.dispose(false)
  activeGallery = undefined
  // Skip the removed work, retaining the exact collection, day or search state.
  // A directly opened editor has no guaranteed archive history to return to.
  window.addEventListener('popstate', show, { once: true })
  if (work) {
    // Back may have closed the editor while DELETE was in flight.
    const origin = history.state?.from
    return back(origin === 'diary' || origin === 'calendar' || origin?.startsWith('collection/') || origin?.startsWith('work/') ? origin : '')
  }
  if (history.state?.viaWork && history.state.from === 'work/' + id) history.go(-2)
  else go('', true)
}

let activeGallery: ReturnType<typeof showGallery> | undefined
let returning: AbortController | undefined
function editInPanel(item: Entry) {
  bar('work/' + item.id, 'К карточке')
  const initial = pendingDraft?.id === item.id ? pendingDraft : item
  editor(initial, updateEntry, refreshEntry, openDraft, undefined, removeEntry)
  const panel = el('#edit-panel')
  panel.tabIndex = -1
  panel.focus({ preventScroll: true })
}

let disposeTop: (() => void) | undefined
let routeVersion = 0
function route() {
  // A deferred navigation re-enters route() once its data is ready.
  if (location.hash.startsWith('#work/') || page.querySelector('.gallery-expanded')) {
    shiftWorkTitle(renderRoute)
  } else renderRoute()
}

function renderRoute() {
  disposeTop?.()
  disposeTop = undefined
  const version = ++routeVersion
  setRoutePending(false)
  const fromArchive = !!page.hidden
  returning?.abort()
  document.querySelector<HTMLDialogElement>('#collection-menu')?.close()
  const [view, id = ''] = location.hash.slice(1).split('/')
  const summary = ['work', 'edit', 'share'].includes(view) ? entries.find(entry => entry.id === id) : undefined
  const saving = view === 'collection' ? pendingRatings() : summary && pendingRating(id)
  if (saving) {
    setRoutePending(true)
    saving.then(() => {
      if (version === routeVersion) route()
    })
    return
  }
  const item = summary && cachedDetails(summary)
  const gridWork = fromArchive && view === 'work'
  if (summary && !item && !gridWork) {
    // Keep the current screen in place while fetching. A later navigation wins.
    setRoutePending(true)
    loadDetails(summary).then(() => {
      if (version === routeVersion) route()
    }).catch(error => {
      if (version !== routeVersion) return
      setRoutePending(false)
      activeGallery?.dispose(false)
      activeGallery = undefined
      archive.inert = true
      page.hidden = false
      actions.replaceChildren()
      bar('', 'В архив')
      page.innerHTML = '<div class="middle" role="alert">' + escape(errorText(error)) +
        '<button class="under">Обновить страницу</button></div>'
      el('button', page).onclick = () => location.reload()
    })
    return
  }
  const editing = view === 'edit' && !!item
  if (editing && activeGallery?.beginEdit(id)) return editInPanel(item)
  if (activeGallery?.navigate(location.hash.slice(1))) return
  const drawer = page.querySelector<HTMLDialogElement>('dialog.side-panel[open]')
  if (drawer) drawer.close()
  else slideOut(page.querySelector('.share-layout'))
  returning = activeGallery?.dispose(!location.hash)
  activeGallery = undefined
  const wasDiary = !!page.querySelector('#diary-view')
  const wasAdding = !!page.querySelector('#drawer')
  const wasCalendar = !!page.querySelector('#calendar-panel')
  if (searchTimer) {
    clearTimeout(searchTimer)
    searchTimer = 0
    search(true)
  }
  const selected = view === 'work' || editing ? summary : undefined
  const collection = view === 'collection'
  const calendar = view === 'calendar'
  const diary = view === 'diary'
  const home = view !== 'top' && !diary && !calendar && !collection && !selected && view !== 'new' && !(item && view === 'share')
  filterOpen = false
  const adding = view === 'new'
  archive.style.visibility = home || calendar || adding || collection || selected ? 'visible' : 'hidden'
  archive.inert = !home
  page.hidden = home
  page.replaceChildren()
  page.scrollTop = 0
  if (home || calendar || adding) navigation()
  else actions.replaceChildren()
  if (home) {
    if (wasDiary) el('#diary').focus({ preventScroll: true })
    if (wasCalendar) el('#calendar').focus({ preventScroll: true })
    if (wasAdding) el('#add').focus({ preventScroll: true })
    return
  }
  if (view === 'top') {
    grid.stop()
    disposeTop = showTop(entries, id, () => chooseCollection(entries, undefined, true))
    return
  }
  if (diary) {
    grid.stop()
    showDiary(entries, updateEntry)
    return
  }
  const day = history.state?.calendarDay
  if (calendar) {
    grid.stop()
    const remember = (calendarDay: string) => history.replaceState({ ...history.state, calendarDay }, '')
    const initial = isDay(day) ? day : today()
    remember(initial)
    openCalendar(entries, initial, remember, updateEntry)
    return
  }
  if (collection || selected) {
    grid.stop()
    activeGallery = showGallery(entries, selected ?? id, fromArchive && !editing)
    if (editing && activeGallery.beginEdit(id)) editInPanel(item)
    return
  }
  if (adding) {
    editor(undefined, updateEntry, refreshEntry, openDraft, isDay(day) ? day : undefined)
  } else if (item && view === 'share') preview(item, refreshEntry)
  if (!adding) page.focus({ preventScroll: true })
}

async function start() {
  entries = await api<CatalogEntry[]>('catalog')
  archive.hidden = false
  grid = new Grid(el('#grid'), item => go('work/' + item.id))
  apply()
  route()
  window.addEventListener('popstate', event => {
    if (event instanceof PopStateEvent && guardBack()) return
    route()
  })
  document.addEventListener('archive-rating-changed', event => {
    grid.updateRating((event as CustomEvent<CatalogEntry>).detail)
  })
  document.addEventListener('archive-notes-changed', () => {
    if (query.trim()) search(true)
  })
  window.addEventListener('storage', event => {
    if (event.key !== 'archive-logout') return
    discardNotes()
    document.body.replaceChildren()
    forgetDrafts()
    location.replace(location.pathname)
  })
  document.addEventListener('click', event => {
    if (searchOpen && page.hidden && !(event.target as Element).closest('#finder, #suggestions, #search-retry, .archive-card, .undo-notice')) closeSearch()
  }, true)
  document.addEventListener('pointerdown', event => {
    if (!(event.target as Element).closest('#search-box input, #suggestions')) suggestions(false)
    if (filterOpen && !(event.target as Element).closest('#filters, #filter')) el('#dismiss').click()
  })
  document.addEventListener('focusin', event => {
    if (!(event.target as Element).closest('#search-box input, #suggestions')) suggestions(false)
    if (filterOpen && !(event.target as Element).closest('#filters, #filter')) el('#filter').click()
  })
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.key !== 'Escape' || document.querySelector('dialog[open]')) return
    if (filterOpen) el('#dismiss').click()
    else if (!page.hidden) el('#back').click()
    else if (searchOpen) { event.preventDefault(); el('#clear').click() }
  })
}

function login() {
  const action = 'Войти без пароля'
  page.innerHTML = `<div class="entrance">
    <div class="tunnel" aria-hidden="true">
      <canvas></canvas>
    </div>
    <form id="login">
      <div>
        <h1>Культурный архив</h1>
      </div>
      <button class="primary">${action}</button><p role="alert"></p>
    </form>
    <button class="tunnel-toggle" type="button" aria-label="Остановить движение"></button>
  </div>`
  const form = el<HTMLFormElement>('#login')
  const dispose = mountTunnel(el('.entrance', page))
  form.onsubmit = async event => {
    event.preventDefault()
    const button = el<HTMLButtonElement>('button', form)
    button.disabled = true
    try {
      await api('login', {})
      await start()
      dispose()
      playBrandIntro()
    } catch (e) {
      el('[role=alert]', form).textContent = errorText(e)
      button.disabled = false
    }
  }
}

async function init() {
  if (location.hash.startsWith('#s/')) return guest(location.hash.slice(3))
  header.innerHTML = brand
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload() })
  try {
    const session = await api<{ authenticated: boolean, setup: boolean }>('session')
    if (session.authenticated) await start()
    else { forgetDrafts(); login() }
  } catch (e) {
    page.innerHTML = `<div class="middle">${escape(errorText(e))}<button class="under">Повторить</button></div>`
    el('button', page).onclick = () => location.reload()
  }
}

void init().then(startBrandMotion)
