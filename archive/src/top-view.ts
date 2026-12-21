import './top-view.css'
import { coverUrl } from './covers'
import { editTop } from './top-editor'
import { shareTop } from './top-share'
import type { Top } from './top-types'
import type { CatalogEntry } from './types'
import { prose } from './typography'
import { api, back, bar, el, errorText, escape, icon, page, poster, types } from './ui'

const rank = (index: number) => String(index + 1).padStart(2, '0')

export function showTop(entries: CatalogEntry[], id: string, choose: () => void) {
  const from = history.state?.from
  const origin = typeof from === 'string' && from.startsWith('collection/') ? from : ''
  bar(origin, origin ? 'К коллекции' : 'В архив',
    `<button id="top-choose" aria-label="Подборки" aria-haspopup="dialog">${icon('collections')}<span>Подборки</span></button>`)
  el('#top-choose').onclick = choose
  const host = document.createElement('section')
  host.id = 'top-view'
  host.innerHTML = '<p class="middle" role="status">Загрузка…</p>'
  page.append(host)
  const catalog = new Map(entries.map(e => [e.id, e]))
  const controller = new AbortController()
  const { signal } = controller
  let navigate: ((event: KeyboardEvent) => void) | undefined
  document.addEventListener('keydown', event => {
    if (!event.defaultPrevented && !event.altKey && !event.metaKey && !event.ctrlKey &&
        !document.querySelector('dialog[open]')) navigate?.(event)
  }, { signal })

  function render(top: Top, selected?: string) {
    if (signal.aborted) return
    const items = top.items.map(item => catalog.get(item.entryId))
    const count = items.length
    let current = Math.max(0, items.findIndex(entry => entry?.id === selected))
    host.innerHTML = `<div class="top-layout">
      <header class="top-heading">
        <p>Топ · ${count} / ${top.limit}</p>
        <h1>${prose(top.name)}</h1>
        <p class="top-note">${prose(top.intro)}</p>
      </header>
      <div class="top-stage">
        <div class="top-work" aria-live="polite" aria-atomic="true"></div>
        <div class="top-controls" ${count < 2 ? 'hidden' : ''}>
          <button aria-label="Предыдущая позиция">${icon('back')}</button>
          <span></span>
          <button aria-label="Следующая позиция">${icon('back')}</button>
        </div>
      </div>
      <div class="top-actions">
        <button id="top-share" class="primary" aria-haspopup="dialog">${icon('share')}Поделиться</button>
        <button id="top-edit" aria-label="Редактировать топ" title="Редактировать топ" aria-haspopup="dialog">${icon('edit')}</button>
        <button id="top-delete" aria-label="Удалить топ" title="Удалить топ">${icon('trash')}</button>
        <p role="alert"></p>
      </div>
      <ol class="top-positions" aria-label="Позиции топа">${items.map((entry, i) =>
        `<li><button><span>${rank(i)}</span><span>${prose(entry?.title || 'Нет в архиве')}
          <span class="top-note">${prose(top.items[i].comment)}</span></span></button></li>`).join('')}</ol>
    </div>`
    el('#top-share', host).onclick = () => shareTop(top, entries)
    el('#top-edit', host).onclick = () => editTop(entries, updated => {
      render(updated, items[current]?.id)
      el('#top-edit', host).focus()
    }, top)
    const actions = el('.top-actions', host)
    el('#top-delete', actions).onclick = async () => {
      if (!confirm(`Удалить топ «${top.name}» и отключить все ссылки на него? Произведения останутся в архиве.`)) return
      actions.inert = true
      try {
        await api('tops/' + encodeURIComponent(id), { updatedAt: top.updatedAt }, 'DELETE')
        if (!signal.aborted) back(origin)
      } catch (error) {
        actions.inert = false
        el('[role=alert]', actions).textContent = errorText(error)
        el('#top-delete', actions).focus()
      }
    }
    const stage = el('.top-stage', host)
    const work = el('.top-work', stage)
    navigate = undefined
    if (!count) {
      work.textContent = 'Топ пока пуст. Добавьте произведения в редакторе.'
      return
    }
    // Overlap captions in one grid cell so the tallest one sets the space for the whole top.
    work.innerHTML = `<div class="top-art"></div>
      <div class="top-captions">${items.map(entry => {
        const credit = entry ? [types[entry.type], entry.creator, entry.year].filter(Boolean).join(' · ') : ''
        return `<div aria-hidden="true">
          <h2>${prose(entry?.title || 'Нет в архиве')}</h2><p>${prose(credit)}</p>
          ${entry?.rating ? `<span class="top-rating" role="img" aria-label="Оценка ${entry.rating} из 10">${icon('star')}${entry.rating}</span>` : ''}
        </div>`
      }).join('')}</div>`
    const art = el('.top-art', work)
    const captions = el('.top-captions', work).children
    const rows = [...host.querySelectorAll<HTMLButtonElement>('.top-positions button')]
    const [prev, next] = stage.querySelectorAll<HTMLButtonElement>('button')
    const compact = matchMedia('(max-width: 760px), (max-height: 490px)')
    function select(index: number, animate = false) {
      if (index < 0 || index >= count) return
      const changed = index !== current
      rows[current].removeAttribute('aria-current')
      captions[current].setAttribute('aria-hidden', 'true')
      current = index
      rows[index].setAttribute('aria-current', 'true')
      const entry = items[index]
      captions[index].removeAttribute('aria-hidden')
      art.innerHTML = `<span class="top-rank">${rank(index)}</span>${poster(coverUrl(entry?.cover || '', 720))}`
      el('.top-controls span', stage).textContent = rank(index) + ' / ' + rank(count - 1)
      prev.ariaDisabled = String(!index)
      next.ariaDisabled = String(index === count - 1)
      work.getAnimations().forEach(animation => animation.cancel())
      if (animate && changed && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        work.animate([{ opacity: .5 }, { opacity: 1 }],
          { duration: 170, easing: 'cubic-bezier(.23,1,.32,1)' })
      }
      if (changed && !compact.matches) rows[index].scrollIntoView({ block: 'nearest' })
    }
    rows.forEach((row, i) => row.onclick = event => {
      select(i, !!event.detail)
      if (compact.matches) stage.scrollIntoView({ block: 'start' })
    })
    prev.onclick = event => select(current - 1, !!event.detail)
    next.onclick = event => select(current + 1, !!event.detail)
    navigate = event => {
      const delta = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 :
        ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 0
      if (!delta) return
      event.preventDefault()
      select(current + delta)
      if (rows.some(row => row === document.activeElement)) rows[current].focus()
    }
    let last = -Infinity, distance = 0
    stage.addEventListener('wheel', event => {
      if (event.ctrlKey || count < 2 || stage.scrollHeight > stage.clientHeight) return
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      if (!delta || (compact.matches && Math.abs(event.deltaY) >= Math.abs(event.deltaX))) return
      event.preventDefault()
      if (event.timeStamp - last > 150) distance = 0
      last = event.timeStamp
      if (!Number.isFinite(distance)) return
      distance += delta * (event.deltaMode ? 32 : 1)
      if (Math.abs(distance) < 30) return
      select(current + Math.sign(distance), true)
      distance = NaN // Ignore momentum until the gesture ends.
    }, { passive: false })
    let start: Touch | undefined
    stage.ontouchstart = event => { start = event.touches.length === 1 ? event.touches[0] : undefined }
    stage.ontouchend = event => {
      if (!start) return
      const dx = start.clientX - event.changedTouches[0].clientX
      const dy = start.clientY - event.changedTouches[0].clientY
      start = undefined
      if (Math.abs(dx) > Math.max(36, Math.abs(dy))) select(current + Math.sign(dx), true)
    }
    select(current)
  }

  api<Top[]>('tops', undefined, 'GET', signal).then(tops => {
    const top = tops.find(t => t.id === id)
    if (top) render(top)
    else host.innerHTML = '<p class="middle" role="alert">Топ не найден</p>'
  }).catch(error => {
    if (!signal.aborted) host.innerHTML = `<p class="middle" role="alert">${escape(errorText(error))}</p>`
  })
  return () => { controller.abort(); host.remove() }
}

