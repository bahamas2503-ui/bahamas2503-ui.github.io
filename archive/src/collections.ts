import { prose } from './typography'
import { coverUrl } from './covers'
import './collections.css'
import { slideOut } from './panel-motion'
import { api, back, brand, el, errorText, escape, go, header, icon, page } from './ui'
import { pendingRatings, renderRating } from './rating'
import { editTop } from './top-editor'
import { openTop, selectionTabs } from './selections'
import { mountTopMembership } from './top-view'
import { gallery } from './gallery'
import { relatedPanel } from './related'
import { ownerActions } from './sharing'
import type { CatalogEntry as Entry } from './types'

type Filter = { type: string, year: number | null, genre: string, rating?: number, minRating?: boolean }
type Collection = { id: string, name: string, filter: Filter | null, entryIds: string[] }
const kinds = new Map(Object.entries({
  book: 'Книги', film: 'Фильмы', series: 'Сериалы', play: 'Спектакли', other: 'Другое'
}))
const initial: Filter = { type: '', year: null, genre: '' }
const fold = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е')
const ratingName = (f: Filter) => f.rating == null ? '' : f.rating === 0 ? 'Без оценки'
  : f.minRating ? `От ${f.rating} ★` : `${f.rating} ★`
const filterName = (f: Filter) => [kinds.get(f.type), f.year, f.genre, ratingName(f)].filter(Boolean).join(' · ') || 'Весь архив'

function filterEntries(entries: Entry[], f: Filter) {
  return entries.filter(e => (!f.type || e.type === f.type) && (!f.year || e.year === f.year)
    && (f.rating == null || (f.minRating ? (e.rating ?? 0) >= f.rating : (e.rating ?? 0) === f.rating))
    && (!f.genre || e.genres.some(genre => fold(genre) === fold(f.genre))))
}

function readFilter(id: string): Filter {
  const params = new URLSearchParams(id.slice(7))
  return { type: params.get('type') || '', year: Number(params.get('year')) || null, genre: params.get('genre') || '',
    ...ratingFilter(params.get('rating') || '', params.get('minRating') === '1') }
}

function ratingFilter(value: string, minimum: boolean) {
  if (!/^(?:[0-9]|10)$/.test(value)) return {}
  return { rating: Number(value), ...(minimum && Number(value) > 0 ? { minRating: true } : {}) }
}

function members(entries: Entry[], collection: Collection) {
  if (collection.filter) return filterEntries(entries, collection.filter)
  const ids = new Set(collection.entryIds)
  return entries.filter(e => ids.has(e.id))
}

function ratingStats(entries: Entry[]) {
  let sum = 0, rated = 0
  for (const { rating } of entries) {
    if (rating == null) continue
    sum += rating
    rated++
  }
  const average = rated ? (sum / rated).toFixed(1).replace('.', ',') : '—'
  return `Средняя оценка <b>${average}</b> · Оценено <b>${rated}</b>`
}

