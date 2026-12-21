import { guestTop } from './top-share'
import type { TopSnapshot } from './top-types'
import { prose } from './typography'
import './sharing.css'
import { noteLabel, type Note } from './notes'
import { pendingRating } from './rating'
import { cachedDetails, loadDetails } from './details'
import unavailable from './unavailable.html?raw'
import type { Entry, CatalogEntry } from './types'
import { api, ApiError, bar, brand, el, errorText, escape, go, header, icon, page, poster, types, work } from './ui'

type Link = { id: string, expiresAt: number }
type Snapshot = { entry: Partial<Entry>, expiresAt: number, now: number }

function date(ms: number) {
  return new Date(ms).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'medium' })
}

export type OnDelete = (id: string, undo: string) => void

export function ownerActions(entry: CatalogEntry, onCollect: (updateCount: (count: number) => void) => void) {
  const origin = history.state?.from
  const collection = origin?.startsWith('collection/')
  const related = origin?.startsWith('work/')
  const calendar = origin === 'calendar'
  const diary = origin === 'diary'
  const label = diary ? 'К дневнику' : calendar ? 'К календарю' : collection ? 'К коллекции' : related ? 'К карточке' : 'В архив'
  bar(diary || calendar || collection || related ? origin : '', label)

  const footer = document.createElement('footer')
  footer.className = 'gallery-footer'
  footer.innerHTML = `
    <button id="share" class="primary gallery-action">${icon('share')} Поделиться</button>
  `
  el('#share', footer).onclick = () => go('share/' + entry.id)
  el('.gallery-info', page).append(footer)

  const actions = document.createElement('section')
  actions.className = 'gallery-owner'
  actions.innerHTML = `
    <div class="gallery-tools">
      <button id="edit">${icon('edit')} Изменить</button>
      <button id="add-to-collection" aria-haspopup="dialog">
        ${icon('bookmark')}<span>Коллекции</span><strong hidden></strong>
      </button>
    </div>
    <div id="list"></div><p role="alert"></p>`
  el('#edit', actions).onclick = () => go('edit/' + entry.id)
  const collect = el('#add-to-collection', actions)
  const counter = el('strong', collect)
  let countKnown = false
  function updateCount(count: number) {
    countKnown = true
    el('span', collect).textContent = count ? 'Коллекции' : 'В коллекцию'
    counter.hidden = !count
    counter.textContent = count ? String(count) : ''
    collect.title = count ? `В личных коллекциях: ${count}. Выбрать коллекции и топы` : 'Добавить в коллекцию или топ'
    collect.setAttribute('aria-label', collect.title)
  }
  collect.onclick = () => onCollect(updateCount)
  api<{ count: number }>(`entries/${entry.id}/collection-count`).then(({ count }) => {
    // The open picker may already have supplied a newer, confirmed count.
    if (collect.isConnected && !countKnown) updateCount(count)
  }).catch(() => { /* Keep the neutral action available to open the picker. */ })
  const tools = el('.gallery-tools', actions)
  const reading = el('.gallery-reading', page)
  reading.append(actions)
  const addCover = el<HTMLButtonElement>('.gallery-add-cover', page)
  if (!entry.cover) {
    addCover.innerHTML = icon(entry.type) + '<span>Добавить обложку</span>'
    addCover.onclick = () => {
      el('#edit', reading).click()
      page.querySelector<HTMLInputElement>('#file')?.click()
    }
  }
  function savingRating() {
    // Opening the file chooser requires the editor to mount in this same click.
    addCover.disabled = true
    pendingRating(entry.id)?.then(() => {
      if (actions.isConnected) addCover.disabled = false
    })
  }
  reading.addEventListener('rating-saving', savingRating)
  const list = el('#list', actions)
  const error = el('[role=alert]', actions)
  if (!cachedDetails(entry)) {
    const buttons = [addCover, ...tools.querySelectorAll('button'), ...footer.querySelectorAll('button')]
    buttons.forEach(button => button.disabled = true)
    loadDetails(entry).then(() => {
      if (actions.isConnected) buttons.forEach(button => button.disabled = false)
    }).catch(reason => {
      if (!actions.isConnected) return
      const detailError = document.createElement('p')
      detailError.setAttribute('role', 'alert')
      detailError.textContent = errorText(reason)
      const retry = document.createElement('button')
      retry.className = 'under'
      retry.textContent = 'Обновить страницу'
      retry.onclick = () => location.reload()
      detailError.append(' ', retry)
      list.before(detailError)
    })
  }
  let request = 0
  async function loadLinks() {
    const version = ++request
    const active = await api<Link[]>(`entries/${entry.id}/shares`)
    if (version !== request || !actions.isConnected) return
    if (!active.length) return
    list.innerHTML = '<h3>Активные ссылки</h3>'
    for (const link of active) {
      const row = document.createElement('div')
      row.className = 'row'
      row.innerHTML = `<span>До ${date(link.expiresAt)}</span><button class="under">Отключить</button>`
      const button = el<HTMLButtonElement>('button', row)
      button.onclick = async () => {
        button.disabled = true
        error.textContent = ''
        try {
          await api('shares/' + link.id, {}, 'DELETE')
          row.remove()
          if (!list.querySelector('.row')) list.textContent = 'Все ссылки отключены'
        } catch (e) {
          error.textContent = errorText(e)
          button.disabled = false
        }
      }
      list.append(row)
    }
  }
  function refreshLinks() {
    list.replaceChildren()
    error.textContent = ''
    loadLinks().catch(e => { error.textContent = errorText(e) })
  }
  reading.addEventListener('linksrevoked', refreshLinks)
  refreshLinks()
  return () => {
    reading.removeEventListener('linksrevoked', refreshLinks)
    reading.removeEventListener('rating-saving', savingRating)
    addCover.disabled = false
    addCover.onclick = null
    tools.remove()
    footer.remove()
    actions.remove()
  }
}

