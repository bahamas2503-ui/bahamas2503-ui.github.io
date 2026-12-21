import { prose } from './typography'
import './diary.css'
import { coverUrl } from './covers'
import { openNotes, noteLabel, type Note } from './notes'
import type { CatalogEntry, Entry } from './types'
import { api, bar, el, errorText, escape, go, icon, page, types } from './ui'
import { virtualList } from './virtual-list'

const plurals = new Intl.PluralRules('ru')
function count(n: number, one: string, few: string, many: string) {
  const form = plurals.select(n)
  return n + ' ' + (form === 'one' ? one : form === 'few' ? few : many)
}

const monthName = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthOf = (note: Note) => note.date?.slice(0,7) ?? 'undated'
const monthLabel = (key: string) => key === 'undated' ? 'Без даты'
  : monthName.format(new Date(key + '-01T00:00:00Z')).replace(/\s*г\.$/, '')
const fold = (text: string) => text.toLowerCase().replaceAll('ё', 'е')
const normal = (text: string) => text.trim().replace(/\s+/gu, ' ').normalize()
function highlight(text: string, term: string) {
  if (!term) return prose(text)
  const line = normal(text)
  const index = fold(line).indexOf(term)
  return prose(line, index, term.length)
}

const cover = (item: CatalogEntry) => item.cover
  ? `<img loading="lazy" src="${escape(coverUrl(item.cover, 120))}" alt="">`
  : `<span class="diary-blank">${icon(item.type)}</span>`
const meta = (item: CatalogEntry) => [types[item.type], item.year].filter(Boolean).join(' · ')

// Selecting an existing work is the only way to start a new note from here.
function chooseWork(entries: CatalogEntry[], select: (entry: CatalogEntry) => void) {
  const panel = document.createElement('dialog')
  panel.className = 'side-panel'
  panel.id = 'diary-picker'
  panel.setAttribute('aria-labelledby', 'picker-heading')
  panel.innerHTML = `<div class="panel-head"><h1 id="picker-heading">Выберите карточку</h1>
    <button class="panel-close" aria-label="Закрыть">${icon('close')}</button></div>
    <label class="diary-search">${icon('search')}<input type="search" autofocus placeholder="Название или автор" aria-label="Найти карточку"></label>
    <div class="panel-scroll"></div>`
  page.append(panel)
  panel.showModal()
  const input = el<HTMLInputElement>('input', panel)
  const host = el('.panel-scroll', panel)
  const list = virtualList<HTMLButtonElement>(host, 80)
  panel.onclose = () => { list.clear(); panel.remove() }
  el('.panel-close', panel).onclick = () => panel.close()
  panel.onclick = event => {
    if (event.target === panel && event.clientX < panel.getBoundingClientRect().left) panel.close()
  }
  function draw() {
    const term = fold(input.value.trim())
    const matches = term ? entries.filter(e => fold([e.title,e.creator,e.year,types[e.type]].join(' ')).includes(term)) : entries
    list.reset(matches.length, i => {
      const item = matches[i]
      const b = document.createElement('button')
      b.className = 'diary-choice'
      b.innerHTML = `${cover(item)}<span><b>${prose(item.title)}</b><small>${meta(item)} · ${prose(item.creator || 'Автор не указан')}</small></span>${icon('next')}`
      b.onclick = () => { panel.close(); select(item) }
      return b
    })
    if (!matches.length) host.textContent = 'Ничего не найдено'
  }
  input.oninput = draw
  draw()
}

// Keep private search text out of browser history and URLs.
let lastVisit: { id: string, query: string } | undefined