export function mountTopMembership(container: HTMLElement, entry: CatalogEntry,
  write: (action: () => Promise<void>) => void, entries: CatalogEntry[]) {
  container.innerHTML = '<h2>Топы</h2><p role="status">Загрузка…</p>'
  const status = el('p', container)
  const titles = new Map(entries.map(e => [e.id, e.title]))
  api<Top[]>('tops').then(tops => {
    status.textContent = tops.length ? '' : 'Создайте топ в разделе «Подборки».'
    for (let top of tops) {
      const row = document.createElement('div')
      row.innerHTML = `<label><span>${escape(top.name)} <small></small></span>
        <input type="checkbox" class="panel-switch"></label>`
      container.append(row)
      const box = el<HTMLInputElement>('input', row)
      function sync() {
        box.checked = top.items.some(item => item.entryId === entry.id)
        el('small', row).textContent = top.items.length + ' / ' + top.limit
      }
      function save(items: Top['items']) {
        write(async () => {
          try {
            const { name, intro, limit, updatedAt } = top
            top = await api<Top>('tops/' + encodeURIComponent(top.id), { name, intro, limit, updatedAt, items }, 'PUT')
          } finally {
            sync()
          }
        })
      }
      sync()
      box.onchange = () => {
        row.querySelector('fieldset')?.remove()
        const items = [...top.items]
        const added = { entryId: entry.id, comment: '' }
        if (!box.checked) {
          const removed = items.find(item => item.entryId === entry.id)
          if (removed?.comment && !confirm('Убрать произведение из топа вместе с комментарием?')) return sync()
          return save(items.filter(item => item.entryId !== entry.id))
        }
        if (items.length < top.limit) return save([...items, added])
        sync()
        const group = document.createElement('fieldset')
        group.innerHTML = `<legend>Топ заполнен. Что заменить?</legend>
          ${items.map(({ entryId }, i) => `<label><input type="radio" name="replace-${escape(top.id)}" value="${i}">
            <span>${rank(i)} · ${escape(titles.get(entryId) || 'Нет в архиве')}</span></label>`).join('')}
          <p>Комментарий к выбранной позиции будет удалён.</p>
          <button type="button" class="top-replace primary" disabled>Заменить</button>
          <button type="button">Отмена</button>`
        row.append(group)
        const replace = el<HTMLButtonElement>('.top-replace', group)
        group.onchange = () => { replace.disabled = false }
        function close() { group.remove(); box.focus() }
        el('button:last-child', group).onclick = close
        replace.onclick = () => {
          const selected = group.querySelector<HTMLInputElement>('input:checked')
          if (!selected) return
          const index = Number(selected.value)
          if (items[index].comment && !confirm('Заменить произведение и удалить его комментарий?')) return sync()
          items[index] = added
          close()
          save(items)
        }
        el('input', group).focus()
      }
    }
  }).catch(error => { status.textContent = errorText(error) })
}