const labels = {
  rating: 'Оценка', recommendation: 'Рекомендация', thoughts: 'Мои мысли',
  type: 'Тип', description: 'Краткое описание', creator: 'Автор или режиссёр'
}

export function guestOrigin() {
  return location.origin
}

export function preview(entry: Entry, refresh: (id: string) => Promise<Entry>) {
  bar('work/' + entry.id, 'К карточке')
  const origin = guestOrigin()
  const local = true
  const keys = (Object.keys(labels) as Array<keyof typeof labels>).filter(key => entry[key] || (key === 'thoughts' && entry.noteCount))
  const details = {
    type: types[entry.type], creator: entry.creator, rating: entry.rating ? entry.rating + ' из 10' : '',
    description: '', thoughts: '', recommendation: ''
  }
  page.innerHTML = `<section class="share-layout side-panel" aria-labelledby="share-title">
    <header class="panel-head">
      <h1 id="share-title">Поделиться</h1>
      <button id="switch-preview" class="under" aria-controls="sample" aria-expanded="false">Предпросмотр</button>
      <button class="panel-close" aria-label="Закрыть настройки ссылки">${icon('close')}</button>
    </header>
    <div id="sample" role="region" aria-label="Предпросмотр для получателя" tabindex="0"></div>
    <div class="panel-scroll">
      <div class="share-item">${entry.cover ? poster(entry.cover) : ''}<b>${prose(entry.title)}</b></div>
      <p class="share-hint">${prose((entry.cover ? 'Название и обложка видны всегда.' : 'Название видно всегда.') + (keys.length ? ' Что ещё показать?' : ''))}</p>
      <div class="options">${keys.map((key, i) =>
        `<label class="panel-section">
          <span class="panel-index" aria-hidden="true">${String(i+1).padStart(2, '0')}</span>
          <span>${labels[key]}${details[key] ? `<small>${escape(details[key])}</small>` : ''}</span>
          <input class="panel-switch" type="checkbox" value="${key}" aria-label="${labels[key]}" ${['rating', 'recommendation'].includes(key) ? 'checked' : ''}>
        </label>`
      ).join('')}</div>
    </div>
    <footer class="panel-foot" id="create">
      <p class="share-hint">${prose(local
        ? 'Ссылка действует 24 часа и откроется только в этом браузере.'
        : 'В течение 24 часов любой, у кого есть ссылка, увидит эту версию карточки.')}</p>
      <p role="alert"></p>
      <button class="primary"><span class="review-label">Посмотреть перед отправкой</span><span class="create-label">${local ? icon('copy') + 'Скопировать локальную ссылку' : icon('share') + 'Создать ссылку и скопировать'}</span></button>
    </footer>
  </section>`
  const layout = el('.share-layout')
  const sample = el('#sample')
  const toggle = el('#switch-preview')
  function showPreview(showing: boolean) {
    layout.classList.toggle('show-preview', showing)
    toggle.setAttribute('aria-expanded', String(showing))
    toggle.textContent = showing ? 'К настройкам' : 'Предпросмотр'
    if (showing) {
      sample.scrollTop = 0
      sample.focus({ preventScroll: true })
      if (thoughts?.checked) sample.querySelector('.note.thoughts')?.scrollIntoView({ block: 'nearest' })
    }
  }
  toggle.onclick = () => showPreview(!layout.classList.contains('show-preview'))
  el('.panel-close', layout).onclick = () => el('#back').click()
  const inputs = [...page.querySelectorAll<HTMLInputElement>('input')]
  const fields = () => inputs.filter(input => input.checked).map(input => input.value)
  const thoughts = inputs.find(input => input.value === 'thoughts')
  const multiple = (entry.noteCount ?? 0) > 1 || !entry.thoughts
  const picker = document.createElement('div')
  picker.className = 'share-notes'
  picker.hidden = true
  thoughts?.closest('label')?.after(picker)
  let note: Pick<Note, 'id' | 'text'> | undefined
  let loading = false
  let loaded = false
  async function choices() {
    if (loading || loaded) return
    loading = true
    picker.textContent = 'Загрузка…'
    try {
      const notes = await api<Note[]>('entries/' + entry.id + '/notes')
      if (!picker.isConnected) return
      picker.textContent = 'Выберите одну запись'
      for (const [index, n] of notes.entries()) {
        const row = document.createElement('div')
        const option = document.createElement('button')
        option.setAttribute('aria-pressed', 'false')
        option.innerHTML = `<b>${index + 1}. ${escape(noteLabel(n, true))}</b>${icon('check')}<span id="choice-${index}"></span>`
        const content = el('span', option)
        const chars = Array.from(n.text)
        const long = chars.length > 140
        const short = long ? chars.slice(0, 90).join('') + ' … ' + chars.slice(-40).join('') : n.text
        content.innerHTML = prose(short)
        option.onclick = () => {
          note = n
          for (const child of picker.querySelectorAll('[aria-pressed]')) child.setAttribute('aria-pressed', String(child === option))
          update()
        }
        row.append(option)
        if (long) {
          const expand = document.createElement('button')
          expand.className = 'under'
          expand.setAttribute('aria-controls', content.id)
          expand.setAttribute('aria-expanded', 'false')
          expand.textContent = 'Читать целиком'
          expand.onclick = () => {
            const open = expand.getAttribute('aria-expanded') === 'false'
            expand.setAttribute('aria-expanded', String(open))
            expand.textContent = open ? 'Свернуть' : 'Читать целиком'
            content.innerHTML = prose(open ? n.text : short)
            option.scrollIntoView({ block: 'start' })
          }
          row.append(expand)
        }
        picker.append(row)
      }
      loaded = notes.length > 0
      if (!loaded) picker.textContent = 'Записи изменились. Обновите страницу.'
    } catch (error) {
      picker.innerHTML = `<p role="alert">${escape(errorText(error))}</p><button class="under">Повторить загрузку</button>`
      el('button', picker).onclick = choices
    } finally { loading = false }
  }
  function update() {
    showPreview(false)
    el('[role=alert]', create).textContent = ''
    const selection = fields()
    picker.hidden = !thoughts?.checked || !multiple
    if (!picker.hidden) void choices()
    submit.disabled = !picker.hidden && !note
    // Keep the loaded cover in place as the visible fields change.
    const cover = sample.querySelector('.poster')
    const template = document.createElement('template')
    template.innerHTML = work({ title: entry.title, cover: entry.cover,
      ...Object.fromEntries(keys.filter(key => selection.includes(key)).map(key => [key, key === 'thoughts' && multiple ? note?.text : entry[key]])) })
    if (cover) el('.poster', template.content).replaceWith(cover)
    sample.replaceChildren(template.content)
  }
  inputs.forEach(input => { input.onchange = update })
  const create = el('#create')
  const submit = el<HTMLButtonElement>('button', create)
  update()
  submit.onclick = async () => {
    if (thoughts?.checked && matchMedia('(max-width: 749px)').matches && !layout.classList.contains('show-preview')) {
      showPreview(true)
      return
    }
    el('[role=alert]', create).textContent = ''
    submit.disabled = true
    picker.inert = true
    inputs.forEach(input => { input.disabled = true })
    try {
      const result = await api<Link & { url: string }>(`entries/${entry.id}/shares`, { fields: fields(), updatedAt: entry.updatedAt, noteId: thoughts?.checked ? note?.id : undefined })
      const url = new URL(result.url, origin).href
      create.innerHTML = `<p role="status">Ссылка создана</p>
        <p class="share-hint">${local ? 'Только в этом браузере. ' : ''}Доступ до ${date(result.expiresAt)} по местному времени</p>
        <input aria-label="Ссылка" readonly value="${escape(url)}">
        <button class="primary">${icon('copy')}Скопировать ещё раз</button>`
      const input = el<HTMLInputElement>('input', create)
      input.onclick = () => input.select()
      async function copy() {
        const status = el('[role=status]', create)
        try {
          await navigator.clipboard.writeText(url)
          status.textContent = 'Ссылка скопирована'
        } catch {
          status.textContent = 'Скопируйте адрес вручную'
          input.select()
        }
      }
      el('button', create).onclick = copy
      el('button', create).focus({ preventScroll: true })
      await copy()
    } catch (e) {
      const alert = el('[role=alert]', create)
      if (!(e instanceof ApiError)) {
        alert.textContent = 'Не удалось узнать, создана ли ссылка. Проверьте активные ссылки в карточке перед повторной попыткой.'
      } else if (e.status === 503) {
        alert.textContent = 'Не удалось создать ссылку. Попробуйте ещё раз.'
      } else {
        alert.textContent = errorText(e)
      }
      if (e instanceof ApiError && e.status === 409 && !e.id) {
        try {
          await refresh(entry.id)
          alert.textContent = 'Ссылку создать не удалось. Карточку изменили в другой вкладке. Проверьте её и снова выберите поля.'
          submit.textContent = 'Открыть новый предпросмотр'
          submit.onclick = () => go('share/' + entry.id, true)
          submit.disabled = false
          alert.scrollIntoView({ block: 'nearest' })
          return
        } catch (reason) {
          alert.textContent = errorText(reason)
        }
      }
      picker.inert = false
      inputs.forEach(input => { input.disabled = false })
      submit.disabled = false
    }
  }
}

