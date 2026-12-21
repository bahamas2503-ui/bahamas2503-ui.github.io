import './top-editor.css'
import { api, el, errorText, escape, icon } from './ui'
import { prose } from './typography'
import { loadDetails } from './details'
import { coverUrl } from './covers'
import type { CatalogEntry } from './types'
import type { Top } from './top-types'

type Item = Top['items'][number]
const fold = (s: string) => s.trim().toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ')

function preview(entry: CatalogEntry) {
  const subtitle = [entry.creator, entry.year, entry.rating && entry.rating + '/10'].filter(Boolean).join(' · ')
  return `<span class="rank-cover">${entry.cover ? `<img loading="lazy" src="${escape(coverUrl(entry.cover, 120))}" alt="">` : icon(entry.type)}</span>
    <span class="rank-title">${prose(entry.title)}<small>${prose(subtitle)}</small></span>`
}

// Keep pointer capture on the same handle. Only commit the order on release.
function drag(start: PointerEvent, scroll: HTMLElement, from: number, commit: (to: number) => void) {
  if (!start.isPrimary || start.button !== 0) return
  const handle = start.currentTarget as HTMLElement
  const list = handle.closest('ol')!
  const rows = [...list.children] as HTMLElement[]
  const row = rows[from]
  const boxes = rows.map(r => r.getBoundingClientRect())
  const height = boxes[from].height
  const initial = scroll.scrollTop
  const bounds = scroll.getBoundingClientRect()
  let y = start.clientY, to = from, frame = 0
  handle.setPointerCapture(start.pointerId)
  row.classList.add('lifted')
  list.classList.add('sorting')

  function shift() {
    const delta = y - start.clientY + scroll.scrollTop - initial
    row.style.transform = `translateY(${delta}px)`
    const top = boxes[from].top + delta
    let next = from
    while (next > 0 && top < boxes[next - 1].top + boxes[next - 1].height / 2) next--
    while (next < rows.length - 1 && top + height > boxes[next + 1].top + boxes[next + 1].height / 2) next++
    if (next === to) return
    to = next
    rows.forEach((other, i) => {
      if (i === from) return
      const offset = i >= to && i < from ? height : i > from && i <= to ? -height : 0
      other.style.transform = `translateY(${offset}px)`
    })
  }
  function update() {
    if (!row.isConnected) return
    const speed = Math.min(12, Math.max(-12, Math.min(0, y - bounds.top - 36) / 3 + Math.max(0, y - bounds.bottom + 36) / 3))
    if (speed) scroll.scrollTop += speed
    shift()
    frame = requestAnimationFrame(update)
  }
  handle.onpointermove = event => {
    if (event.pointerId === start.pointerId) y = event.clientY
  }
  handle.onpointerup = handle.onlostpointercapture = handle.onpointercancel = event => {
    if (event.pointerId !== start.pointerId) return
    cancelAnimationFrame(frame)
    const drop = event.type === 'pointerup'
    if (drop) { y = event.clientY; shift() }
    handle.onpointermove = handle.onpointerup = handle.onlostpointercapture = handle.onpointercancel = null
    row.classList.remove('lifted')
    list.classList.remove('sorting')
    rows.forEach(other => other.style.transform = '')
    if (drop && to !== from) commit(to)
  }
  frame = requestAnimationFrame(update)
}

