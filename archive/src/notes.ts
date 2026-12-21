import { highlighted, matchedNote } from './search'
import { prose } from './typography'
import './notes.css'
import { mountDatePicker } from './date-picker'
import { dateKey, formatDay, today } from './dates'
import type { CatalogEntry, Entry } from './types'
import { api, ApiError, el, errorText, icon, page, poster, types } from './ui'

export type Note = {
  id: string, entryId: string, date: string | null, text: string, createdAt?: number
  links?: { count: number, version: string }
  uncertainLinks?: boolean
}
type Options = {
  noteId?: string
  create?: boolean
  onSaved?: (entry: Entry, id: string, linksRevoked?: boolean) => void
  onWork?: () => void
}

const dayLabel = (day: string | null) => day ? formatDay(day) : 'Без даты'

const timeFormat = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' })
const createdFormat = new Intl.DateTimeFormat('ru', { day: '2-digit', month: '2-digit', year: 'numeric' })

export function noteLabel(note: Note, full = false) {
  const date = dayLabel(note.date)
  if (note.createdAt == null) return date
  const created = new Date(note.createdAt)
  const time = timeFormat.format(created)
  if (note.date === dateKey(created)) return date + ' · ' + time
  return full ? date + ' · Создана ' + createdFormat.format(created) + ' в ' + time : date
}