export function guest(token: string) {
  header.innerHTML = brand
  let timer: number
  let version = 0
  let expired = false
  let displayed = false

  function close() {
    expired = true
    page.hidden = false
    version++
    window.clearTimeout(timer)
    document.title = 'Ссылка недоступна'
    header.hidden = true
    header.replaceChildren()
    page.innerHTML = unavailable
  }

  async function check() {
    if (expired) { page.hidden = false; return }
    const id = ++version
    const start = performance.now()
    try {
      const data = await api<Snapshot | { top: TopSnapshot, expiresAt: number, now: number }>('public/' + encodeURIComponent(token))
      if (id !== version) return
      const remaining = data.expiresAt - data.now - (performance.now() - start)
      if (remaining <= 0) return close()
      window.clearTimeout(timer)
      timer = window.setTimeout(close, remaining)
      if (!displayed) {
        if ('top' in data) guestTop(data.top, token)
        else page.innerHTML = work(data.entry)
      }
      displayed = true
      page.hidden = false
    } catch (error) {
      if (id !== version) return
      if (error instanceof ApiError && [403, 404, 410].includes(error.status)) return close()
      displayed = false
      page.innerHTML = '<div class="guest-error" role="alert"><p>Не удалось загрузить карточку. Проверьте соединение и попробуйте снова.</p><button class="under">Повторить</button></div>'
      page.hidden = false
      const retry = el<HTMLButtonElement>('button', page)
      retry.onclick = () => {
        retry.disabled = true
        void check()
      }
    }
  }
  const hide = () => { version++; page.hidden = true }
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', event => { if (event.persisted) void check() })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide()
    else if (expired) page.hidden = false
    else void check()
  })
  void check()
}
