import { prose } from './typography'
import { coverUrl } from './covers'
import { virtualList } from './virtual-list'
import { mountDatePicker } from './date-picker'
import { formatDay, isDay, today } from './dates'
import { findMatches } from './search'
import type { CatalogEntry, Entry } from './types'
import { api, ApiError, back, el, errorText, escape, go, icon, page, types } from './ui'

const kinds = Object.keys(types) as Entry['type'][]
const dot = (type: Entry['type']) => `<i class="calendar-dot" data-type="${type}" aria-hidden="true"></i>`

function row(entry: CatalogEntry, choosing = false) {
  const button = document.createElement('button')
  button.dataset.entryId = entry.id
  const date = entry.activityDate ? formatDay(entry.activityDate) : 'Без даты'
  button.innerHTML = `${entry.cover ? `<img loading="lazy" src="${escape(coverUrl(entry.cover, 120))}" alt="">` : `<span class="blank">${icon(entry.type)}</span>`}
    <span><b>${prose(entry.title)}</b>
      <small>${dot(entry.type)}${types[entry.type]}${entry.year ? ' · ' + entry.year : ''}${entry.creator ? ' · ' + prose(entry.creator) : ''}</small>
      ${choosing ? `<small>${date}</small>` : ''}
    </span>${icon(choosing ? 'check' : 'back')}`
  return button
}

