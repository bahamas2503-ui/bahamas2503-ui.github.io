import { prose } from './typography'
import './drawer.css'
import { activityLabel, formatDay, isDay, today } from './dates'
import { mountDatePicker } from './date-picker'
import { cachedDetails } from './details'
import type { OnDelete } from './sharing'
import type { Entry } from './types'
import { api, ApiError, back, el, errorText, escape, go, icon, page, poster, ratingSteps, types } from './ui'

function covers(form: HTMLFormElement, title: HTMLTextAreaElement, type: RadioNodeList, initial: string) {
  const box = el('#chosen', form)
  const preview = form.closest('.gallery')?.querySelector<HTMLElement>('.gallery-card[aria-current=true]')
  const choices = el('#choices', form)
  const file = el<HTMLInputElement>('#file', form)
  const remove = el('#remove', form)
  const uploadLabel = el('#upload-label', form)
  const status = el('#cover-status', form)
  const uploadStatus = el('#upload-status', form)
  let timer = 0
  let controller: AbortController | undefined
  let cover = initial
  let generation = 0
  let pending = false

  function select(src: string) {
    generation++
    pending = false
    uploadStatus.textContent = ''
    file.value = ''
    cover = src
    if (src) {
      window.clearTimeout(timer)
      controller?.abort()
      choices.replaceChildren()
      status.textContent = ''
    }
    remove.hidden = !src
    uploadLabel.textContent = src ? 'Поменять' : 'Загрузить'
    box.innerHTML = poster(src)
    if (form.isConnected) form.dispatchEvent(new Event('coverchange'))
    if (preview && form.isConnected) {
      preview.innerHTML = poster(src)
      const image = preview.querySelector('img')
      if (image) image.onerror = () => {
        if (image.parentElement === preview) preview.innerHTML = poster()
      }
    }
  }
  select(initial)
  remove.onclick = () => {
    select('')
    lookup()
  }
  file.onchange = () => {
    const image = file.files?.[0]
    if (!image) return
    const id = ++generation
    pending = true
    uploadStatus.textContent = 'Загрузка…'
    const fail = () => {
      if (id !== generation) return
      pending = false
      file.value = ''
      uploadStatus.textContent = 'Не удалось загрузить. Выберите JPEG, PNG, GIF, WebP или AVIF до 8 МБ и 32 Мп.'
    }
    if (image.size > 8 * 1024 * 1024 || !/^image\/(jpeg|png|gif|webp|avif)$/.test(image.type)) return fail()
    const reader = new FileReader()
    reader.onerror = fail
    reader.onload = () => {
      if (id !== generation) return
      const img = new Image()
      img.onerror = fail
      img.onload = () => {
        if (id !== generation) return
        if (img.naturalWidth * img.naturalHeight > 32000000) fail()
        else select(img.src)
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(image)
  }

  function lookup() {
    window.clearTimeout(timer)
    controller?.abort()
    choices.replaceChildren()
    if (cover) return
    const value = title.value.trim()
    status.textContent = value ? 'Ищем обложки…' : ''
    if (!value) return
    const { signal } = controller = new AbortController()
    const params = new URLSearchParams({ title: value, type: type.value })
    timer = window.setTimeout(async () => {
      if (!form.isConnected) return
      try {
        const urls = await api<string[]>('covers?' + params, undefined, 'GET', signal)
        if (signal.aborted) return
        status.textContent = urls.length ? 'Выберите обложку' : 'Обложек не найдено'
        urls.forEach((url, index) => {
          const button = document.createElement('button')
          button.type = 'button'
          button.setAttribute('aria-label', 'Обложка ' + (index + 1))
          button.innerHTML = poster(url)
          button.onclick = () => select(url)
          choices.append(button)
        })
      } catch {
        if (!signal.aborted) status.textContent = 'Поиск обложек недоступен'
      }
    }, 450)
  }
  title.oninput = lookup
  el('#type', form).onchange = lookup
  lookup()
  return () => pending ? undefined : cover
}

function ratingField(form: HTMLFormElement, initial: number | null) {
  const field = el('#rating-field', form)
  let rating = initial
  field.innerHTML = `<div class="rating-heading">
    <b id="rating-label">Оценка</b><span id="rating-value" aria-hidden="true"></span>
    <button type="button" class="under" id="clear-rating">Снять оценку</button>
  </div>
  <div class="stars" role="radiogroup" aria-labelledby="rating-label">
    ${ratingSteps.map(n => `<label>
      <input type="radio" name="rating" value="${n}" aria-label="${n} из 10" ${rating === n ? 'checked' : ''}>
      ${icon('star')}
    </label>`).join('')}
  </div>`
  const stars = el('.stars', field)
  const inputs = stars.querySelectorAll<HTMLInputElement>('input')
  const value = el('#rating-value', field)
  const clear = el('#clear-rating', field)
  function paint(score = rating) {
    value.textContent = score ? score + ' / 10' : 'Без оценки'
    clear.hidden = rating === null
    inputs.forEach(input => input.classList.toggle('filled', Number(input.value) <= (score ?? 0)))
  }
  inputs.forEach(input => {
    input.onpointerenter = event => {
      if (event.pointerType === 'mouse') paint(Number(input.value))
    }
    input.onchange = () => {
      rating = Number(input.value)
      paint()
    }
  })
  stars.onpointerleave = () => paint()
  clear.onclick = () => {
    inputs.forEach(input => { input.checked = false })
    rating = null
    paint()
    field.dispatchEvent(new Event('input', { bubbles: true }))
    inputs[0].focus()
  }
  paint()
  return () => rating
}

function append(existing: string, draft: string) {
  if (!draft || existing === draft) return existing
  return existing ? existing + '\n\n' + draft : draft
}

const dateField = `<input id="activityDate" type="hidden">
  <div class="date-picker" role="group" aria-labelledby="activity-label"></div>
  <div class="date-actions">
    <span id="chosen-day" role="status"></span>
    <button class="under" id="clear-date" type="button">Сбросить</button>
  </div>`

function setupDate(form: HTMLFormElement, type: RadioNodeList, initial?: string | null) {
  const input = el<HTMLInputElement>('#activityDate', form)
  const clear = el('#clear-date', form)
  const step = el<HTMLDetailsElement>('[data-field=activityDate]', form)
  const updateLabel = () => {
    el('#activity-label', form).textContent = activityLabel(type.value as Entry['type'])
  }
  function showDate(value: string) {
    input.value = value
    clear.hidden = !value
    el('#chosen-day', form).textContent = value ? formatDay(value) : 'Дата не выбрана'
  }
  showDate(isDay(initial) ? initial : '')
  clear.onclick = mountDatePicker(el('.date-picker', step), input.value, value => {
    showDate(value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  step.ontoggle = () => {
    if (step.open) step.scrollIntoView({ block: 'nearest' })
  }
  el('#type', form).addEventListener('change', updateLabel)
  updateLabel()
}

const details = [
  ['creator', 'Автор или режиссёр', 'Имя и фамилия'],
  ['year', 'Год выхода', 'Например, 2026'],
  ['activityDate', activityLabel('book'), ''],
  ['genres', 'Жанры', 'Жанры через запятую'],
  ['thoughts', 'Мои мысли', 'Что запомнилось?'],
  ['recommendation', 'Рекомендация', 'Кому посоветуете и почему?'],
  ['description', 'Краткое описание', 'Кратко опишите произведение']
] as const

function optionalFields() {
  return `<section class="optional" aria-labelledby="optional-title">
    <div class="progress-heading">
      <h2 id="optional-title">Детали · по желанию</h2>
      <span class="progress-count" role="status" aria-atomic="true"></span>
    </div>
    ${details.map(([key, name, placeholder], i) => {
      const attrs = `id="${key}" aria-label="${name}" placeholder="${placeholder}"`
      const control = key === 'year' ? `<input ${attrs} type="text" inputmode="numeric" maxlength="5">`
        : key === 'activityDate' ? dateField
        : key === 'creator' || key === 'genres' ? `<input ${attrs} maxlength="${key === 'creator' ? 1000 : 622}">`
        : `<textarea ${attrs} rows="3" maxlength="100000"></textarea>`
      return `<details class="step panel-section" name="card-detail" data-field="${key}">
        <summary>
          <span class="panel-index" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
          <span${key === 'activityDate' ? ' id="activity-label"' : ''}>${name}</span>
          ${icon('plus')}
          <small class="step-preview"></small>
        </summary>
        <div class="step-body">${control}
          <button type="button" class="step-next"></button>
        </div>
      </details>`
    }).join('')}
  </section>`
}

function setupSteps(form: HTMLFormElement) {
  const progress = el('.progress-count', form)
  const steps = Array.from(form.querySelectorAll<HTMLDetailsElement>('.step'))
  steps.forEach((step, index) => {
    const key = step.dataset.field!
    const input = el<HTMLInputElement | HTMLTextAreaElement>('#' + key, step)
    const preview = el('.step-preview', step)
    const mark = el('.panel-index', step)
    const number = mark.textContent!
    const next = el('button.step-next', step)
    const summary = el('summary', step)
    const error = document.createElement('p')
    error.id = key + '-error'
    error.className = 'step-error'
    error.setAttribute('aria-live', 'polite')
    input.setAttribute('aria-describedby', error.id)
    next.before(error)
    next.onclick = () => {
      if (error.textContent) {
        input.value = ''
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.focus()
        return
      }
      const following = steps[index + 1]
      step.open = false
      if (following) {
        following.open = true
        el(following.dataset.field === 'activityDate' ? '#calendar-month' : 'input, textarea', following).focus()
      } else summary.focus()
    }
    const refresh = () => {
      const text = input.value.trim()
      const genres = key === 'genres' ? splitGenres(text) : null
      const message = key === 'year' && text && !/^[1-9][0-9]{3}$/.test(text)
        ? 'Укажите год от 1000 до 9999.'
        : genres && text && (!validGenres(genres) || !genres.length)
          ? 'Укажите от 1 до 12 жанров, до 50 символов в каждом.' : ''
      error.textContent = message
      input.setCustomValidity(message)
      input.setAttribute('aria-invalid', String(!!message))
      const valid = input.validity.valid
      const done = Boolean(text && valid)
      if (step.classList.contains('done') !== done) {
        step.classList.toggle('done', done)
        mark.innerHTML = done ? icon('check') : number
      }
      const state = done ? 'Заполнено' : text ? 'Проверьте значение' : 'Не заполнено'
      const date = key === 'activityDate' && done ? formatDay(text) : ''
      const name = key === 'activityDate' ? el('#activity-label', step).textContent : details[index][1]
      summary.setAttribute('aria-label', name + '. ' + (date || state))
      preview.innerHTML = prose(date || (done ? text.slice(0, 100) : text ? state : ''))
      next.textContent = message ? 'Очистить' : !done ? 'Пропустить' : index < steps.length - 1 ? 'Далее' : 'Готово'
    }
    if (key === 'activityDate') el('#type', form).addEventListener('change', refresh)
    step.addEventListener('input', () => {
      refresh()
      render()
    })
    refresh()
  })
  function render() {
    const done = form.querySelectorAll('.step.done').length
    const count = done + '/' + steps.length
    if (progress.textContent !== count) progress.textContent = count
  }
  form.addEventListener('invalid', event => {
    const step = (event.target as HTMLElement).closest('details')
    if (step) step.open = true
  }, true)
  render()
}

function splitGenres(value: string) {
  return value.split(',').map(g => g.trim()).filter(Boolean)
}

function validGenres(genres: string[]) {
  return genres.length <= 12 && genres.every(g => g.length <= 50)
}

type Draft = {
  title: string, type: string, rating: number | null, cover: string, values: Record<string, string>
}

// A date-specific draft must never change the day of a new calendar entry.
const draftPrefix = 'archive-demo-new:'+location.pathname+':'
const drafts = new Map<string, Draft>()
function readDraft(day = ''): Draft | undefined {
  if (drafts.has(day)) return drafts.get(day)
  try {
    const saved = sessionStorage.getItem(draftPrefix + day)
    if (saved) return { ...JSON.parse(saved), cover: sessionStorage.getItem(draftPrefix + 'cover:' + day) ?? '' }
  } catch { /* Storage can be unavailable in private browsing. */ }
}

function clearDraft(day = '') {
  drafts.delete(day)
  try {
    sessionStorage.removeItem(draftPrefix + day)
    sessionStorage.removeItem(draftPrefix + 'cover:' + day)
  } catch { /* Memory only */ }
}

export function forgetDrafts() {
  drafts.clear()
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(draftPrefix)) sessionStorage.removeItem(key)
  } catch { /* Memory only */ }
}

export function guardBack() {
  const drawer = page.querySelector<HTMLDialogElement>('#drawer[data-dirty]')
  if (!drawer || location.hash === '#new') return false
  // The browser has already gone back. Restore the route while retaining the live form.
  history.pushState({ from: location.hash.slice(1), calendarDay: drawer.dataset.draftDay }, '', '#new')
  el('#back', drawer).click()
  return true
}

function protectDraft(form: HTMLFormElement, day = '', read: () => Draft) {
  const drawer = el<HTMLDialogElement>('#drawer')
  drawer.dataset.draftDay = day
  const imageKey = draftPrefix + 'cover:' + day
  let storedCover = ''
  let memoryOnly = false
  function persist() {
    if (!form.isConnected) return
    const draft = read()
    const dirty = draft.title.trim() || draft.rating || draft.cover || draft.type !== 'book' ||
      Object.entries(draft.values).some(([key, text]) => key === 'activityDate' ? text !== day : text.trim())
    drawer.toggleAttribute('data-dirty', !!dirty)
    if (!dirty) {
      storedCover = ''
      return clearDraft(day)
    }
    drafts.set(day, draft)
    // Keep multi-megabyte data URLs out of the per-keystroke write.
    const { cover, ...text } = draft
    const saved = JSON.stringify(text)
    try {
      if (cover !== storedCover) sessionStorage.removeItem(imageKey)
      sessionStorage.setItem(draftPrefix + day, saved)
      if (cover && cover !== storedCover) sessionStorage.setItem(imageKey, cover)
      storedCover = cover
      memoryOnly = false
    } catch {
      memoryOnly = true
      storedCover = ''
      try {
        sessionStorage.removeItem(imageKey)
        sessionStorage.removeItem(draftPrefix + day)
        sessionStorage.setItem(draftPrefix + day, saved)
      } catch { /* Retain the full draft in this tab's memory. */ }
    }
  }
  form.addEventListener('input', persist)
  form.addEventListener('change', persist)
  form.addEventListener('coverchange', persist)
  persist()
  const backButton = el('#back', drawer)
  const leave = () => {
    drawer.removeAttribute('data-dirty')
    const from = history.state?.from
    back(from === 'calendar' || from === 'diary' ? from : '')
  }
  backButton.onclick = () => {
    if (!drawer.hasAttribute('data-dirty')) return leave()
    const previous = drawer.querySelector<HTMLDialogElement>('#draft-dialog')
    if (previous?.open) return
    previous?.remove()
    const question = document.createElement('dialog')
    question.id = 'draft-dialog'
    question.setAttribute('aria-labelledby', 'draft-heading')
    question.innerHTML = `<h2 id="draft-heading">Закрыть карточку?</h2>
      <p>${prose(memoryOnly ? 'Черновик исчезнет при перезагрузке страницы.' : 'Черновик останется в этой вкладке, пока вы не выйдете из архива.')}</p>
      <button id="resume-draft" class="primary" autofocus>Продолжить</button>
      <button id="keep-draft">Сохранить черновик и закрыть</button>
      <button id="discard-draft">Удалить черновик</button>`
    question.onclose = () => question.remove()
    el('#resume-draft', question).onclick = () => question.close()
    el('#keep-draft', question).onclick = leave
    el('#discard-draft', question).onclick = () => { clearDraft(day); leave() }
    drawer.append(question)
    question.showModal()
  }
}

function showDrawer(markup: string) {
  page.innerHTML = `<dialog id="drawer" class="side-panel" aria-labelledby="drawer-heading">
    <header class="panel-head">
      <h1 id="drawer-heading">Новая карточка</h1>
      <button id="back" class="panel-close" type="button" aria-label="Закрыть">${icon('close')}</button>
    </header>
    ${markup}
  </dialog>`
  const drawer = el<HTMLDialogElement>('#drawer', page)
  const close = el<HTMLButtonElement>('#back', drawer)
  drawer.oncancel = event => {
    event.preventDefault()
    close.click()
  }
  // Native backdrop events target the dialog. Ignore drags starting in the form.
  let startedOutside = false
  drawer.onpointerdown = event => {
    startedOutside = event.target === drawer && event.clientX < drawer.getBoundingClientRect().left
  }
  drawer.onclick = event => {
    if (startedOutside && event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) close.click()
    startedOutside = false
  }
  drawer.showModal()
}

function deletion(entry: Entry, onDelete: OnDelete) {
  const dialog = el<HTMLDialogElement>('#delete-dialog', page)
  const cancel = el<HTMLButtonElement>('#cancel-delete', dialog)
  const confirm = el<HTMLButtonElement>('#confirm-delete', dialog)
  const error = el('[role=alert]', dialog)
  el('#delete', page).onclick = () => dialog.showModal()
  cancel.onclick = () => dialog.close()
  dialog.oncancel = event => { if (cancel.disabled) event.preventDefault() }
  confirm.onclick = async () => {
    confirm.disabled = cancel.disabled = true
    error.textContent = ''
    let result: { undo: string }
    try {
      result = await api('entries/' + entry.id, { updatedAt: entry.updatedAt, allowUndo: true }, 'DELETE')
    } catch (e) {
      cancel.disabled = false
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        error.textContent = e.status === 409
          ? 'Карточка изменилась. Обновите страницу перед удалением.'
          : 'Карточка уже удалена.'
        confirm.textContent = 'Обновить страницу'
        confirm.onclick = () => location.reload()
      } else error.textContent = errorText(e)
      confirm.disabled = false
      return
    }
    dialog.close()
    onDelete(entry.id, result.undo)
  }
}

export function editor(
  entry: Entry | undefined,
  onSave: (item: Entry, added: boolean) => void,
  refresh: (id: string) => Promise<Entry>,
  openDraft: (draft: Entry) => void,
  initialDay?: string,
  onDelete?: OnDelete
) {
  const draft = entry ? undefined : readDraft(initialDay)
  // A merged draft can already contain text even when the saved work has none.
  const original = entry && (cachedDetails(entry) ?? entry)
  const origin = entry ? 'work/' + entry.id : ''
  const markup = `<form id="editor" class="panel-body">
    <div class="panel-scroll fields">
      <div class="title-entry" data-text="">
        <textarea rows="1" id="title" ${entry ? '' : 'autofocus'} aria-label="Название" aria-describedby="title-error" placeholder="Название" maxlength="300" required></textarea>
        <p id="title-error" class="step-error" aria-live="polite"></p>
      </div>
      <fieldset id="type"><legend>Тип</legend><div class="type-options">
        ${Object.entries(types).map(([key, text]) => `<label>
          <input type="radio" name="workType" value="${key}" ${key === (entry?.type ?? draft?.type ?? 'book') ? 'checked' : ''}>
          ${icon(key as keyof typeof types)}
          <span class="type-name">${icon('check')}${text}</span>
        </label>`).join('')}
      </div></fieldset>
      <div id="rating-field"></div>
      <section class="art" aria-label="Обложка">
        <button type="button" id="chosen" aria-label="Выбрать файл обложки"></button>
        <input id="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden>
        <div class="art-label"><b>Обложка</b>
          <button id="remove" type="button" class="under">Убрать</button>
          <p>До 8 МБ</p>
        </div>
        <button id="upload" type="button">
          <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 13V2m-5 5 5-5 5 5M3 12v5h14v-5"/></svg>
          <span id="upload-label">Загрузить</span>
        </button>
        <p id="upload-status" role="status"></p>
      </section>
      <div class="cover-results">
        <p id="cover-status" role="status"></p><div id="choices"></div>
      </div>
      ${optionalFields()}
      ${entry && onDelete ? `<button id="delete" type="button" class="gallery-action" aria-haspopup="dialog">${icon('trash')} Удалить карточку</button>` : ''}
      <p role="alert"></p>
    </div>
    <footer class="panel-foot">
      <button class="primary" type="submit">${icon('check')}<span aria-live="polite">Сохранить</span></button>
      ${entry ? `<button id="send" type="button">${icon('share')}Сохранить и поделиться</button>` : ''}
    </footer>
    <dialog aria-labelledby="duplicate-heading"><h2 id="duplicate-heading">Такая карточка уже есть</h2><div id="match"></div>
      <p class="merge-warning">${prose('Добавим новые мысли и рекомендацию к прежним. Остальные данные перенесём только в пустые поля. Проверьте карточку перед сохранением.')}</p>
      <p class="merge-warning" id="conflicts"></p>
      <button class="primary" id="open" type="button">Открыть и дополнить</button>
      <button id="separate" type="button">Это другое произведение</button>
      <button id="cancel" type="button">Вернуться</button>
    </dialog>
  </form>`
  if (entry && original) {
    el('.gallery-info', page).innerHTML = `<section id="edit-panel" class="side-panel" aria-labelledby="edit-heading">
      <header class="panel-head">
        <h1 id="edit-heading">Правка карточки</h1>
        <button type="button" id="cancel-edit" class="under">Отмена</button>
      </header>
      ${markup}
      ${onDelete ? `<dialog id="delete-dialog" aria-labelledby="delete-title" aria-describedby="delete-warning">
      <h2 id="delete-title">Удалить «${prose(original.title)}»?</h2>
      <p id="delete-warning">${prose('На отмену удаления карточки и записей о ней есть 10 секунд. Ссылки перестанут работать сразу. Восстановить их нельзя.')}</p>
      <p role="alert"></p>
      <button id="confirm-delete" class="primary">Удалить</button>
      <button id="cancel-delete" autofocus>Отмена</button>
    </dialog>` : ''}
    </section>`
    if (onDelete) deletion(original, onDelete)
    el('#cancel-edit').onclick = () => el('#back').click()
  } else showDrawer(markup)
  const form = el<HTMLFormElement>('#editor')
  const title = el<HTMLTextAreaElement>('#title', form)
  const type = form.elements.namedItem('workType') as RadioNodeList
  if (entry) {
    el('[data-field=thoughts] summary span:nth-child(2)', form).textContent = 'Первая запись дневника'
  }
  const dialog = el<HTMLDialogElement>('dialog', form)
  const alert = el('[role=alert]', form)
  const actions = document.querySelectorAll<HTMLButtonElement>('#editor [type=submit], #send, #cancel-edit, #back')
  const fields = el('.fields', form)
  const saveLabel = el('[type=submit] span', form)
  function setSaving(saving: boolean) {
    fields.inert = saving
    fields.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach(input => {
      input.disabled = saving
    })
    actions.forEach(button => { button.disabled = saving })
    saveLabel.textContent = saving ? 'Сохраняю…' : 'Сохранить'
  }
  if (entry) {
    title.value = entry.title
    for (const [key] of details) {
      if (key === 'activityDate') continue
      const input = el<HTMLInputElement | HTMLTextAreaElement>('#' + key, form)
      input.value = key === 'genres' ? entry.genres.join(', ') : String(entry[key] ?? '')
    }
  }
  if (draft) {
    title.value = draft.title
    for (const [key] of details) el<HTMLInputElement>('#' + key, form).value = draft.values[key]
    el('#drawer-heading').textContent = 'Черновик'
  }
  setupDate(form, type, entry ? entry.activityDate : draft ? draft.values.activityDate : initialDay)
  const getRating = ratingField(form, entry?.rating ?? draft?.rating ?? null)
  setupSteps(form)
  el('#chosen', form).onclick = () => el('#file', form).click()
  // Mirror the title to wrap it without measuring the textarea on every keystroke.
  const heading = el('.title-entry', form)
  heading.dataset.text = title.value
  const titleError = el('#title-error', form)
  title.oninvalid = event => {
    event.preventDefault()
    titleError.textContent = 'Введите название произведения.'
    title.setAttribute('aria-invalid', 'true')
    title.focus({ preventScroll: true })
    heading.scrollIntoView({ block: 'nearest' })
  }
  title.addEventListener('input', () => {
    if (title.value.includes("\n")) title.value = title.value.replace(/[\r\n]+/g, ' ')
    heading.dataset.text = title.value
    title.setCustomValidity('')
    if (title.value.trim()) {
      titleError.textContent = ''
      title.removeAttribute('aria-invalid')
    }
  })
  const getCover = covers(form, title, type, entry?.cover || draft?.cover || '')
  if (!entry) {
    protectDraft(form, initialDay, () => ({
      title: title.value, type: type.value, rating: getRating(), cover: getCover() ?? '',
      values: Object.fromEntries(details.map(([key]) => [key, el<HTMLInputElement>('#' + key, form).value]))
    }))
  }
  el('#upload').onclick = () => el('#file').click()
  el('#cancel').onclick = () => dialog.close()

  async function save(share: boolean, separate = false) {
    if (fields.inert || dialog.open) return
    if (!title.value.trim()) title.setCustomValidity('Введите название')
    if (!form.reportValidity()) return
    const cover = getCover()
    if (cover === undefined) {
      el('#upload-status').scrollIntoView()
      return
    }
    const value = (selector: string) => el<HTMLInputElement>(selector, form).value.trim()
    if (original?.thoughts.trim() && !value('#thoughts')) {
      alert.innerHTML = prose('Верните текст первой записи. Чтобы удалить запись, откройте «Мои мысли».')
      alert.scrollIntoView({ block: 'center' })
      return
    }
    const genres = splitGenres(value('#genres'))
    const data = {
      genres, activityDate: value('#activityDate') || null,
      title: title.value.trim(), type: type.value, year: Number(value('#year')) || null, creator: value('#creator'),
      thoughtDate: !original?.thoughts.trim() && value('#thoughts') ? today() : undefined,
      thoughts: value('#thoughts'), recommendation: value('#recommendation'),
      description: value('#description'), rating: getRating(), cover, separate, updatedAt: entry?.updatedAt
    }
    alert.textContent = ''
    const focused = document.activeElement
    const restore = () => {
      setSaving(false)
      const target = focused instanceof HTMLElement && form.contains(focused)
        ? focused : el(share ? '#send' : '[type=submit]', form)
      target.focus({ preventScroll: true })
    }
    setSaving(true)
    try {
      const item = await api<Entry>(entry ? 'entries/' + entry.id : 'entries', data, entry ? 'PUT' : 'POST')
      if (!entry) clearDraft(initialDay)
      onSave(item, !entry)
      if (!form.isConnected) return
      if (entry && !share) back(origin)
      else go((share ? 'share/' : 'work/') + item.id, true)
    } catch (e) {
      if (!form.isConnected) return
      alert.textContent = errorText(e)
      if (e instanceof ApiError && e.status === 409) {
        try {
          if (e.id && !separate) {
            const match = await refresh(e.id)
            if (!form.isConnected) return
            const transferable = cover.startsWith('/api/images/') ? '' : cover
            const draft: Entry = {
              ...match,
              thoughts: append(match.thoughts, data.thoughts),
              recommendation: append(match.recommendation, data.recommendation),
              creator: match.creator || data.creator,
              description: match.description || data.description,
              genres: match.genres.length ? match.genres : data.genres,
              activityDate: match.activityDate ?? data.activityDate,
              year: match.year ?? data.year,
              rating: match.rating ?? data.rating,
              cover: match.cover || transferable
            }
            const conflicts = [
              data.creator && draft.creator !== data.creator && 'автор или режиссёр',
              data.description && draft.description !== data.description && 'краткое описание',
              data.genres.length && draft.genres.join() !== data.genres.join() && 'жанры',
              data.year && draft.year !== data.year && 'год выхода',
              data.activityDate && draft.activityDate !== data.activityDate && activityLabel(match.type).toLowerCase(),
              data.rating && draft.rating !== data.rating && 'оценка',
              cover && draft.cover !== cover && 'обложка'
            ].filter(Boolean)
            el('#conflicts', form).textContent = conflicts.length
              ? 'Эти данные из черновика не перенесутся — ' + conflicts.join(', ') + '.'
              : ''
            alert.textContent = ''
            el('#match', form).innerHTML = `${match.cover ? poster(match.cover) : ''}<b>${prose(match.title)}</b><p>${prose(match.creator)}</p>`
            el('#open', form).onclick = () => {
              if (!entry) clearDraft(initialDay)
              openDraft(draft)
            }
            el('#separate', form).onclick = () => { dialog.close(); void save(share, true) }
            restore()
            dialog.showModal()
            return
          }
          if (!e.id && entry) {
            await refresh(entry.id)
            alert.innerHTML = prose('Карточку изменили в другой вкладке. Скопируйте свои правки и нажмите «Отмена», чтобы открыть новую версию. При выходе черновик исчезнет.')
          }
        } catch (reason) {
          alert.textContent = errorText(reason)
        }
      }
      if (!form.isConnected) return
      restore()
      alert.scrollIntoView({ block: 'center' })
    }
  }
  form.onsubmit = event => { event.preventDefault(); void save(false) }
  if (entry) el('#send').onclick = () => void save(true)
}