// Keep the existing scroller and its focus. Animate the remaining rows from
// their previous positions, including any scroll clamping at the end of the list.
async function collapseRow(row: HTMLElement) {
  const list = row.parentElement!
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
  list.focus({ preventScroll: true })
  if (motion) {
    list.inert = true
    const fade = row.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-5px)' }],
      { duration: 110, easing: 'ease-out', fill: 'forwards' })
    await fade.finished.catch(() => {})
    list.inert = false
  }
  if (!row.isConnected) return
  list.querySelector('[role=alert]')?.remove()
  const neighbor = row.nextElementSibling ?? row.previousElementSibling
  const positions = motion ? [...list.querySelectorAll('article')].map(node =>
    ({ node, top: node.getBoundingClientRect().top })) : []
  row.remove()
  if (!list.querySelector('article')) list.innerHTML = '<p role="status">Записей пока нет</p>'
  const frame = list.getBoundingClientRect()
  for (const { node, top } of positions) {
    if (node === row) continue
    const rect = node.getBoundingClientRect()
    if (rect.bottom < frame.top || rect.top > frame.bottom || top === rect.top) continue
    const distance = Math.max(-frame.height, Math.min(frame.height, top - rect.top))
    node.animate([{ transform: 'translateY(' + distance + 'px)' }, { transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(.22,.75,.22,1)' })
  }
  const target = neighbor?.querySelector('button')
  if (target && target.getBoundingClientRect().top >= frame.top && target.getBoundingClientRect().bottom <= frame.bottom)
    target.focus({ preventScroll: true })
  else list.focus({ preventScroll: true })
}

const openPanels = new Set<AbortController>()

export function discardNotes() {
  for (const controller of openPanels) controller.abort()
}

export function openNotes(item: CatalogEntry, options: Options = {}) {
  const match = !options.noteId && !options.create && !options.onWork ? matchedNote(item.id) : undefined
  const path = 'entries/' + item.id + '/notes'
  let revision: number
  let dirty = () => false
  let saving = false
  const panel = document.createElement('dialog')
  panel.id = 'notes-panel'
  panel.className = 'side-panel'
  panel.setAttribute('aria-labelledby', 'notes-heading notes-title')
  panel.innerHTML = `<div class="panel-head"><h1 id="notes-heading">Мои мысли</h1>
    <button class="panel-close" aria-label="Закрыть">${icon('close')}</button></div>
    <div class="notes-source"></div>
    <div class="panel-body"></div>`
  const deletion = document.createElement('dialog')
  deletion.id = 'note-delete-dialog'
  deletion.setAttribute('aria-labelledby', 'note-delete-heading')
  deletion.setAttribute('aria-describedby', 'note-delete-warning note-links-message')
  deletion.innerHTML = `<h2 id="note-delete-heading">Удалить запись?</h2>
    <div class="note-delete-body" tabindex="0" aria-label="Текст и условия удаления">
      <div id="note-delete-preview">
        <strong></strong><span></span>
        <p id="note-delete-text"></p>
        <button class="under" aria-controls="note-delete-text" aria-expanded="false">Показать полностью</button>
      </div>
      <p id="note-delete-warning">${prose('Эту запись нельзя будет восстановить. Карточка и другие записи останутся.')}</p>
      <div id="note-links" hidden>
        <p id="note-links-message"></p>
        <label><span>Отключить доступ</span><input type="checkbox" class="panel-switch"></label>
      </div>
      <p id="note-legacy-links" hidden>${prose('Копия могла остаться по старой ссылке. Проверьте «Активные ссылки» в карточке и при необходимости отключите доступ.')}</p>
    </div>
    <p role="alert"></p>
    <div class="note-delete-actions">
      <button autofocus>Отмена</button>
      <button class="note-remove">Удалить</button>
    </div>`
  page.append(panel, deletion)
  const body = el('.panel-body', panel)
  const heading = el('#notes-heading', panel)
  const listeners = new AbortController()
  const { signal } = listeners
  openPanels.add(listeners)
  signal.addEventListener('abort', () => {
    openPanels.delete(listeners)
    deletion.close()
    deletion.remove()
  }, { once: true })

  function close() {
    if (saving || (dirty() && !confirm('Закрыть без сохранения изменений?'))) return false
    listeners.abort()
    panel.close()
    return true
  }
  el('.panel-close', panel).onclick = close
  function renderSource(work: CatalogEntry) {
    const source = el('.notes-source', panel)
    source.innerHTML = `${poster(work.cover)}
      <div><span>${types[work.type]}${work.year ? ' · ' + work.year : ''}</span>
        <h2 id="notes-title">${prose(work.title)}</h2>
        ${options.onWork ? '<button class="under">Открыть карточку</button>' : ''}
      </div>`
    if (options.onWork) el('button', source).onclick = () => {
      if (close()) options.onWork?.()
    }
  }
  renderSource(item)
  panel.oncancel = event => {
    event.preventDefault()
    close()
  }
  panel.onclick = event => {
    if (event.target === panel && event.clientX < panel.getBoundingClientRect().left) close()
  }
  panel.onclose = () => {
    listeners.abort()
    panel.remove()
  }
  const route = location.href
  const state = history.state
  window.addEventListener('popstate', event => {
    if (!close()) {
      event.stopImmediatePropagation()
      history.pushState(state, '', route)
    }
  }, { capture: true, signal })
  window.addEventListener('beforeunload', event => {
    if (saving || dirty()) {
      event.preventDefault()
      event.returnValue = true
    }
  }, { signal })

  const cancel = el<HTMLButtonElement>('[autofocus]', deletion)
  const remove = el<HTMLButtonElement>('.note-remove', deletion)
  cancel.onclick = () => deletion.close()
  deletion.oncancel = event => {
    if (saving) event.preventDefault()
  }

  function confirmDeletion(note: Note, row: HTMLElement) {
    if (saving || deletion.open) return
    const preview = el('#note-delete-preview', deletion)
    el('strong', preview).innerHTML = prose(el('#notes-title', panel).textContent ?? '')
    el(':scope > span', preview).textContent = noteLabel(note, true)
    const scroll = el('.note-delete-body', deletion)
    const text = el('p', preview)
    const more = el<HTMLButtonElement>('button', preview)
    const links = el('#note-links', deletion)
    const revoke = el<HTMLInputElement>('input', links)
    const message = el('#note-links-message', links)
    links.hidden = !note.links
    revoke.checked = false
    el('#note-legacy-links', deletion).hidden = !note.uncertainLinks
    const describeLinks = () => {
      const count = note.links?.count
      message.innerHTML = !count ? '' : prose(revoke.checked
        ? (count === 1 ? 'После удаления эта ссылка перестанет работать.' : 'После удаления эти ссылки перестанут работать.')
        : count === 1 ? 'Копию записи можно будет прочитать, пока действует ссылка.'
          : 'Копию записи можно прочитать по всем действующим ссылкам (' + count + ').')
    }
    describeLinks()
    revoke.onchange = describeLinks
    text.innerHTML = prose(note.text)
    more.hidden = false
    const expand = (expanded: boolean) => {
      text.classList.toggle('expanded', expanded)
      more.setAttribute('aria-expanded', String(expanded))
      more.textContent = expanded ? 'Свернуть' : 'Показать полностью'
    }
    expand(false)
    more.onclick = () => {
      expand(!text.classList.contains('expanded'))
      deletion.scrollTop = scroll.scrollTop = 0
    }
    const alert = el('[role=alert]', deletion)
    alert.textContent = ''
    remove.onclick = async () => {
      if (saving || !deletion.open) return
      saving = cancel.disabled = remove.disabled = revoke.disabled = true
      remove.textContent = 'Удаление…'
      alert.textContent = ''
      let result: { entry: Entry, id: string }
      try {
        result = await api(path + '/' + encodeURIComponent(note.id), {
          updatedAt: revision, linkVersion: note.links?.version, revokeLinks: revoke.checked
        }, 'DELETE', signal)
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
          deletion.close()
          read(note.id, false, 'Запись или ссылки изменились. Проверьте, какую запись удаляете.')
        } else {
          alert.textContent = errorText(error)
        }
        return
      } finally {
        saving = cancel.disabled = remove.disabled = revoke.disabled = false
        remove.textContent = 'Удалить'
        if (deletion.open && alert.textContent) cancel.focus()
      }
      if (signal.aborted) return
      deletion.close()
      revision = result.entry.updatedAt
      const add = el<HTMLButtonElement>('.primary', body)
      add.disabled = saving = true
      try {
        await collapseRow(row)
      } finally {
        add.disabled = saving = false
      }
      if (!signal.aborted) options.onSaved?.(result.entry, result.id, revoke.checked)
    }
    deletion.showModal()
    more.hidden = text.scrollHeight <= text.clientHeight + 1
    deletion.scrollTop = scroll.scrollTop = 0
  }

  async function read(selected?: string, create = false, warning = '') {
    dirty = () => false
    heading.textContent = 'Мои мысли'
    body.innerHTML = `<div class="panel-scroll" tabindex="0"><p role="status">Загрузка…</p></div>
      <div class="panel-foot"><button class="primary">${icon('plus')}Новая мысль</button></div>`
    const add = el<HTMLButtonElement>('.primary', body)
    add.disabled = true
    add.onclick = () => { if (!saving) edit() }
    const list = el('.panel-scroll', body)
    list.focus({ preventScroll: true })
    let notes: Note[]
    try {
      // Read the revision first so concurrent changes always cause a conflict on save.
      const current = await api<Entry>('entries/' + item.id, undefined, 'GET', signal)
      if (!list.isConnected || signal.aborted) return
      renderSource(current)
      revision = current.updatedAt
      if (warning && selected) options.onSaved?.(current, selected)
      if (create) return edit()
      add.disabled = false
      notes = await api<Note[]>(path, undefined, 'GET', signal)
    } catch (error) {
      if (!list.isConnected || signal.aborted) return
      list.innerHTML = '<p role="alert"></p><button class="under">Повторить</button>'
      el('p', list).textContent = errorText(error)
      el('button', list).onclick = () => read(selected, create, warning)
      return
    }
    if (!list.isConnected || signal.aborted) return
    list.replaceChildren()
    if (warning) {
      const alert = document.createElement('p')
      alert.setAttribute('role', 'alert')
      alert.textContent = warning
      list.append(alert)
    }
    if (!notes.length) list.insertAdjacentHTML('beforeend', '<p role="status">Записей пока нет</p>')
    for (const note of notes) {
      const row = document.createElement('article')
      row.dataset.noteId = note.id
      row.innerHTML = `<div class="notes-line"><h2>${noteLabel(note)}</h2>
        <button aria-label="Редактировать мысль, ${noteLabel(note)}">${icon('edit')}</button>
        <button class="note-remove" aria-haspopup="dialog" aria-label="Удалить мысль, ${noteLabel(note)}">${icon('trash')}</button></div><p></p>`
      el('p', row).innerHTML = note.id === match?.noteId && selected === note.id
        ? highlighted(note.text, match.query) : prose(note.text)
      el('button', row).onclick = () => edit(note)
      el('.note-remove', row).onclick = () => confirmDeletion(note, row)
      if (note.id === selected) row.setAttribute('aria-current', 'true')
      list.append(row)
    }
    const current = list.querySelector('article[aria-current]')
    if (!warning && current) {
      current.scrollIntoView({ block: 'start' })
      current.querySelector('mark')?.scrollIntoView({ block: 'nearest' })
    }
  }

  function edit(note?: Note) {
    heading.textContent = note ? 'Редактировать мысль' : 'Новая мысль'
    body.innerHTML = `<form class="panel-body">
      <div class="panel-scroll">
        <div class="notes-line">
          <button type="button" class="notes-date" aria-expanded="false" aria-controls="notes-picker">
            ${icon('calendar')}<span></span></button>
          <button type="button" class="notes-clear under">Без даты</button>
        </div>
        <div id="notes-picker" hidden></div>
        <textarea required placeholder="О чём вы думаете?" aria-label="Текст мысли"></textarea>
      </div>
      <div class="panel-foot"><p role="alert"></p>
        <button type="submit" class="primary">${icon('check')}Сохранить</button>
        <button type="button" class="notes-cancel">Отмена</button>
      </div></form>`
    const form = el<HTMLFormElement>('form', body)
    const input = el<HTMLTextAreaElement>('textarea', form)
    const picker = el('#notes-picker', form)
    const toggle = el('.notes-date', form)
    const clear = el('.notes-clear', form)
    const alert = el('[role=alert]', form)
    input.value = note?.text ?? ''
    const initialText = input.value
    const initialDay = note ? note.date : today()
    let day = initialDay
    dirty = () => input.value !== initialText || day !== initialDay

    function showPicker(open: boolean) {
      picker.hidden = !open
      toggle.setAttribute('aria-expanded', String(open))
      if (open) {
        mountDatePicker(picker, day ?? '', value => setDay(value))
        el('#calendar-days [tabindex="0"]', picker).focus()
      } else toggle.focus()
    }
    function setDay(value: string | null) {
      day = value
      clear.hidden = !day || note?.date !== null
      el('span', toggle).textContent = dayLabel(day)
      toggle.setAttribute('aria-label', 'Дата записи, ' + dayLabel(day))
      if (!picker.hidden) showPicker(false)
    }
    setDay(day)
    toggle.onclick = () => showPicker(!!picker.hidden)
    clear.onclick = () => { setDay(null); toggle.focus() }
    el('.notes-cancel', form).onclick = () => {
      if (!saving && (!dirty() || confirm('Отменить изменения?'))) read(note?.id ?? options.noteId)
    }
    form.onkeydown = event => {
      if (event.defaultPrevented || event.isComposing) return
      if (event.key === 'Escape' && !picker.hidden) {
        event.preventDefault()
        showPicker(false)
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        form.requestSubmit()
      }
    }
    form.onsubmit = async event => {
      event.preventDefault()
      if (saving) return
      const text = input.value.trim()
      if (!text) {
        alert.textContent = 'Введите текст мысли.'
        input.focus()
        return
      }
      saving = true
      alert.textContent = ''
      const controls = form.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement | HTMLInputElement>('button:enabled,textarea,input')
      controls.forEach(control => { control.disabled = true })
      let result: { entry: Entry, id: string }
      try {
        result = await api(path, { id: note?.id, date: day, text, updatedAt: revision }, 'POST', signal)
      } catch (error) {
        if (signal.aborted) return
        alert.textContent = error instanceof ApiError && error.status === 409
          ? 'Карточка изменилась. Скопируйте текст, обновите страницу и сохраните запись ещё раз.'
          : errorText(error)
        controls.forEach(control => { control.disabled = false })
        input.focus()
        return
      } finally {
        saving = false
      }
      if (signal.aborted) return
      read(result.id)
      options.onSaved?.(result.entry, result.id)
    }
    input.focus()
  }

  panel.showModal()
  read(options.noteId ?? match?.noteId, options.create)
}
