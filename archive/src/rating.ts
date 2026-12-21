import { cachedDetails, loadDetails, rememberDetails } from './details'
import type { CatalogEntry, Entry } from './types'
import { api, ApiError, el, errorText, icon, ratingSteps } from './ui'

const writes = new Map<string, Promise<void>>()
export const pendingRating = (id: string) => writes.get(id)
export const pendingRatings = () => writes.size ? Promise.all(writes.values()) : undefined

export function ratingChanged(entry: CatalogEntry) {
  const notice = document.querySelector<HTMLElement>('.rating-error')
  if (notice?.dataset.entryId === entry.id) notice.remove()
  document.dispatchEvent(new CustomEvent('archive-rating-changed', { detail: entry }))
}

function failure(entry: CatalogEntry, reason: unknown) {
  document.querySelector('.rating-error')?.remove()
  const notice = document.createElement('div')
  notice.className = 'undo-notice rating-error'
  notice.dataset.entryId = entry.id
  notice.setAttribute('role', 'alert')
  const message = reason instanceof ApiError && reason.status === 409
    ? 'Карточка изменилась. Обновите страницу.'
    : errorText(reason)
  notice.textContent = 'Не удалось сохранить оценку «' + entry.title + '». ' + message
  const close = document.createElement('button')
  close.textContent = 'Закрыть'
  close.onclick = () => notice.remove()
  notice.append(close)
  document.body.append(notice)
  setTimeout(() => notice.remove(), 10000)
}

export function renderRating(root: HTMLElement, entry: CatalogEntry, expanded: boolean) {
  const label = () => entry.rating == null ? 'Без оценки' : 'Оценка ' + entry.rating + ' из 10'
  const value = () => icon('star') + (entry.rating ?? (expanded ? 'Оценить' : 'Без оценки'))
  root.classList.toggle('rated', entry.rating != null)
  if (!expanded) {
    root.innerHTML = value()
    root.setAttribute('role', 'img')
    root.setAttribute('aria-label', label())
    return
  }
  root.removeAttribute('role')
  root.removeAttribute('aria-label')
  root.innerHTML = `<button aria-expanded="false"></button>
    <div popover class="rating-picker" role="group"></div>`
  const trigger = el<HTMLButtonElement>('button', root)
  const picker = el('.rating-picker', root)
  trigger.popoverTargetElement = picker
  function sync() {
    root.classList.toggle('rated', entry.rating != null)
    trigger.innerHTML = value()
    trigger.setAttribute('aria-label', entry.rating == null ? 'Оценить от 1 до 10' : label() + '. Изменить оценку')
  }
  function showChoices() {
    picker.setAttribute('aria-label', 'Оценка от 1 до 10')
    picker.innerHTML = `
      ${ratingSteps.map(n => `<button data-rating="${n}" aria-label="${n} из 10">${n}</button>`).join('')}
      <button data-rating="">Снять оценку</button>
    `
    for (const button of picker.querySelectorAll('button')) {
      if (button.dataset.rating) button.setAttribute('aria-pressed', String(Number(button.dataset.rating) === entry.rating))
      else button.disabled = entry.rating == null
    }
  }
  sync()
  if (!cachedDetails(entry)) {
    trigger.disabled = true
    loadDetails(entry).then(() => { trigger.disabled = false }).catch(() => { /* Gallery shows the load error. */ })
  }

  function position() {
    const rect = trigger.getBoundingClientRect()
    picker.style.right = Math.max(8, Math.min(innerWidth - picker.offsetWidth - 8, innerWidth - rect.right)) + 'px'
    picker.style.top = Math.max(8, Math.min(innerHeight - picker.offsetHeight - 8, rect.bottom + 2)) + 'px'
  }
  picker.onbeforetoggle = event => {
    if (event.newState === 'open') {
      if (entry.rating == null) showChoices()
      else {
        const question = `Вы уже поставили ${entry.rating} из 10. Изменить оценку?`
        picker.setAttribute('aria-label', question)
        picker.innerHTML = `<div class="rating-confirm">
          <p></p><button data-cancel>Отмена</button><button data-confirm>Изменить</button>
        </div>`
        el('p', picker).textContent = question
      }
    }
    trigger.setAttribute('aria-expanded', String(event.newState === 'open'))
  }
  trigger.onclick = event => {
    picker.classList.toggle('animate', event.detail > 0)
    event.preventDefault()
    if (pendingRating(entry.id)) return
    picker.togglePopover()
    if (!picker.matches(':popover-open')) return
    position()
    if (!event.detail) (picker.querySelector<HTMLElement>('[aria-pressed=true]') ?? el('button', picker)).focus({ preventScroll: true })
  }
  function blur(event: FocusEvent) {
    if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) picker.hidePopover()
  }
  trigger.addEventListener('focusout', blur)
  picker.addEventListener('focusout', blur)
  picker.onclick = event => {
    const button = (event.target as Element).closest('button')
    if (!button || pendingRating(entry.id) || !picker.matches(':popover-open')) return
    if (button.hasAttribute('data-confirm')) {
      showChoices()
      position()
      if (!event.detail) picker.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
      return
    }
    const rating = Number(button.dataset.rating) || null
    picker.hidePopover()
    trigger.focus({ preventScroll: true })
    if (!button.hasAttribute('data-rating') || entry.rating === rating) return
    trigger.setAttribute('aria-busy', 'true')
    const updatedAt = entry.updatedAt
    const request = api<Entry>('entries/' + encodeURIComponent(entry.id) + '/rating', { rating, updatedAt }, 'PUT')
      .then(saved => {
        if (entry.updatedAt !== updatedAt) return
        Object.assign(entry, rememberDetails(saved))
        if (root.contains(trigger)) sync()
        ratingChanged(entry)
      })
      .catch(reason => failure(entry, reason))
      .finally(() => {
        writes.delete(entry.id)
        trigger.removeAttribute('aria-busy')
      })
    writes.set(entry.id, request)
    root.dispatchEvent(new Event('rating-saving', { bubbles: true }))
  }
}