export function openCalendar(entries: CatalogEntry[], initialDay: string, onDay: (day: string) => void, onSave: (item: Entry) => void) {
  let day = isDay(initialDay) ? initialDay : today()
  let saving = false
  let picking = false
  let showStats = !matchMedia('(max-height: 720px)').matches
  const plurals = new Intl.PluralRules('ru')
  const stale = new Set<string>()
  const panel = document.createElement('dialog')
  panel.id = 'calendar-panel'
  panel.className = 'side-panel'
  panel.setAttribute('aria-labelledby', 'calendar-heading')
  panel.innerHTML = `<header class="panel-head"><h1 id="calendar-heading">Календарь</h1>
    <button class="panel-close" aria-label="Закрыть">${icon('close')}</button></header>
    <div class="panel-body"></div>`
  const body = el('.panel-body', panel)
  const heading = el('#calendar-heading', panel)
  const close = el<HTMLButtonElement>('.panel-close', panel)
  close.onclick = () => { if (!saving) back() }
  panel.oncancel = event => {
    event.preventDefault()
    if (saving) return
    const expanded = body.querySelector<HTMLButtonElement>('#calendar-month[aria-expanded=true]')
    if (expanded) expanded.click()
    else if (picking) calendar()
    else back()
  }
  panel.onclick = event => {
    if (!saving && event.target === panel && event.clientX < panel.getBoundingClientRect().left) back()
  }

  function calendar(savedId?: string) {
    const returning = picking
    picking = false
    heading.textContent = 'Календарь'
    body.innerHTML = `<div class="panel-scroll">
      <div class="date-picker"></div>
      <details class="calendar-legend">
        <summary><b aria-live="polite"></b>${icon('plus')}</summary>
        <div></div>
      </details>
      <header class="row"><h2 aria-live="polite"></h2></header>
      <div id="calendar-works"></div>
    </div>
    <footer class="panel-foot">
      <button id="calendar-add" class="primary">${icon('plus')}Добавить карточку</button>
      <button id="calendar-pick">${icon('collections')}Отметить из архива</button>
    </footer>`
    const works = el('#calendar-works', body)
    const byDay = new Map<string, CatalogEntry[]>()
    for (const entry of entries) {
      if (!entry.activityDate) continue
      const list = byDay.get(entry.activityDate) ?? []
      list.push(entry)
      byDay.set(entry.activityDate, list)
    }

    const legend = el<HTMLDetailsElement>('.calendar-legend', body)
    legend.open = showStats
    legend.ontoggle = () => { showStats = legend.open }
    let month = ''
    function showEntries() {
      if (month !== day.slice(0, 7)) {
        month = day.slice(0, 7)
        const works = entries.filter(entry => entry.activityDate?.startsWith(month))
        el('summary b', legend).textContent = 'За месяц · ' + works.length
        el('div', legend).innerHTML = kinds.map(k =>
          `<span>${dot(k)}${types[k]} <b>${works.filter(entry => entry.type === k).length}</b></span>`).join('')
      }
      const events = byDay.get(day) ?? []
      const form = plurals.select(events.length)
      const label = form === 'one' ? 'событие' : form === 'few' ? 'события' : 'событий'
      el('h2', body).textContent = (day === today() ? 'Сегодня · ' : '') + formatDay(day) +
        ' · ' + events.length + ' ' + label
      works.replaceChildren()
      for (const item of events) {
        const button = row(item)
        button.onclick = () => go('work/' + item.id)
        works.append(button)
      }
      if (!works.childElementCount) works.textContent = 'На эту дату нет отметок'
    }
    mountDatePicker(el('.date-picker', body), day, key => {
      day = key
      onDay(day)
      showEntries()
    }, key => {
      const present = new Set(byDay.get(key)?.map(e => e.type))
      const marks = kinds.filter(type => present.has(type))
      return { labels: marks.map(k => types[k]), dots: marks.map(dot).join('') }
    })
    el('#calendar-add', body).onclick = () => go('new')
    el('#calendar-pick', body).onclick = pick
    showEntries()
    if (savedId) el(`[data-entry-id="${CSS.escape(savedId)}"]`, works)?.focus()
    else if (returning) el('#calendar-pick', body).focus()
  }

  function pick() {
    picking = true
    heading.textContent = 'Отметить из архива'
    body.innerHTML = `<div class="panel-scroll">
      <h2>${formatDay(day)}</h2>
      <input type="search" id="calendar-search" aria-label="Поиск по архиву" placeholder="Поиск по архиву" autocomplete="off">
      <div id="calendar-results"></div>
    </div>
    <footer class="panel-foot">
      <p role="alert"></p>
      <p id="calendar-warning" aria-live="polite"></p>
      <button id="calendar-confirm" class="primary" aria-describedby="calendar-warning" disabled></button>
      <button id="calendar-cancel">${icon('back')}Отмена</button>
    </footer>`
    const search = el<HTMLInputElement>('#calendar-search', body)
    const results = el('#calendar-results', body)
    const warning = el('#calendar-warning', body)
    const alert = el('[role=alert]', body)
    const confirm = el<HTMLButtonElement>('#calendar-confirm', body)
    const items = new Map(entries.map(entry => [entry.id, entry]))
    let selected: CatalogEntry | undefined
    function choose(entry?: CatalogEntry) {
      selected = entry
      alert.textContent = ''
      warning.innerHTML = entry ? `<span>«${escape(entry.title)}»</span>` : ''
      if (entry) warning.insertAdjacentHTML('beforeend', entry.activityDate
        ? `Перенести <span class="keep">с ${escape(formatDay(entry.activityDate))}</span> <span class="keep">на ${escape(formatDay(day))}?</span>`
        : escape(formatDay(day)))
      confirm.innerHTML = icon('check') + (entry?.activityDate ? 'Перенести' : 'Отметить')
      confirm.disabled = !entry
      for (const button of results.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.entryId === entry?.id))
      }
    }
    const rows = virtualList<HTMLButtonElement>(results, 90, el('.panel-scroll', body))
    let matches: CatalogEntry[] = []
    let request: AbortController | undefined
    let timer = 0
    let pendingKey = ''

    function disabled(item: CatalogEntry) {
      return item.activityDate === day || stale.has(item.id) || !item.updatedAt
    }
    function focusRow(index: number, direction: number) {
      while (matches[index] && disabled(matches[index])) index += direction
      if (!matches[index]) return
      const button = rows.reveal(index)
      button.focus({ preventScroll: true })
      return button
    }
    function fromSearch(key: string) {
      if (key === 'ArrowUp') focusRow(matches.length - 1, -1)
      else {
        const first = focusRow(0, 1)
        if (key === 'Enter') first?.click()
      }
    }
    function show(items: CatalogEntry[]) {
      matches = items
      rows.reset(matches.length, index => {
        const item = matches[index]
        const button = row(item, true)
        button.disabled = disabled(item)
        if (button.disabled) el('small:last-child', button).textContent = item.activityDate === day ? 'Уже отмечено' : 'Обновите страницу'
        button.setAttribute('aria-pressed', String(selected?.id === item.id))
        button.onclick = () => choose(item)
        button.onkeydown = event => {
          switch (event.key) {
            case 'Tab': {
              if (!event.shiftKey && selected) { confirm.focus(); break }
              const step = event.shiftKey ? -1 : 1
              if (!focusRow(index + step, step)) return
              break
            }
            case 'ArrowDown': focusRow(index + 1, 1); break
            case 'ArrowUp': focusRow(index - 1, -1); break
            case 'Home': focusRow(0, 1); break
            case 'End': focusRow(matches.length - 1, -1); break
            default: return
          }
          event.preventDefault()
        }
        return button
      })
      if (!matches.length) results.textContent = entries.length ? 'Ничего не найдено' : 'В архиве пока нет карточек'
    }
    function filter() {
      choose()
      request?.abort()
      request = undefined
      pendingKey = ''
      clearTimeout(timer)
      const query = search.value.trim()
      if (!query) return show(entries)
      matches = []
      rows.clear()
      const controller = request = new AbortController()
      timer = window.setTimeout(async () => {
        if (!results.isConnected) return
        try {
          const hits = await findMatches(entries, query, new Set(), controller.signal)
          if (controller.signal.aborted || !results.isConnected) return
          show(hits.map(hit => items.get(hit.id)!))
          if (pendingKey && document.activeElement === search) fromSearch(pendingKey)
        } catch (error) {
          if (!controller.signal.aborted) alert.textContent = errorText(error)
        } finally {
          if (request === controller) request = undefined
        }
      }, 140)
    }
    search.oninput = filter
    search.onkeydown = event => {
      if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return
      event.preventDefault()
      if (request) pendingKey = event.key
      else fromSearch(event.key)
    }
    el('#calendar-cancel', body).onclick = () => calendar()
    confirm.onclick = async () => {
      const entry = selected
      if (saving || !entry?.updatedAt || stale.has(entry.id)) return
      saving = true
      panel.ariaBusy = 'true'
      body.inert = close.disabled = confirm.disabled = true
      alert.textContent = ''
      let saved: Entry | undefined
      try {
        const full = await api<Entry>('entries/' + entry.id)
        if (full.updatedAt !== entry.updatedAt) throw new ApiError(409, 'Карточка изменилась. Обновите страницу.')
        saved = await api<Entry>('entries/' + entry.id, { ...full, activityDate: day }, 'PUT')
      } catch (error) {
        if (error instanceof ApiError && [404, 409, 412].includes(error.status)) {
          stale.add(entry.id)
          filter()
        }
        alert.textContent = errorText(error)
        confirm.disabled = !selected
      } finally {
        saving = false
        panel.ariaBusy = 'false'
        body.inert = close.disabled = false
      }
      if (saved) {
        onSave(saved)
        if (panel.isConnected) calendar(saved.id)
      } else if (panel.isConnected) {
        (confirm.disabled ? search : confirm).focus()
      }
    }
    filter()
    search.focus()
  }

  calendar()
  page.append(panel)
  panel.showModal()
  el('[aria-pressed=true]', body).focus({ preventScroll: true })
}