export function showDiary(entries: CatalogEntry[], update: (entry: Entry) => void) {
  bar('', 'В архив')
  page.innerHTML = `<section id="diary-view" aria-labelledby="diary-heading">
    <header class="diary-head">
      <h1 id="diary-heading">Дневник</h1>
      <button class="primary" id="new-note">${icon('plus')}Новая запись</button>
    </header>
    <div class="diary-layout">
      <aside class="diary-index">
        <div class="diary-tools">
          <div class="diary-mode" role="group" aria-label="Вид дневника">
            <button aria-pressed="true">Лента</button>
            <button aria-pressed="false">Обзор</button>
          </div>
          <label class="diary-search">${icon('search')}<input type="search" placeholder="Поиск по дневнику" aria-label="Поиск по дневнику" maxlength="500"></label>
        </div>
        <nav aria-label="Месяц записи"></nav>
      </aside>
      <div class="diary-entries" tabindex="0" aria-label="Записи дневника">
        <div class="diary-status" role="status">Загрузка…</div>
        <div class="diary-grid"></div>
      </div>
    </div>
  </section>`
  const host = el('#diary-view')
  const input = el<HTMLInputElement>('.diary-search input', host)
  const nav = el('nav', host)
  const list = el('.diary-entries', host)
  const scroller = () => getComputedStyle(list).overflowY === 'visible' ? host : list
  const grid = el('.diary-grid', host)
  const status = el('.diary-status', host)
  const byId = new Map(entries.map(e => [e.id, e]))
  if (lastVisit && history.state?.diaryVisit === lastVisit.id) input.value = lastVisit.query
  let month = history.state?.diaryMonth || ''
  const [feed, overview] = host.querySelectorAll<HTMLButtonElement>('.diary-mode button')
  let reviewing = false
  let items: Note[] = []
  const counts = new Map<string, number>()

  function setMode(review: boolean) {
    reviewing = review
    nav.hidden = review
    feed.setAttribute('aria-pressed', String(!review))
    overview.setAttribute('aria-pressed', String(review))
  }
  feed.onclick = () => { setMode(false); render(0) }
  overview.onclick = () => { setMode(true); render(0) }
  let request: AbortController | undefined
  let timer = 0

  function open(item: CatalogEntry, noteId?: string) {
    openNotes(item, {
      noteId, create: !noteId,
      onWork: () => {
        lastVisit = {id: crypto.randomUUID(), query: input.value}
        history.replaceState({ ...history.state, diaryVisit: lastVisit.id, diaryMonth: month, diaryScroll: scroller().scrollTop }, '')
        go('work/' + item.id)
      },
      onSaved(saved) {
        update(saved)
        byId.set(saved.id, entries.find(e => e.id === saved.id)!)
        if (!host.isConnected) return
        if (!noteId) { input.value = ''; month = ''; setMode(false) }
        void load(noteId ? scroller().scrollTop : 0)
      }
    })
  }
  const add = el('#new-note', host)
  if (!entries.length) add.innerHTML = icon('plus') + 'Добавить карточку'
  add.onclick = () => entries.length ? chooseWork(entries, item => open(item)) : go('new')

  function render(scroll: number) {
    feed.disabled = overview.disabled = false
    counts.clear()
    for (const note of items) {
      const key = monthOf(note)
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    if (!counts.has(month)) month = ''
    nav.replaceChildren()
    const period = (key: string, label: string, count: number) => {
      const button = document.createElement('button')
      button.innerHTML = `<span>${label}</span><small>${count}</small>`
      button.setAttribute('aria-pressed', String(month === key))
      button.onclick = () => {
        month = key
        for (const other of nav.children) other.setAttribute('aria-pressed', String(other === button))
        // Keep the month strip pinned when switching months from deep in the list.
        const endOfSearch = input.getBoundingClientRect().bottom - host.getBoundingClientRect().top
        draw(scroller() === host ? host.scrollTop + Math.min(0, endOfSearch) : 0)
      }
      nav.append(button)
    }
    period('', 'Все записи', items.length)
    for (const [key,count] of counts) period(key, monthLabel(key), count)
    if (!reviewing) nav.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    draw(scroll)
  }

  function drawOverview() {
    const years = new Set([...counts.keys()].filter(k => k !== 'undated').map(k => k.slice(0,4)))
    let peak = 1
    for (const [key, n] of counts) if (key !== 'undated') peak = Math.max(peak, n)
    function jump(key: string) {
      month = key
      setMode(false)
      render(0)
      list.focus({ preventScroll: true })
    }
    for (const year of years) {
      const section = document.createElement('section')
      section.className = 'diary-year'
      const heading = document.createElement('h2')
      const chart = document.createElement('div')
      chart.className = 'diary-chart'
      let total = 0
      for (let m = 1; m <= 12; m++) {
        const key = year + '-' + String(m).padStart(2, '0')
        const n = counts.get(key) || 0
        total += n
        const button = document.createElement('button')
        button.disabled = !n
        button.dataset.month = key
        button.setAttribute('aria-label', monthLabel(key) + ', ' + count(n, 'запись', 'записи', 'записей'))
        button.innerHTML = `<span>${n || ''}</span><i></i>${monthLabel(key).slice(0,3)}`
        el('i', button).style.height = n ? Math.max(3, 80 * n / peak) + 'px' : '1px'
        button.onclick = () => jump(key)
        chart.append(button)
      }
      heading.textContent = year + ' · ' + count(total, 'запись', 'записи', 'записей')
      section.append(heading, chart)
      grid.append(section)
    }
    const undated = counts.get('undated')
    if (undated) {
      const button = document.createElement('button')
      button.className = 'diary-undated'
      button.textContent = 'Без даты · ' + count(undated, 'запись', 'записи', 'записей')
      button.onclick = () => jump('undated')
      grid.append(button)
    }
  }

  function draw(scroll: number) {
    grid.replaceChildren()
    const visible = !reviewing && month ? items.filter(note => monthOf(note) === month) : items
    const term = fold(normal(input.value))
    if (visible.length) {
      const total = new Set(visible.map(n => n.entryId)).size
      status.textContent = count(visible.length, 'запись', 'записи', 'записей') + ' · ' +
        count(total, 'произведение', 'произведения', 'произведений')
    } else {
      const hint = term ? 'Ничего не найдено. Попробуйте другое слово.'
        : entries.length ? 'Пока нет записей. Нажмите «Новая запись» и выберите карточку.'
          : 'Сначала добавьте карточку. Затем запишите свои впечатления.'
      status.innerHTML = '<span>' + prose(hint) + '</span>'
    }
    if (reviewing) drawOverview()
    else drawFeed(visible, term)
    scroller().scrollTop = scroll
  }

  function drawFeed(visible: Note[], term: string) {
    let group: HTMLElement | undefined
    let previous: Note | undefined
    for (const note of visible) {
      const first = !group || previous?.entryId !== note.entryId || !!previous.date !== !!note.date
      if (first) {
        group = document.createElement('article')
        group.className = 'diary-group'
        grid.append(group)
      }
      previous = note
      const item = byId.get(note.entryId)!
      const b = document.createElement('button')
      b.className = 'diary-note'
      b.setAttribute('aria-haspopup','dialog')
      const authorMatch = term && fold(normal(item.creator || '')).includes(term)
      const title = first ? `<b>${highlight(item.title, term)}</b><small>${authorMatch ? highlight(item.creator, term) : meta(item)}</small>` : ''
      if (!first) b.setAttribute('aria-label', [item.title, noteLabel(note), note.text].join(', '))
      b.innerHTML = `${first ? cover(item) : ''}<span class="diary-copy">
        ${title}<span class="diary-date">${noteLabel(note)}</span>
        <span class="diary-fragment">${highlight(note.text, term)}</span>
      </span>`
      b.onclick = () => open(item, note.id)
      group!.append(b)
    }
  }

  async function load(scroll = 0) {
    clearTimeout(timer)
    request?.abort()
    const controller = request = new AbortController()
    const query = input.value.trim()
    try {
      const hits = await api<Note[]>(query ? 'diary/search' : 'diary', query ? {query} : undefined, undefined, controller.signal)
      if (!host.isConnected || controller.signal.aborted) return
      items = hits.filter(note => byId.has(note.entryId))
      render(scroll)
    } catch (error) {
      if (!host.isConnected || controller.signal.aborted) return
      feed.disabled = overview.disabled = true
      grid.replaceChildren()
      nav.replaceChildren()
      status.textContent = errorText(error)
      const retry = document.createElement('button')
      retry.className = 'under'
      retry.textContent = 'Повторить'
      retry.onclick = () => void load()
      status.append(retry)
    }
  }
  input.oninput = () => {
    request?.abort()
    clearTimeout(timer)
    month = ''
    timer = window.setTimeout(() => { if (host.isConnected) void load() }, 140)
  }
  feed.disabled = overview.disabled = true
  page.focus({preventScroll:true})
  void load(history.state?.diaryScroll || 0)
}