function collectionSummary(entries: Entry[]) {
  const counts = new Map<string, number>()
  const genres = new Map<string, { name: string, count: number }>()
  let first = Infinity, last = -Infinity
  for (const entry of entries) {
    counts.set(entry.type, (counts.get(entry.type) ?? 0) + 1)
    if (entry.year != null) {
      first = Math.min(first, entry.year)
      last = Math.max(last, entry.year)
    }
    const seen = new Set<string>()
    for (const name of entry.genres) {
      const key = fold(name)
      if (!key || seen.has(key)) continue
      seen.add(key)
      const genre = genres.get(key) ?? { name, count: 0 }
      genre.count++
      genres.set(key, genre)
    }
  }

  const types = [...kinds].filter(([key]) => counts.has(key))
    .map(([key, name]) => `<p>${name} <b>${counts.get(key)}</b></p>`).join('')
  const genreRows = [...genres.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'))
    .map(g => `<p><span>${escape(g.name)}</span> <b>${g.count}</b></p>`).join('')
  const years = first === Infinity ? '' : first === last ? first : first + '–' + last
  return `<details class="collection-summary">
    <summary>Состав коллекции <b>${entries.length}</b>${years ? '<span class="collection-years"> · ' + years + '</span>' : ''}</summary>
    <div class="summary-body" tabindex="0">
    <div class="collection-overview">
      ${entries.length ? `<div class="collection-stats">
        ${years ? `<h2>${years}</h2>` : ''}
        <p class="collection-rating">${ratingStats(entries)}</p>
      </div>` : ''}
      <div class="collection-counts">
        <h2>Всего <b>${entries.length}</b></h2>${types}
      </div>
    </div>
    ${genreRows ? `<div class="collection-genres">
      <h3>Жанры</h3><div class="genre-list">${genreRows}</div>
    </div>` : ''}
  </div></details>`
}

function openSelection(id: string) {
  const replacing = location.hash.startsWith('#collection/') || location.hash.startsWith('#top/')
  if (replacing && location.hash !== '#collection/' + id) {
    const state = { ...history.state }
    delete state.focusId
    delete state.galleryMode
    history.replaceState(state, '')
  }
  go('collection/' + id, replacing)
}

function menu(title: string) {
  const panel = document.createElement('dialog')
  panel.id = 'collection-menu'
  panel.className = 'side-panel'
  panel.setAttribute('aria-labelledby', 'collection-heading')
  panel.innerHTML = `<header class="panel-head"><h1 id="collection-heading" tabindex="-1" autofocus>${title}</h1>
    <button class="panel-close" id="close-collections" aria-label="Закрыть">${icon('close')}</button></header>
    <div class="collection-body panel-body"></div>`
  document.body.append(panel)
  panel.onclose = () => panel.remove()
  panel.oncancel = event => {
    if (panel.ariaBusy === 'true') event.preventDefault()
  }
  el('#close-collections', panel).onclick = () => panel.close()
  panel.onclick = e => {
    if (panel.ariaBusy !== 'true' && e.target === panel && e.clientX < panel.getBoundingClientRect().left) panel.close()
  }
  panel.showModal()
  return panel
}

function showError(panel: HTMLElement, error: unknown) {
  const alert = el('[role=alert]', panel)
  alert.textContent = errorText(error)
  alert.scrollIntoView({ block: 'nearest' })
}

async function write(panel: HTMLDialogElement, action: () => Promise<void | HTMLElement>) {
  if (panel.ariaBusy === 'true') return
  const area = el('.collection-body', panel)
  const controls = panel.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>(':enabled')
  const focused = document.activeElement
  let nextFocus: HTMLElement | void = undefined
  panel.ariaBusy = 'true'
  panel.setAttribute('closedby', 'none')
  area.inert = true
  controls.forEach(control => control.disabled = true)
  el('[role=alert]', panel).textContent = ''
  try {
    nextFocus = await action()
  } catch (error) {
    showError(panel, error)
  } finally {
    controls.forEach(control => control.disabled = false)
    area.inert = false
    panel.removeAttribute('closedby')
    panel.ariaBusy = 'false'
    if (panel.open && nextFocus) {
      nextFocus.focus()
      nextFocus.scrollIntoView({ block: 'nearest' })
    } else if (panel.open) {
      const target = focused instanceof HTMLElement && panel.contains(focused) && focused !== panel
        ? focused : el('#create-collection', area) || el('#collection-name', area)
      target.focus({ preventScroll: true })
    }
  }
}

function createForm(panel: HTMLDialogElement, filter: Filter | null, done: (saved: Collection) => void | Promise<void>) {
  const area = el('.collection-body', panel)
  const previous = Array.from(area.children)
  const hint = filter ? 'Новые карточки попадут сюда автоматически, если подойдут под фильтр «' + filterName(filter) + '».'
    : panel.querySelector('#membership-list') ? 'Эта карточка сразу попадёт в новую коллекцию.'
    : 'Чтобы добавить произведение, нажмите на закладку в его карточке.'
  el('[role=alert]', area).textContent = ''
  const heading = el('#collection-heading', panel)
  const title = heading.textContent
  heading.textContent = filter ? 'Сохранить фильтр' : 'Новая коллекция'
  const trigger = el(filter ? '#save-filter' : '#create-collection', area)
  const form = document.createElement('form')
  form.className = 'collection-create panel-body'
  form.innerHTML = `<div class="panel-scroll"><label>Название коллекции<input id="collection-name" required maxlength="100" autocomplete="off"></label>
    <p>${prose(hint)}</p></div>
    <footer class="panel-foot"><p role="alert"></p>
      <button class="primary">${icon('check')}Сохранить</button>
      <button type="button">${icon('back')}Отмена</button>
    </footer>`
  area.replaceChildren(form)
  const field = el<HTMLInputElement>('input', form)
  if (filter) field.value = filterName(filter).slice(0, 100)
  field.focus()
  field.select()
  const alert = el('[role=alert]', panel)
  const restore = () => {
    heading.textContent = title
    area.replaceChildren(...previous)
    trigger.focus()
  }
  el('button[type=button]', form).onclick = restore
  field.oninput = () => { alert.textContent = '' }
  form.onsubmit = async event => {
    event.preventDefault()
    const name = field.value.trim()
    if (!name) {
      alert.textContent = 'Введите название коллекции'
      field.focus()
      return
    }
    await write(panel, async () => {
      const created = await api<Collection>('collections', { name, filter })
      await done(created)
    })
  }
  return restore
}

function filterSection(key: string, index: string, title: string, all: string, options: Map<string, string>, selected: string) {
  const values = [['', all], ...options]
  return `<details class="panel-section" id="pick-${key}">
    <summary><span class="panel-index">${index}</span><span>${title}</span>${icon('plus')}<small></small></summary>
    <div class="filter-options" role="radiogroup" aria-label="${title}">
      ${values.map(([value, name]) => `<label><input type="radio" name="pick-${key}" value="${escape(value)}"
        ${value === (options.has(selected) ? selected : '') ? 'checked' : ''}>${escape(name)}</label>`).join('')}
    </div>
  </details>`
}

export async function chooseCollection(entries: Entry[], preset = initial, startOnTops = false) {
  const panel = menu('Подборки')
  const saving = pendingRatings()
  if (saving) {
    el('.collection-body', panel).textContent = 'Сохраняем оценки…'
    await saving
    if (!panel.open) return
  }
  const ratings = new Map(Array.from({length: 10}, (_, i) => [String(10 - i), String(10 - i)] as const))
  ratings.set('0', 'Без оценки')
  const area = el('.collection-body', panel)
  const years = [...new Set(entries.flatMap(e => e.year ? [String(e.year)] : []))].sort().reverse()
  const genres = new Map<string, string>()
  for (const e of entries) for (const genre of e.genres) genres.set(fold(genre), genre)
  const tags = [...genres.values()].sort((a,b) => a.localeCompare(b, 'ru'))
  area.innerHTML = `<div class="panel-scroll">
    <div id="pick-covers" aria-hidden="true"></div>
    <p id="filter-empty" role="status"></p>
    <section class="collection-filter" aria-label="Подборка по фильтру">
      ${filterSection('type', '01', 'Тип', 'Все типы', kinds, preset.type)}
      ${filterSection('year', '02', 'Год выхода', 'Все годы', new Map(years.map(y => [y, y])), String(preset.year))}
      ${filterSection('genre', '03', 'Жанр', 'Все жанры', new Map(tags.map(t => [t, t])), genres.get(fold(preset.genre)) || '')}
      ${filterSection('rating', '04', 'Рейтинг', 'Все оценки', ratings, String(preset.rating))}
    </section>
    <button id="reset-filter" class="under">Сбросить фильтр</button>
    <section class="collection-list">
      <header><h2>Мои коллекции</h2>
        <button id="create-collection">${icon('plus')} Создать коллекцию</button>
      </header>
      <div id="saved-collections">Загрузка…</div>
    </section>
  </div>
  <footer class="panel-foot"><p role="alert"></p>
    <button id="show-filter" class="primary" aria-live="polite"></button>
    <button id="save-filter">${icon('filter')}Сохранить фильтр</button>
  </footer>`
  selectionTabs(panel, entries, startOnTops)
  const rating = el('#pick-rating', area)
  rating.insertAdjacentHTML('beforeend', `<label class="rating-rule"><span>И выше</span>
      <input class="panel-switch" type="checkbox" ${preset.minRating ? 'checked' : ''}></label>`)
  const minimum = el<HTMLInputElement>('.rating-rule input', rating)
  const selected = (key: string) => el<HTMLInputElement>('#pick-' + key + ' input:checked', area).value
  const read = (): Filter => ({
    type: selected('type'),
    year: Number(selected('year')) || null,
    genre: selected('genre'),
    ...ratingFilter(selected('rating'), minimum.checked)
  })
  const sections = area.querySelectorAll<HTMLDetailsElement>('.panel-section')
  const reset = el<HTMLButtonElement>('#reset-filter', area)
  const show = el<HTMLButtonElement>('#show-filter', panel)
  const save = el<HTMLButtonElement>('#save-filter', panel)
  const update = () => {
    const f = read()
    minimum.parentElement!.hidden = !f.rating
    if (!f.rating) minimum.checked = false
    const result = filterEntries(entries, f)
    el('#pick-covers', panel).innerHTML = result.length ? result.slice(0, 6).map(e =>
      e.cover ? `<img alt="" src="${escape(coverUrl(e.cover, 120))}">` : `<span>${escape(e.title)}</span>`).join('') : ''
    el('#filter-empty', panel).textContent = result.length ? '' : entries.length
      ? 'Ничего не найдено. Измените условия или сбросьте фильтр.'
      : 'В архиве пока нет карточек.'
    show.disabled = !result.length
    show.innerHTML = icon('back') + 'Показать · ' + result.length
    reset.hidden = save.disabled = !(f.genre || f.type || f.year || f.rating != null)
    for (const section of sections) {
      const current = el<HTMLInputElement>('input:checked', section)
      section.classList.toggle('done', !!current.value)
      el('small', section).textContent = section === rating ? ratingName(f) : current.value ? current.parentElement!.textContent : ''
    }
  }
  reset.onclick = () => {
    for (const section of sections) el<HTMLInputElement>('input', section).checked = true
    update()
    el('summary', area).focus()
  }
  el('.collection-filter', area).onchange = update
  update()
  const open = (id: string) => { panel.close(); openSelection(id) }
  show.onclick = () => {
    const f = read()
    const params = new URLSearchParams({ type: f.type, year: f.year?.toString() || '', genre: f.genre })
    if (f.rating != null) params.set('rating', String(f.rating))
    if (f.minRating) params.set('minRating', '1')
    open('filter?' + params)
  }
  save.onclick = () => createForm(panel, read(), c => { if (panel.open) open(c.id) })
  el('#create-collection', panel).onclick = () => createForm(panel, null, c => { if (panel.open) open(c.id) })
  const list = el('#saved-collections', panel)
  api<Collection[]>('collections').then(items => {
    list.textContent = items.length ? '' : 'Пока нет сохранённых коллекций'
    for (const c of items) {
      const button = document.createElement('button')
      button.className = 'collection-link'
      button.innerHTML = `<span>${prose(c.name)}<small>${c.filter ? escape(filterName(c.filter)) : 'Свой выбор'}</small></span>
        <span>${members(entries, c).length}</span>${icon('back')}`
      button.onclick = () => open(c.id)
      const row = document.createElement('div')
      row.className = 'saved-row'
      const remove = document.createElement('button')
      remove.setAttribute('aria-label', 'Удалить коллекцию «' + c.name + '»')
      remove.innerHTML = icon('close')
      remove.onclick = async () => {
        if (!confirm('Удалить коллекцию «' + c.name + '»? Произведения останутся в архиве.')) return
        await write(panel, async () => {
          await api('collections/' + c.id, {}, 'DELETE')
          const neighbor = row.nextElementSibling || row.previousElementSibling
          row.remove()
          if (!list.children.length) list.textContent = 'Пока нет сохранённых коллекций'
          if (panel.open && location.hash === '#collection/' + c.id) {
            panel.close()
            back()
          }
          return neighbor ? el('.collection-link', neighbor) : el('#create-collection', area)
        })
      }
      row.append(button, remove)
      list.append(row)
    }
  }).catch(error => { list.textContent = errorText(error) })
}

function membership(entries: Entry[], entry: Entry, updateCount: (count: number) => void, changed: (id: string) => void) {
  const panel = menu('В подборки')
  const area = el('.collection-body', panel)
  area.innerHTML = `<div class="panel-scroll"><h2 id="membership-heading">Коллекции</h2>
      <div id="membership-list">Загрузка…</div>
      <section id="top-membership"></section></div>
    <footer class="panel-foot"><p role="alert"></p>
      <button id="membership-done" class="primary">${icon('check')}Готово</button>
      <button id="create-collection">${icon('plus')} Создать коллекцию</button>
    </footer>`
  mountTopMembership(el('#top-membership', panel), entry, action => { void write(panel, action) }, entries)
  const list = el('#membership-list', panel)
  const done = el<HTMLButtonElement>('#membership-done', panel)
  done.onclick = () => panel.close()
  const create = el<HTMLButtonElement>('#create-collection', panel)
  const manual: Collection[] = []
  function syncCount() {
    updateCount(manual.filter(c => c.entryIds.includes(entry.id)).length)
  }
  async function setMembership(c: Collection, included: boolean) {
    const updated = await api<Collection>(`collections/${c.id}/entries/${entry.id}`, { included }, 'PUT')
    c.entryIds = updated.entryIds
    changed(c.id)
  }
  function render() {
    syncCount()
    list.innerHTML = manual.length ? '' : prose('Создайте коллекцию, чтобы добавить в неё эту карточку.')
    for (const c of manual) {
      const row = document.createElement('label')
      row.innerHTML = `<span>${escape(c.name)}</span><input class="panel-switch" type="checkbox">`
      const box = el<HTMLInputElement>('input', row)
      box.checked = c.entryIds.includes(entry.id)
      box.onchange = () => write(panel, async () => {
        try {
          await setMembership(c, box.checked)
          syncCount()
        } finally {
          box.checked = c.entryIds.includes(entry.id)
        }
      })
      list.append(row)
    }
  }
  create.disabled = true
  create.onclick = () => {
    const restore = createForm(panel, null, async c => {
      try {
        await setMembership(c, true)
      } finally {
        // Keep the new collection available for retry if membership failed.
        manual.unshift(c)
        restore()
        render()
      }
    })
  }
  api<Collection[]>('collections').then(items => {
    if (!panel.open) return
    create.disabled = false
    manual.push(...items.filter(c => !c.filter))
    render()
  }).catch(error => { list.textContent = errorText(error) })
}

export function showGallery(entries: Entry[], target: string | Entry, fromArchive: boolean) {
  const id = typeof target === 'string' ? target : ''
  const collectionRoute = 'collection/' + id
  const host = document.createElement('div')
  host.id = 'collection-view'
  host.classList.toggle('slide-info', !fromArchive)
  page.append(host)
  page.focus({ preventScroll: true })
  let viewer: ReturnType<typeof gallery> | undefined
  let removeActions: (() => void) | undefined
  let stale = false
  let preset = initial
  const choose = () => chooseCollection(entries, preset)

  function collectionBar() {
    header.innerHTML = `<button id="back" aria-label="В архив">${icon('back')}<span>В архив</span></button>
      ${brand}
      <div class="tools"><button id="collections" aria-label="Подборки" aria-haspopup="dialog">${icon('collections')}<span>Подборки</span></button></div>`
    el('#back').onclick = () => back()
    el('#collections').onclick = choose
  }

  let context: { name: string, results: Entry[] } | undefined
  function caption(item: Entry, name: string, results: Entry[]) {
    const index = results.findIndex(entry => entry.id === item.id)
    if (index < 0 || !host.isConnected) return
    const label = el('.gallery-caption', host)
    const format = (n: number) => String(n).padStart(2, '0')
    el('b', label).textContent = name
    el('span', label).textContent = format(index + 1) + ' / ' + format(results.length)
    label.hidden = false
  }

  // After editing, reloading or returning from a related work, the carousel
  // is no longer mounted. Recompute the position from the current membership.
  const sourceCollection = () => history.state?.collection ?? history.state?.from
  function restoreCaption(item: Entry) {
    if (context) return caption(item, context.name, context.results)
    const origin = sourceCollection()
    if (!origin?.startsWith('collection/')) return
    const source = origin.slice('collection/'.length)
    if (source.startsWith('filter?')) {
      const filter = readFilter(source)
      return caption(item, filterName(filter), filterEntries(entries, filter))
    }
    api<Collection[]>('collections').then(items => {
      const saved = items.find(c => c.id === source)
      if (saved) caption(item, saved.name, members(entries, saved))
    }).catch(() => { /* The entry remains usable if the collection is unavailable. */ })
  }

  function manage(item: Entry) {
    removeActions = ownerActions(item, updateCount => membership(entries, item, updateCount, changedId => {
      if (changedId === id) stale = true
      if (sourceCollection() === 'collection/' + changedId) {
        el('.gallery-caption', host).hidden = true
        context = undefined
        restoreCaption(item)
      }
    }))
    restoreCaption(item)
    viewer?.placeDetails(relatedPanel(item, entries))
  }

  // Keep the live carousel for the zoom in both directions. Other routes, or
  // a changed membership, need a fresh view of the current data.
  function navigate(route: string) {
    if (!viewer || typeof target !== 'string' || stale) return false
    if (!removeActions && route === 'work/' + viewer.current.id && history.state?.from === collectionRoute) {
      viewer.inspect(true)
      manage(viewer.current)
      return true
    }
    if (removeActions && route === collectionRoute) {
      removeActions()
      removeActions = undefined
      collectionBar()
      viewer.inspect(false)
      return true
    }
    return false
  }

  function open(item: Entry) {
    history.replaceState({ ...history.state, focusId: item.id }, '')
    go('work/' + item.id)
  }

  function display(name: string, results: Entry[], empty: string) {
    host.classList.remove('waiting-for-grid')
    const heading = `<div class="collection-head">
      <h1 class="collection-title" title="${escape(name)}">${escape(name)}</h1>
      <div class="collection-options">
        ${collectionSummary(results)}
        ${results.length ? `<button id="top-from-collection" aria-haspopup="dialog">${icon('plus')}Составить топ</button>` : ''}
      </div>
    </div>`
    if (!results.length) {
      host.innerHTML = `${heading}<div class="middle"><h2>${empty}</h2><button class="under"></button></div>`
      const action = el('button', host)
      action.textContent = preset === initial ? 'В архив' : 'Изменить фильтр'
      action.onclick = () => preset === initial ? back() : choose()
    } else {
      context = { name, results }
      viewer = gallery(host, results, heading, open, fromArchive, history.state?.focusId)
      el('#top-from-collection', host).onclick = () => {
        editTop(entries, top => openTop(top.id), undefined, { name, results })
      }
    }
    const summary = el<HTMLDetailsElement>('.collection-summary', host)
    host.onpointerdown = event => {
      if (!summary.contains(event.target as Node)) summary.open = false
    }
    host.onkeydown = event => {
      if (event.key === 'Escape' && summary.open) {
        event.preventDefault()
        summary.open = false
        el('summary', summary).focus()
      }
    }
  }

  if (typeof target === 'string') collectionBar()
  if (typeof target !== 'string') {
    viewer = gallery(host, [target], '', open, fromArchive)
    manage(target)
  } else if (id.startsWith('filter?')) {
    preset = readFilter(id)
    display(filterName(preset), filterEntries(entries, preset), 'Нет карточек с такими параметрами')
  } else {
    if (fromArchive) host.classList.add('waiting-for-grid')
    host.innerHTML = '<div class="middle" role="status">Загрузка…</div>'
    api<Collection[]>('collections').then(items => {
      if (!host.isConnected) return
      const current = items.find(c => c.id === id)
      if (!current) {
        display('Коллекции', [], 'Коллекция недоступна')
        return
      }
      preset = current.filter || initial
      display(current.name, members(entries, current), current.filter
        ? 'Нет карточек с такими параметрами'
        : 'Откройте карточку в архиве и нажмите на закладку')
    }).catch(error => {
      host.classList.remove('waiting-for-grid')
      host.textContent = errorText(error)
    })
  }
  function ratingChanged(event: Event) {
    const changed = (event as CustomEvent<Entry>).detail
    if (!context?.results.includes(changed)) return
    if (preset.rating != null && !filterEntries([changed], preset).length) {
      stale = true
      el('.gallery-caption', host).hidden = true
    }
    const stats = host.querySelector('.collection-rating')
    if (stats) stats.innerHTML = ratingStats(context.results)
    const preview = host.querySelector<HTMLElement>('.gallery-reading:not([hidden]) .gallery-rating[role=img]')
    if (preview && viewer?.current === changed) renderRating(preview, changed, false)
  }
  document.addEventListener('archive-rating-changed', ratingChanged)
  function dispose(returning: boolean) {
    document.removeEventListener('archive-rating-changed', ratingChanged)
    if (!returning) slideOut(host.querySelector('.gallery-info'))
    const transition = viewer?.dispose(returning)
    if (!transition) host.remove()
    return transition
  }
  // Editing replaces the reading controls. Rebuild them from current data on
  // return, since a save may also change membership in an automatic collection.
  function beginEdit(id: string) {
    if (!removeActions || viewer?.current.id !== id) return false
    stale = true
    removeActions()
    removeActions = undefined
    el('.gallery', host).classList.add('is-editing')
    el('.gallery-stage', host).inert = true
    return true
  }
  return { navigate, dispose, beginEdit }
}
