import { prose } from './typography'
import { virtualList } from './virtual-list'
import { el, escape, icon, types } from './ui'
import type { CatalogEntry } from './types'

export function overview(heading: HTMLElement, panel: HTMLElement, entries: CatalogEntry[], switchMode: (list: boolean) => void, select: (i: number) => void) {
  const mode = document.createElement('div')
  mode.className = 'gallery-mode'
  mode.setAttribute('role', 'group')
  mode.setAttribute('aria-label', 'Вид коллекции')
  mode.innerHTML = `<button data-mode="gallery">
      <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" aria-hidden="true">
        <path d="M5 2h6v12H5zM3 4H1v8h2m10-8h2v8h-2"/>
      </svg>Галерея</button>
    <button data-mode="list">
      <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" aria-hidden="true">
        <path d="M1 3h2m2 0h10M1 8h2m2 0h10M1 13h2m2 0h10"/>
      </svg>Список</button>`
  const exit = document.createElement('button')
  exit.className = 'gallery-exit'
  exit.setAttribute('aria-label', 'Закрыть галерею и вернуться в архив')
  exit.innerHTML = icon('close')
  exit.onclick = () => el('#back').click()
  heading.append(mode, exit)
  el('summary b', heading).classList.add('gallery-count')
  const buttons = [...mode.querySelectorAll('button')]
  buttons.forEach(button => { button.onclick = () => switchMode(button.dataset.mode === 'list') })

  const list = document.createElement('nav')
  list.className = 'gallery-list'
  list.setAttribute('aria-label', 'Работы в коллекции')
  panel.prepend(list)
  let active: HTMLButtonElement | undefined
  const rows = virtualList<HTMLButtonElement>(list, 76)
  function mount() {
    rows.reset(entries.length, i => {
      const entry = entries[i]
      const button = document.createElement('button')
      button.dataset.entryId = entry.id
      button.tabIndex = -1
      button.setAttribute('aria-current', 'false')
      button.innerHTML = `<span>${String(i + 1).padStart(2, '0')}</span>
        <b>${prose(entry.title)}</b>
        <small>${escape([types[entry.type], entry.year].filter(Boolean).join(' · '))}</small>`
      button.onclick = () => select(i)
      return button
    })
  }
  function show(enabled: boolean, expanded: boolean) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(enabled === (button.dataset.mode === 'list')))
    list.hidden = !enabled || expanded
    if (enabled && !list.childElementCount) mount()
  }
  function sync(index: number, moveFocus = true) {
    if (list.hidden) return
    const focused = moveFocus && list.contains(document.activeElement)
    if (active) {
      active.tabIndex = -1
      active.setAttribute('aria-current', 'false')
    }
    active = rows.reveal(index)
    active.tabIndex = 0
    active.setAttribute('aria-current', 'true')
    if (focused && document.activeElement !== active) active.focus({ preventScroll: true })
  }
  return { list, show, sync }
}