export function editTop(entries: CatalogEntry[], saved: (top: Top) => void, top?: Top, source?: {name:string, results:CatalogEntry[]}) {
  const items = top?.items.map(item => ({ ...item })) ?? []
  const catalog = new Map(entries.map(entry => [entry.id, entry]))
  const panel = document.createElement('dialog')
  panel.className = 'side-panel top-editor'
  panel.setAttribute('aria-labelledby', 'top-heading')
  panel.innerHTML = `<header class="panel-head"><h1 id="top-heading" tabindex="-1" autofocus>${top ? 'Изменить топ' : 'Новый топ'}</h1>
    <button class="panel-close" aria-label="Закрыть">${icon('close')}</button></header>
    <div class="panel-scroll">
      <input id="top-name" maxlength="120" aria-label="Название топа" placeholder="Название топа" required>
      <textarea id="top-intro" maxlength="5000" rows="2" aria-label="Вступление" placeholder="Вступление (необязательно)"></textarea>
      <div class="rank-limit"><b>Мест</b>
        ${['5','10','Своё'].map(n => `<button>${n}</button>`).join('')}
        <input type="number" inputmode="numeric" min="1" max="30" required aria-label="Число мест от 1 до 30">
      </div>
      <details class="panel-section" ${top && items.length ? '' : 'open'}>
        <summary><span class="panel-index">${icon('search')}</span>Выбрать произведения${icon('plus')}</summary>
        ${source ? `<label class="rank-source">Только из «${escape(source.name)}»<input class="panel-switch" type="checkbox" checked></label>` : ''}
        <input type="search" aria-label="Поиск по названию или автору" placeholder="Название или автор">
        <div class="rank-results"></div>
        <button class="rank-fill">${icon('star')}Заполнить по оценке</button>
      </details>
      <div class="rank-summary"><b>Порядок</b><span aria-live="polite"></span></div>
      <ol></ol>
    </div>
    <footer class="panel-foot"><p role="alert"></p><button class="primary">${icon('check')}Сохранить топ<span></span></button></footer>`
  const name = el<HTMLInputElement>('#top-name', panel)
  const intro = el<HTMLTextAreaElement>('#top-intro', panel)
  const limit = el<HTMLInputElement>('[type=number]', panel)
  const presets = panel.querySelectorAll<HTMLButtonElement>('.rank-limit button')
  const query = el<HTMLInputElement>('[type=search]', panel)
  const scope = panel.querySelector<HTMLInputElement>('.rank-source input')
  const results = el('.rank-results', panel)
  const fill = el<HTMLButtonElement>('.rank-fill', panel)
  const list = el('ol', panel)
  const scroll = el('.panel-scroll', panel)
  const alert = el('[role=alert]', panel)
  const save = el<HTMLButtonElement>('.primary', panel)
  name.value = top?.name ?? source?.name ?? ''
  intro.value = top?.intro ?? ''
  limit.value = String(top?.limit ?? 10)
  const draft = () => ({ name: name.value, intro: intro.value, limit: limit.valueAsNumber, items })
  const original = JSON.stringify(draft())
  let matches: CatalogEntry[] = []
  let saving = false
  let pending = 0

  function sync() {
    const count = items.length, max = limit.valueAsNumber
    const full = !limit.validity.valid || count >= max
    const status = `${count} / ${limit.value || '—'}`
    el('.rank-summary span', panel).textContent = status
    el('span', save).textContent = status
    const selected = new Set(items.map(item => item.entryId))
    results.querySelectorAll<HTMLInputElement>('input').forEach(input => {
      input.checked = selected.has(input.value)
      input.disabled = full && !input.checked
    })
    fill.disabled = full || !matches.some(e => e.rating && !selected.has(e.id))
    save.disabled = pending > 0
    alert.textContent = !limit.validity.valid ? 'Укажите от 1 до 30 мест.'
      : count > max ? 'Уберите лишние произведения или увеличьте число мест.' : ''
  }

  function remove(item: Item) {
    if (item.comment && !confirm('Убрать произведение вместе с комментарием?')) return sync()
    items.splice(items.indexOf(item), 1)
    render()
  }

  function search() {
    const term = fold(query.value)
    matches = (source && scope?.checked ? source.results : entries)
      .filter(e => !term || fold(e.title + ' ' + e.creator).includes(term))
    results.innerHTML = matches.length ? '' : '<p>Нет произведений</p>'
    results.scrollTop = 0
    let offset = 0
    function more() {
      results.querySelector('button')?.remove()
      const batch = matches.slice(offset, offset + 40)
      results.insertAdjacentHTML('beforeend', batch.map(e =>
        `<label>${preview(e)}<input class="panel-switch" type="checkbox" value="${escape(e.id)}"></label>`).join(''))
      offset += batch.length
      if (offset < matches.length) {
        results.insertAdjacentHTML('beforeend', '<button>Показать ещё</button>')
        el('button', results).onclick = more
      }
      sync()
    }
    more()
  }
  query.oninput = search
  if (scope) scope.onchange = search
  results.onchange = event => {
    const id = (event.target as HTMLInputElement).value
    const item = items.find(item => item.entryId === id)
    if (item) return remove(item)
    items.push({ entryId: id, comment: '' })
    render()
  }
  fill.onclick = () => {
    const ranked = matches.filter(e => e.rating && !items.some(item => item.entryId === e.id))
      .sort((a, b) => b.rating! - a.rating!)
    for (const entry of ranked.slice(0, limit.valueAsNumber - items.length)) {
      items.push({ entryId: entry.id, comment: '' })
    }
    el<HTMLDetailsElement>('details', panel).open = false
    render()
    el('summary', panel).focus()
  }

  async function copy(entry: CatalogEntry, item: Item, button: HTMLButtonElement) {
    button.disabled = true
    pending++
    sync()
    let message = ''
    try {
      const { recommendation } = await loadDetails(entry)
      if (!panel.open || !items.includes(item)) return
      if (!recommendation.trim()) message = 'В карточке нет рекомендации.'
      else if (!item.comment || confirm('Заменить комментарий рекомендацией?')) {
        item.comment = recommendation
        const row = list.children[items.indexOf(item)]
        el<HTMLTextAreaElement>('textarea', row).value = recommendation
        el<HTMLDetailsElement>('details', row).open = true
      }
    } catch (error) {
      message = errorText(error)
    } finally {
      button.disabled = false
      pending--
      sync()
      if (message) alert.textContent = message
    }
  }

  function render() {
    sync()
    const open = new Set([...list.querySelectorAll('details[open]')].map(node => node.parentElement!.dataset.id))
    list.innerHTML = items.map(({ entryId }, i) => {
      const entry = catalog.get(entryId)
      const title = escape(entry?.title ?? 'Произведение удалено')
      return `<li data-id="${escape(entryId)}">
        <div class="rank-line">
          <span class="rank-grip" title="Перетащить">${i + 1}</span>
          ${entry ? preview(entry) : `<span>${title}</span>`}
          <button aria-label="Вверх — ${title}" ${i ? '' : 'disabled'}>${icon('next')}</button>
          <button aria-label="Вниз — ${title}" ${i + 1 === items.length ? 'disabled' : ''}>${icon('next')}</button>
          <button aria-label="Убрать — ${title}">${icon('close')}</button>
        </div>
        <details ${open.has(entryId) ? 'open' : ''}>
          <summary>Почему здесь${icon('plus')}</summary>
          <textarea placeholder=" " maxlength="100000" aria-label="Почему здесь — ${title}" rows="3"></textarea>
          <button ${entry ? '' : 'disabled'}>${icon('copy')}Вставить рекомендацию</button>
        </details></li>`
    }).join('')
    items.forEach((item, i) => {
      const row = list.children[i]
      const [up, down, del, insert] = row.querySelectorAll('button')
      const comment = el<HTMLTextAreaElement>('textarea', row)
      comment.value = item.comment
      comment.oninput = () => item.comment = comment.value
      insert.onclick = () => copy(catalog.get(item.entryId)!, item, insert)
      del.onclick = () => remove(item)
      function move(to: number, restore = true) {
        items.splice(i, 1)
        items.splice(to, 0, item)
        render()
        if (restore) {
          const controls = list.children[to].querySelectorAll('button')
          const index = to > i ? 1 : 0
          controls[controls[index].disabled ? 1 - index : index].focus()
        }
      }
      up.onclick = () => move(i - 1)
      down.onclick = () => move(i + 1)
      el('.rank-grip', row).onpointerdown = event => drag(event, scroll, i, to => move(to, false))
    })
  }

  function setLimit(custom: boolean) {
    limit.hidden = !custom
    presets.forEach(button => button.setAttribute('aria-pressed', String(custom ? button === presets[2] : button.textContent === limit.value)))
    sync()
  }
  presets.forEach((button, i) => button.onclick = () => {
    if (i < 2) limit.value = button.textContent!
    setLimit(i === 2)
    if (i === 2) { limit.focus(); limit.select() }
  })
  limit.oninput = sync

  const dirty = () => original !== JSON.stringify(draft())
  function unload(event: BeforeUnloadEvent) {
    if (dirty()) { event.preventDefault(); event.returnValue = true }
  }
  function close() {
    if (!saving && (!dirty() || confirm('Закрыть топ без сохранения изменений?'))) panel.close()
  }
  panel.oncancel = event => { event.preventDefault(); close() }
  panel.onclick = event => {
    if (event.target === panel && event.clientX < panel.getBoundingClientRect().left) close()
  }
  const url = location.href
  const state = history.state
  function navigate(event: PopStateEvent) {
    if (!panel.open) return
    close()
    if (panel.open) {
      event.stopImmediatePropagation()
      history.pushState(state, '', url)
    }
  }
  panel.onclose = () => {
    window.removeEventListener('popstate', navigate, true)
    window.removeEventListener('beforeunload', unload)
    panel.remove()
  }
  el('.panel-close', panel).onclick = close
  save.onclick = async () => {
    if (saving || pending) return
    if (!name.value.trim()) { alert.textContent = 'Укажите название топа.'; name.focus(); return }
    if (!limit.validity.valid || items.length > limit.valueAsNumber) {
      sync()
      el('.rank-limit', panel).scrollIntoView({ block: 'nearest' })
      return
    }
    saving = panel.inert = true
    let result: Top
    try {
      result = top
        ? await api<Top>('tops/' + encodeURIComponent(top.id), { ...draft(), updatedAt: top.updatedAt }, 'PUT')
        : await api<Top>('tops', draft())
    } catch (error) {
      alert.textContent = errorText(error)
      return
    } finally {
      saving = panel.inert = false
    }
    panel.close()
    saved(result)
  }
  setLimit(!['5', '10'].includes(limit.value))
  search()
  render()
  document.body.append(panel)
  panel.showModal()
  window.addEventListener('popstate', navigate, true)
  window.addEventListener('beforeunload', unload)
}
