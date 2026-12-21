import { prose } from './typography'
import { coverLoaded, coverUrl } from './covers'
import './gallery.css'
import { renderRating, pendingRating, ratingChanged } from './rating'
import { rowMotion } from './row-motion'
import { overview } from './overview'
import { activityLabel, formatDay } from './dates'
import { transfer } from './gallery-transfer'
import { workTiming } from './panel-motion'
import type { CatalogEntry as Entry } from './types'
import { openNotes } from './notes'
import { cachedDetails, loadDetails, rememberDetails } from './details'
import { el, errorText, escape, icon, poster, types } from './ui'

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n))
const number = (i: number) => String(i + 1).padStart(2, '0')
const sections = [
  ['thoughts', 'Мои мысли', 1], ['recommendation', 'Рекомендация', 2], ['description', 'Описание', 0]
] as const

const missing = { description: 'Нет описания', thoughts: 'Записей пока нет', recommendation: 'Нет рекомендации' }

function panel(entry: Entry) {
  const details = cachedDetails(entry)
  const credit = [types[entry.type], entry.year].filter(Boolean).join(' · ')
  return `<div class="gallery-credit">${icon(entry.type)}${escape(credit)}
      <div class="gallery-rating"></div>
    </div>
    <h2 aria-live="polite">${prose(entry.title)}</h2>
    <p class="gallery-creator">${prose(entry.creator)}</p>
    <p class="gallery-genres">${prose(entry.genres.join(' · '))}</p>
    ${entry.activityDate ? `<p class="gallery-date">${activityLabel(entry.type)}
      <time datetime="${escape(entry.activityDate)}">${escape(formatDay(entry.activityDate))}</time></p>` : ''}
    ${sections.map(([key, title, id], i) => `<details class="gallery-row" style="--i:${i}" id="gallery-row-${id}">
      <summary><span>${number(i)}</span>${key === 'thoughts' ? `<b class="thought-label">${title} <i></i></b>${icon('next')}` : title + icon('plus')}
        ${key === 'description' && details?.description ? `<small aria-hidden="true">${prose(details.description)}</small>` : ''}
      </summary>
      <p>${prose(details ? details[key] || missing[key] : 'Загрузка…')}</p>
    </details>`).join('')}`
}

export function gallery(host: HTMLElement, entries: Entry[], heading: string, open: (entry: Entry) => void, fromArchive: boolean, startId?: string) {
  const standalone = !heading
  const count = entries.length
  const wrap = (i: number) => ((i % count) + count) % count
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const phone = matchMedia('(max-width: 749px)')
  const canAnimate = () => !reduced.matches && !document.body.classList.contains('keyboard')
  let gathering: ReturnType<typeof transfer> | undefined
  host.innerHTML = `<section class="gallery" aria-label="${standalone ? 'Карточка' : 'Просмотр коллекции'}">
    <div class="gallery-stage">
      ${heading}
      <div class="gallery-track" role="region" aria-label="Обложки" tabindex="0"></div>
      <nav class="gallery-controls" aria-label="Листание" ${count === 1 ? 'hidden' : ''}>
        <button class="gallery-prev" aria-label="Предыдущая работа">${icon('back')}</button>
        <div class="gallery-segments"></div>
        <button class="gallery-play" aria-label="Автопоказ">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M6 4v16l13-8z"/><path d="M6 4h4v16H6zM14 4h4v16h-4z"/>
          </svg>
        </button>
        <button class="gallery-next" aria-label="Следующая работа">${icon('back')}</button>
      </nav>
      <div class="gallery-zoom" hidden>
        <div class="gallery-caption" hidden><b></b><span></span></div>
        <button class="gallery-close" aria-label="Закрыть увеличение">${icon('close')}</button>
        <button class="gallery-add-cover" hidden></button>
      </div>
    </div>
    <article class="gallery-info">
      <div class="gallery-reading" tabindex="0"></div>
      <button class="gallery-open gallery-action primary">${icon('back')} Открыть карточку</button>
    </article>
  </section>`
  const scene = el('.gallery', host)
  if (standalone) scene.classList.add('single-work')
  const track = el('.gallery-track', scene)
  const info = el('.gallery-info', scene)
  const reading = el('.gallery-reading', scene)
  const controls = el('.gallery-controls', scene)
  const segments = el('.gallery-segments', scene)
  const play = el('.gallery-play', scene)
  const summary = scene.querySelector<HTMLDetailsElement>('.collection-summary')
  const headingBlock = scene.querySelector<HTMLElement>('.collection-head')
  const openButton = el('.gallery-open', info)
  const zoom = el('.gallery-zoom', scene)
  const caption = el('.gallery-caption', scene)
  const close = el('.gallery-close', scene)
  const cards = new Map<number, HTMLButtonElement>()
  const restored = entries.findIndex(entry => entry.id === startId)
  let mode = history.state?.galleryMode
  if (!standalone && !mode) {
    try { mode = localStorage.getItem('archive-gallery-mode') } catch { /* Optional preference */ }
  }
  let listMode = !standalone && mode === 'list'
  const index = headingBlock && overview(headingBlock, info, entries, switchMode, openRow)
  let current = Math.max(0, restored)
  let target = current
  let position = target
  let frame = 0, time = 0, velocity = 0
  let mobileOffset = 0
  let width = 0, height = 0, size = 0, unit = 0, enlarged = 0, posterOffset = 0
  let expanded = standalone, hovering = false, disposed = false, focusOnSettle = false
  let playing = !listMode && count > 1 && !reduced.matches && restored < 0
  const collectionHash = location.hash
  let rememberTimer = 0, snapTimer = 0
  const lift = rowMotion(reduced)
  let leaveTimer = 0, leaveDeadline = 0
  let lifted: number | undefined
  let hoverX = 0, hoverY = 0
  let timer = 0
  let drag: { id: number, x: number, y: number, from: number, moving: boolean, samples: PointerEvent[] } | undefined
  function showSegments() {
    if (count === 1 || listMode) return
    const focused = segments.contains(document.activeElement)
    const length = Math.min(count, clamp(Math.floor((width - 210) / 42), 1, 12))
    const start = clamp(current - Math.floor(length / 2), 0, count - length)
    if (segments.children.length !== length || segments.dataset.start !== String(start)) {
      segments.dataset.start = String(start)
      segments.replaceChildren()
      for (let i = start; i < start + length; i++) {
        const button = document.createElement('button')
        button.className = 'gallery-segment'
        button.setAttribute('aria-label', number(i) + ' ' + entries[i].title)
        button.innerHTML = `<i></i><span>${number(i)} <b>${escape(entries[i].title)}</b></span>`
        button.onclick = () => go(i)
        segments.append(button)
      }
    }
    for (const [j, button] of [...segments.children].entries()) {
      button.setAttribute('aria-current', String(start + j === current))
      button.classList.toggle('is-past', start + j < current)
    }
    if (focused) el('[aria-current=true]', segments).focus({ preventScroll: true })
  }

  const stacked = matchMedia('(max-width: 499px), (max-width: 749px) and (min-height: 481px)')
  function resetPoster() {
    scene.style.removeProperty('--poster-saving')
  }
  reading.addEventListener('scroll', () => {
    reading.querySelector<HTMLElement>('.rating-picker:popover-open')?.hidePopover()
    if (!expanded || !stacked.matches || disposed) return
    if (reading.scrollTop <= 4) return resetPoster()
    if (reading.scrollTop <= 24 || scene.style.getPropertyValue('--poster-saving')) return
    if (reading.querySelector('.gallery-row[open]')) return
    // Freeze the available gain once per scroll away from the top. Keep enough
    // overflow that resizing the panel cannot send scrollTop back to zero.
    const gain = reading.scrollHeight - reading.clientHeight - 20
    if (gain >= 12) scene.style.setProperty('--poster-saving', gain + 'px')
  })

  function showReading(entry: Entry) {
    resetPoster()
    reading.dataset.work = entry.id
    reading.innerHTML = panel(entry)
    renderRating(el('.gallery-rating', reading), entry, expanded)
    reading.scrollTop = 0
    const thoughts = el('summary', el('#gallery-row-1', reading))
    const count = el('i', thoughts)
    const updateCount = () => {
      const current = cachedDetails(entry)
      count.textContent = String(current?.noteCount ?? entry.noteCount ?? (current?.thoughts ? 1 : 0))
    }
    thoughts.setAttribute('aria-haspopup', 'dialog')
    thoughts.onclick = event => {
      event.preventDefault()
      if (pendingRating(entry.id)) return
      openNotes(entry, { onSaved(saved, _id, linksRevoked) {
        // The live gallery and the catalogue share this compact object.
        const previousRating = entry.rating
        Object.assign(entry, rememberDetails(saved))
        if (previousRating !== entry.rating) {
          renderRating(el('.gallery-rating', reading), entry, expanded)
          ratingChanged(entry)
        }
        updateCount()
        reading.dispatchEvent(new Event('archive-notes-changed', { bubbles: true }))
        if (linksRevoked) reading.dispatchEvent(new Event('linksrevoked'))
        el('#gallery-row-1 p', reading).innerHTML = prose(saved.thoughts || missing.thoughts)
      } })
    }
    if (cachedDetails(entry)) return updateCount()
    const title = el('h2', reading)
    const active = () => !disposed && title.parentElement === reading && entries[current] === entry
    loadDetails(entry).then(details => {
      if (!active()) return
      updateCount()
      for (const [key, , id] of sections) {
        const row = el('#gallery-row-' + id, reading)
        el('p', row).innerHTML = prose(details[key] || missing[key])
        if (key === 'description' && details.description) {
          const preview = document.createElement('small')
          preview.setAttribute('aria-hidden', 'true')
          preview.innerHTML = prose(details.description)
          el('summary', row).append(preview)
        }
      }
    }).catch(error => {
      if (!active()) return
      // Opening the same card after a successful retry must rebuild this panel.
      delete reading.dataset.work
      for (const p of reading.querySelectorAll('.gallery-row p')) p.textContent = errorText(error)
    })
  }

  function display() {
    if (listMode && !expanded) {
      index?.sync(lifted ?? current)
    } else {
      showReading(entries[current])
    }
    if (!standalone && !playing) {
      // Avoid flooding the browser's history API during held keys and fast pointer movement.
      clearTimeout(rememberTimer)
      rememberTimer = window.setTimeout(remember, 160)
    }
    if (!listMode) {
      showSegments()
      schedule()
    }
  }

  function remember() {
    clearTimeout(rememberTimer)
    if (location.hash !== collectionHash || disposed) return
    history.replaceState({ ...history.state, galleryMode: listMode ? 'list' : 'gallery', focusId: entries[current].id }, '')
  }

  function pose(card: HTMLButtonElement) {
    const { transform, translate, opacity, filter } = getComputedStyle(card)
    return translate === 'none' ? { transform, opacity, filter } : { transform, translate, opacity, filter }
  }

  function switchMode(value: boolean) {
    if (expanded || value === listMode || drag) return
    stopRow()
    gathering?.finish()
    pause()
    cancelAnimationFrame(frame)
    frame = velocity = 0
    position = target = current
    focusOnSettle = false
    const before = new Map<number, Keyframe>()
    for (const [i, card] of cards) {
      before.set(i, pose(card))
      card.getAnimations().forEach(a => a.cancel())
    }
    lift.reset()
    track.querySelector('.gallery-sweep')?.remove()
    scene.classList.add('changing-view')
    listMode = value
    try { localStorage.setItem('archive-gallery-mode', value ? 'list' : 'gallery') } catch { /* History still works */ }
    setExpanded(false)
    layout()
    if (!listMode) display()
    remember()
    if (canAnimate()) {
      for (const [i, card] of cards) {
        card.animate([before.get(i) ?? { opacity: 0 }, pose(card)],
          { duration: 280, easing: 'cubic-bezier(.19,1,.22,1)' })
      }
    }
    scene.classList.remove('changing-view')
  }

  function schedule() {
    clearTimeout(timer)
    if (listMode) return
    play.setAttribute('aria-pressed', String(playing))
    play.title = playing ? 'Приостановить' : 'Начать автопоказ'
    const bar = segments.querySelector('button[aria-current=true] i')
    bar?.getAnimations().forEach(a => a.cancel())
    if (disposed || !playing || hovering || drag || expanded || document.hidden || summary?.open || document.querySelector('dialog[open]')) return
    if (!reduced.matches) bar?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 5000)
    timer = window.setTimeout(() => move(target + 1, true), 5000)
  }
  function pause() {
    playing = false
    schedule()
  }
  info.onpointerenter = event => { if (event.pointerType === 'mouse') { hovering = true; schedule() } }
  info.onpointerleave = () => { hovering = false; schedule() }
  scene.addEventListener('focusin', event => {
    // A pointer press on the toggle must not pause and immediately restart it.
    if (event.target !== play || play.matches(':focus-visible')) pause()
  })
  scene.addEventListener('pointerdown', event => {
    if (!play.contains(event.target as Node) && playing) pause()
  })
  info.onpointerdown = info.onwheel = info.onclick = pause
  if (summary) summary.ontoggle = schedule
  play.onclick = () => { playing = !playing; schedule() }
  el('.gallery-next', controls).onclick = () => move(target + 1)
  el('.gallery-prev', controls).onclick = () => move(target - 1)
  openButton.onclick = () => open(entries[current])

  // Hover is transient. It must not move the scroll anchor or rebuild the reading panel.
  function highlight(i?: number) {
    clearTimeout(leaveTimer)
    leaveTimer = 0
    if (lifted === i) return
    lifted = i
    fitLift()
    for (const [j, card] of cards) {
      card.classList.toggle('is-lifted', j === i)
    }
    index?.sync(i ?? current, false)
  }

  function stopRow() {
    clearTimeout(snapTimer)
    snapTimer = 0
    highlight()
  }

  function openRow(i: number) {
    if (expanded || drag) return
    current = i
    open(entries[i])
  }

  function create(i: number) {
    const entry = entries[i]
    const card = document.createElement('button')
    card.className = 'gallery-card'
    card.dataset.index = String(i)
    card.dataset.entryId = entry.id
    card.setAttribute('aria-label', entry.title)
    const blank = `<span class="blank"><span>${prose(entry.title)}</span></span>`
    card.innerHTML = entry.cover ? poster(expanded && current === i ? entry.cover : coverUrl(entry.cover, 720)) : blank
    const img = card.querySelector('img')
    if (img) {
      img.draggable = false
      if (standalone && fromArchive) {
        const thumb = document.querySelector<HTMLImageElement>(`#grid [data-entry-id="${CSS.escape(entry.id)}"] .archive-cover img[src]`)
        if (thumb?.naturalWidth && !img.complete) {
          const preview = document.createElement('canvas')
          preview.width = thumb.naturalWidth
          preview.height = thumb.naturalHeight
          const ctx = preview.getContext('2d')
          if (ctx) {
            ctx.drawImage(thumb, 0, 0)
            card.append(preview)
            img.onload = () => preview.remove()
          }
        }
      }
      img.onerror = () => {
        if (card.querySelector('canvas')) img.remove()
        else if (card.contains(img)) card.innerHTML = blank
      }
    }
    card.onclick = () => {
      if (expanded) return
      if (listMode || current === i) openRow(i)
      else go(i)
    }
    track.append(card)
    cards.set(i, card)
    return card
  }

  // Keep the preview in place until the original has loaded. Reuse it on
  // subsequent opens for as long as this card stays in the visible arc.
  function showOriginal(card: HTMLButtonElement, src: string) {
    const preview = card.querySelector('img')
    if (preview?.getAttribute('src') === src || card.dataset.upgrading) return
    const original = new Image()
    original.className = 'poster'
    original.alt = 'Обложка'
    original.draggable = false
    card.dataset.upgrading = 'true'
    original.onload = () => {
      if (disposed || !track.contains(card)) return
      coverLoaded(original)
      card.querySelector('img, .blank')?.replaceWith(original)
    }
    original.onerror = () => { delete card.dataset.upgrading }
    original.src = src
  }

  function nearHover(event: MouseEvent) {
    return Math.hypot(event.clientX - hoverX, event.clientY - hoverY) < 8
  }

  // Movement of the row can itself cause pointerleave on the hovered button.
  // Change selection only when the mouse moves, allowing for slight hand jitter.
  track.onpointerleave = () => { if (!drag) highlight() }
  function hover(event: PointerEvent) {
    if (!listMode || expanded || event.pointerType !== 'mouse' || event.buttons) return
    const card = (event.target as Element).closest<HTMLElement>('.gallery-card')
    if (!card) {
      if (lifted === undefined) return
      const now = performance.now()
      if (!leaveTimer) leaveDeadline = now + 180
      if (reduced.matches || now >= leaveDeadline) return highlight()
      clearTimeout(leaveTimer)
      leaveTimer = window.setTimeout(() => highlight(), Math.min(75, leaveDeadline - now))
      return
    }
    const i = Number(card.dataset.index)
    if (lifted !== undefined && lifted !== i && nearHover(event)) return
    hoverX = event.clientX
    hoverY = event.clientY
    highlight(i)
  }

  // v0.1.0 projection. Keep the carousel's underlying button size and bottom
  // anchor so mode switches and zoom can interpolate the same transforms.
  let rowTop = 0, rowSize = 0, rise = 0, edge = 0
  const skew = Math.tan(20.5 * Math.PI / 180)
  const rowAnchor = () => position + edge * (1 - 2 * position / Math.max(1, count - 1))
  function fitLift() {
    // The skew changes the vertical extent at both corners. Move both groups
    // together with the lifted cover, keeping its gap to each neighbour.
    let dx = 0, dy = 0
    if (lifted !== undefined) {
      const delta = lifted - rowAnchor()
      const x = width / 2 + unit * delta
      const y = (height + rowTop) / 2 - rise * delta - rowSize * .24
      const marker = 18 * rowSize / size + 2
      const halfWidth = rowSize * .41 + marker
      const halfHeight = rowSize * (.675 + .41 * skew) + marker
      dx = clamp(x, halfWidth, width - halfWidth) - x
      dy = clamp(y, rowTop + halfHeight, height - halfHeight) - y
      // Extend the button's hit area back to its original position in local,
      // unskewed coordinates so the pointer can follow it across the gap.
      const scale = rowSize / size
      scene.style.setProperty('--hit-x', -dx / (.82 * scale) + 'px')
      scene.style.setProperty('--hit-y', (rowSize * .24 - dy + skew * dx) / (.9 * scale) + 'px')
    }
    const spread = rowSize * .82 - unit + 16 * rowSize / size + 2
    for (const [j, card] of cards) {
      const side = lifted === undefined ? 0 : Math.sign(j - lifted)
      lift.move(card, dx + side * spread, dy - rowSize * (j === lifted ? .24 : side * .045), lifted === undefined)
    }
  }

  function paintRow() {
    const center = width / 2
    const radius = Math.ceil(Math.min(center / unit, (height - rowTop) / (2 * rise))) + 4
    // Give the first and last covers room at the ends instead of wasting half the stage.
    const anchor = rowAnchor()
    const nearest = Math.round(anchor)
    for (const [i, card] of cards) {
      if (Math.abs(i - nearest) <= radius) continue
      cards.delete(i)
      card.remove()
    }
    const scale = rowSize / size
    for (let i = Math.max(0, nearest - radius); i <= Math.min(count - 1, nearest + radius); i++) {
      const card = cards.get(i) ?? create(i)
      const delta = i - anchor
      // Spread the neighbours continuously as the selected cover slides under the thumb.
      const offset = phone.matches ? clamp(i - position, -1, 1) : 0
      const x = center + unit * delta + offset * rowSize * .33
      const y = (height + rowTop) / 2 - rise * delta + rowSize * .675
      card.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-100%) skewY(20.5deg) scale(${scale * .82},${scale * .9})`
      if (!card.classList.contains('in-row')) {
        card.classList.add('in-row')
        card.style.filter = ''
        card.style.opacity = '1'
        card.style.zIndex = String(count - i)
        card.inert = false
        const hit = document.createElement('i')
        hit.className = 'lift-hit'
        card.append(hit)
      }
      if (card.getAttribute('aria-current') !== String(i === current)) {
        card.tabIndex = i === current ? 0 : -1
        card.setAttribute('aria-current', String(i === current))
      }
    }
    if (lifted !== undefined) fitLift()
  }

  // Each work gets one live button, even when the collection is shorter than the arc.
  function paint() {
    if (listMode && !expanded) return paintRow()
    const mobile = phone.matches
    const slotRadius = Math.min(3.5, count / 2)
    const first = mobile ? Math.ceil(position - .82)
      : count >= 7 ? Math.round(position) - 3 : Math.ceil(position - slotRadius)
    const visible = new Set<number>()
    for (let a = first; a < first + Math.min(count, mobile ? 5 : 7); a++) {
      const i = wrap(a)
      if (visible.has(i)) continue
      let k = a - position
      // With two works, shuttle between the two places. Neither cover has to jump
      // from one edge to the other, or appear a second time behind itself.
      if (!mobile && count === 2) k = i - Math.abs(wrap(position + 1) - 1)
      visible.add(i)
      const card = cards.get(i) ?? create(i)
      if (card.classList.contains('in-row')) {
        card.classList.remove('in-row')
        card.querySelector('.lift-hit')?.remove()
      }
      const active = i === current
      let x: number, y: number, scale: number, opacity: number, blur: number
      if (mobile) {
        const exit = Math.max(0, -k)
        const rank = Math.max(0, k)
        x = width * (count === 1 ? .5 : .3 + .34 * rank - .55 * exit)
        y = height / 2 + mobileOffset + size * .75 - Math.min(22, size * .17) * k
        scale = .76 ** rank + .14 * exit
        opacity = clamp(1 - .13 * rank - 1.22 * exit) * clamp((count - .82 - k) / .18)
        blur = Math.min(3.2, .9 * rank + 4 * exit)
      } else {
        const angle = k * Math.PI / 6
        const arcRadius = width * .56
        const depth = arcRadius * (1 - Math.cos(angle))
        const perspective = 1.65 * width / (1.65 * width + depth)
        const distance = Math.abs(k)
        scale = perspective * (1 + .08 * clamp(1 - distance)) / 1.08
        x = width / 2 + arcRadius * Math.sin(angle) * perspective
        const floor = height / 2 + size * .75
        y = height * .36 + (floor - height * .36) * perspective
        blur = distance <= 1 ? distance * 1.8 : Math.min(6.5, 1.8 + (distance - 1) * 2)
        // Fade through zero at the exact point where a slot wraps.
        opacity = count <= 2 ? 1 : clamp((slotRadius - distance) / .46)
      }
      if (expanded && active) {
        x = width / 2
        y = height / 2 + enlarged * .75 + posterOffset
        scale = enlarged / size
        blur = 0
        opacity = 1
      }
      card.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-100%) scale(${scale})`
      card.style.filter = blur > .05 ? `blur(${blur.toFixed(1)}px)` : ''
      card.style.opacity = String(opacity)
      card.style.zIndex = String(Math.round(scale * 1000))
      card.inert = expanded || opacity < .5
      card.tabIndex = active ? 0 : -1
      card.setAttribute('aria-current', String(active))
    }
    for (const [i, card] of cards) {
      if (visible.has(i)) continue
      cards.delete(i)
      card.remove()
    }
  }

  // Keep the poster centred. When the left margin cannot fit the list,
  // move the same controls into the scrollable information panel.
  let related: HTMLElement | undefined
  function placeDetails(panel = related) {
    related = panel
    if (panel) {
      const parent = scene.classList.contains('has-sidebar-space') ? zoom : reading
      if (panel.parentElement !== parent) parent.append(panel)
    }
  }

  function layout() {
    if (width !== track.clientWidth || height !== track.clientHeight) highlight()
    width = track.clientWidth
    height = track.clientHeight
    if (!width || !height) return
    const small = phone.matches
    mobileOffset = width < 500 && small && headingBlock ? 12 : 0
    const reserve = mobileOffset ? 148 : small || window.innerHeight <= 550 ? 128 : 195
    size = Math.max(42, Math.min(width * (small ? .45 : .246), Math.max(height * .38, height - reserve) / 1.65, 390))
    if (small && headingBlock) {
      const top = headingBlock.offsetTop + headingBlock.offsetHeight + 6
      size = Math.min(size, Math.max(42, (height - top - 52) / 1.5))
      mobileOffset = Math.max(mobileOffset, top + size * .75 - height / 2)
    }
    // With close in the header, only a collection caption needs room above the poster.
    const compactPoster = stacked.matches && caption.hidden && !scene.classList.contains('is-editing')
    const posterPadding = compactPoster ? 32 : 76
    enlarged = Math.max(64, Math.min(width - 48, (height - posterPadding) / 1.5))
    const space = (width - enlarged) / 2
    const wide = !small && space >= 238 && height >= 500
    scene.classList.toggle('has-sidebar-space', wide)
    scene.style.setProperty('--side-space', space + 'px')
    posterOffset = wide || compactPoster ? 0 : 15
    scene.style.setProperty('--poster-offset', posterOffset + 'px')
    placeDetails()
    unit = Math.max(small ? 90 : 120, width * (small ? .512 : .30))
    if (listMode && !expanded && index && headingBlock) {
      rowTop = headingBlock.offsetTop + headingBlock.offsetHeight + 8
      rowSize = Math.max(16, Math.min(width * .36, (height - rowTop) * (small ? .34 : .29), 212))
      unit = small ? Math.max(46, rowSize * .56) : rowSize * (width < 680 ? .40 : .44)
      rise = rowSize * (small ? .28 : width < 680 ? .34 : .235)
      edge = Math.max(0, Math.min((count - 1) / 4, (width - rowSize * 1.1) / (2 * unit),
        (height - rowTop - rowSize * 2.05) / (2 * rise)))
      if (small) edge = Math.min(edge, 1)
      scene.style.setProperty('--row-top', rowTop + 'px')
      index.sync(lifted ?? current, false)
    }
    scene.style.setProperty('--size', size + 'px')
    scene.style.setProperty('--zoom', enlarged + 'px')
    paint()
    showSegments()
    schedule()
  }

  function tick(now: number) {
    const dt = clamp((now - time) / 1000, 0, .05)
    time = now
    if (listMode) {
      // Exact critically damped spring, independent of trackpad event frequency.
      const rate = snapTimer ? 45 : 24
      const distance = position - target
      const slope = velocity + rate * distance
      const decay = Math.exp(-rate * dt)
      position = target + (distance + slope * dt) * decay
      velocity = (velocity - rate * slope * dt) * decay
      if (drag?.moving || reduced.matches) {
        position = target
        velocity = 0
      }
      if ((snapTimer || drag?.moving) && current !== Math.round(position)) {
        current = Math.round(position)
        display()
      }
    } else {
      const h = Math.min(dt, .034) / 3
      for (let i = 0; i < 3; i++) {
        velocity += (-95 * (position - target) - 2 * Math.sqrt(95) * velocity) * h
        position += velocity * h
      }
    }
    if (reduced.matches || (Math.abs(position - target) < .0005 && Math.abs(velocity) < .0005)) {
      position = target
      frame = velocity = 0
    } else frame = requestAnimationFrame(tick)
    paint()
    if (focusOnSettle && !frame) {
      focusOnSettle = false
      if (document.activeElement === track) cards.get(current)?.focus({ preventScroll: true })
    }
  }
  function kick() {
    if (frame || document.hidden || disposed) return
    time = performance.now()
    if (reduced.matches) tick(time)
    else frame = requestAnimationFrame(tick)
  }

  function move(to: number, automatic = false) {
    if (!automatic && playing) pause()
    if (expanded || count < 2 || drag) return
    stopRow()
    gathering?.finish()
    interruptMotion()
    const focusCard = track.contains(document.activeElement) && document.activeElement !== track
    target = listMode ? clamp(to, 0, count - 1) : to
    if (!canAnimate()) {
      position = target
      velocity = 0
    } else if (Math.abs(position - target) > 2.5) {
      position = target - Math.sign(target - position)
      velocity = 0
    }
    const changed = current !== wrap(target)
    current = wrap(target)
    paint()
    if (changed) {
      display()
      if (canAnimate() && !listMode) {
        const sweep = document.createElement('div')
        sweep.className = 'gallery-sweep'
        sweep.onanimationend = () => sweep.remove()
        track.querySelector('.gallery-sweep')?.remove()
        track.append(sweep)
      }
    } else schedule()
    if (focusCard) {
      focusOnSettle = true
      track.focus({ preventScroll: true })
    }
    kick()
  }
  function go(i: number) {
    if (listMode) return move(i)
    const step = wrap(i - current)
    move(target + (step > count / 2 ? step - count : step))
  }

  function setExpanded(value: boolean) {
    expanded = value
    if (!value) resetPoster()
    if (summary) summary.open = false
    if (headingBlock) headingBlock.inert = value
    controls.hidden = listMode || count === 1
    scene.classList.toggle('is-list', listMode)
    index?.show(listMode, value)
    controls.inert = value
    track.tabIndex = value ? -1 : 0
    reading.hidden = listMode && !value
    openButton.hidden = value || listMode
    zoom.hidden = !value
    el('.gallery-add-cover', zoom).hidden = !value || !!entries[current].cover
    scene.classList.toggle('gallery-expanded', value)
  }

  function inspect(value: boolean) {
    if (!value) {
      related?.remove()
      related = undefined
    }
    stopRow()
    gathering?.finish()
    pause()
    if (!cards.has(current)) {
      if (listMode) target = current
      position = target
      paint()
    }
    const card = cards.get(current)!
    const from = pose(card)
    const previousTop = !listMode && !stacked.matches && canAnimate()
      ? reading.getBoundingClientRect().top : undefined
    lift.reset()
    scene.classList.add('changing-view')
    card.getAnimations().forEach(a => a.cancel())
    cancelAnimationFrame(frame)
    frame = velocity = 0
    position = target
    focusOnSettle = false
    if (listMode) position = target = current
    setExpanded(value)
    if (value && entries[current].cover) showOriginal(card, entries[current].cover)
    if (expanded && (listMode || reading.dataset.work !== entries[current].id)) display()
    else renderRating(el('.gallery-rating', reading), entries[current], expanded)
    layout()
    if (canAnimate()) {
      const timing = workTiming(!expanded)
      card.animate([from, pose(card)], timing)
      // A collection already shows this work. Slide the existing text into
      // the space vacated by the header, leaving the footer anchored.
      if (previousTop !== undefined) {
        reading.getAnimations().forEach(animation => animation.cancel())
        const dy = previousTop - reading.getBoundingClientRect().top
        if (dy) reading.animate([{ translate: '0 ' + dy + 'px' }, { translate: 'none' }], timing)
      }
      if (!expanded) {
        for (const other of cards.values()) {
          if (other !== card) other.animate([{ opacity: 0 }, { opacity: other.style.opacity }],
            { duration: 220, delay: 40, fill: 'backwards', easing: 'ease-out' })
        }
      }
    }
    scene.classList.remove('changing-view')
    const focus = expanded ? close : card
    focus.focus({ preventScroll: true })
  }
  close.onclick = () => el('#back').click()
  track.onclick = event => {
    if (expanded && event.target === track) close.click()
  }

  function interruptMotion() {
    for (const card of cards.values()) {
      // Leave the CSS return transition running during wheel and drag input.
      for (const a of card.getAnimations()) if (!listMode || !(a instanceof CSSTransition)) a.cancel()
    }
  }

  function scrollRow(pixels: number) {
    if (!pixels) return
    highlight()
    if (!snapTimer) {
      gathering?.finish()
      interruptMotion()
    }
    clearTimeout(snapTimer)
    const delta = clamp(pixels / 120, -2, 2)
    if (delta * velocity < 0) velocity = 0
    target = clamp(target + delta, 0, count - 1)
    snapTimer = window.setTimeout(() => {
      snapTimer = 0
      target = current = Math.round(target)
      display()
      kick()
    }, 120)
    kick()
  }

  let horizontalRow = false
  function rowDelta(x: number, y: number) {
    if (!snapTimer) horizontalRow = Math.abs(x) > Math.abs(y) * 1.5
    if (!x || !y) return x || y
    return horizontalRow ? x : y
  }

  let wheelTime = -Infinity, wheelLock = 0, accumulated = 0
  track.onwheel = event => {
    if (expanded || drag || count < 2 || event.ctrlKey) return
    event.preventDefault()
    const { deltaX: x, deltaY: y } = event
    const delta = listMode ? rowDelta(x, y) : Math.abs(x) > Math.abs(y) ? x : y
    const pixels = delta * (event.deltaMode === 1 ? 36 : event.deltaMode === 2 ? 150 : 1)
    if (listMode) return scrollRow(pixels)
    if (event.timeStamp < wheelLock) return
    if (event.timeStamp - wheelTime > 150) accumulated = 0
    wheelTime = event.timeStamp
    accumulated += pixels
    if (Math.abs(accumulated) >= 45) {
      move(target + Math.sign(accumulated))
      accumulated = 0
      wheelLock = wheelTime + 520
    }
  }

  let suppressUntil = 0
  track.addEventListener('click', event => {
    if (event.detail && performance.now() < suppressUntil) return event.stopPropagation()
    // A clamped edge can move out from under a stationary mouse before click.
    if (event.detail && !leaveTimer && lifted !== undefined && nearHover(event)) {
      event.stopPropagation()
      openRow(lifted)
    }
  }, true)
  track.onpointerdown = event => {
    if (!event.isPrimary || event.button || expanded || count < 2) return
    suppressUntil = 0
    if (listMode) {
      clearTimeout(snapTimer)
      snapTimer = 0
      target = current
    }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, from: target, moving: false, samples: [event] }
    const source = event.target as Element
    source.setPointerCapture(event.pointerId)
    schedule()
  }
  track.onpointermove = event => {
    if (!drag) return hover(event)
    if (drag.id !== event.pointerId) return
    const dx = drag.x - event.clientX, dy = Math.abs(drag.y - event.clientY)
    if (!drag.moving) {
      if (Math.abs(dx) <= Math.max(8, dy * 1.2)) {
        if (dy > 10) {
          if (listMode && phone.matches) suppressUntil = performance.now() + 400
          drag = undefined
          schedule()
        }
        return
      }
      stopRow()
      interruptMotion()
      gathering?.finish()
      drag.moving = true
      track.classList.add('dragging')
      track.setPointerCapture(event.pointerId)
    }
    drag.samples.push(event)
    if (drag.samples.length > 6) drag.samples.shift()
    const limit = phone.matches ? (listMode ? count : 1) : 2
    target = drag.from + clamp(dx / unit, -limit, limit)
    if (listMode) target = clamp(target, 0, count - 1)
    kick()
  }
  track.onpointerup = track.onpointercancel = event => {
    if (drag?.id !== event.pointerId) return
    const { from, x, samples, moving } = drag
    drag = undefined
    if (!moving) { schedule(); return }
    const phoneRow = phone.matches && listMode
    suppressUntil = performance.now() + (phoneRow ? 400 : 60)
    track.classList.remove('dragging')
    const dx = x - event.clientX
    const speed = (samples[0].clientX - event.clientX) / Math.max(1, event.timeStamp - samples[0].timeStamp)
    if (phoneRow) {
      // Preserve the full drag distance and coast by at most two more covers.
      const landing = Math.round(from + dx / unit + clamp(speed * 90 / unit, -2, 2))
      move(event.type === 'pointercancel' ? Math.round(target) : landing)
      return
    }
    let to = Math.round(target + speed * 160 / unit)
    if (phone.matches) to = from + (Math.abs(dx) > 30 || Math.abs(speed) > .3 ? Math.sign(dx) : 0)
    else if (to === from && Math.abs(speed) > .3) to += Math.sign(speed)
    move(event.type === 'pointercancel' ? from : clamp(to, from - 2, from + 2))
  }

  function key(event: KeyboardEvent) {
    if (scene.classList.contains('is-editing')) return
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || drag || document.querySelector('dialog[open]')) return
    if (!(event.target instanceof Element) || event.target.closest('input, textarea, select, [contenteditable]')) return
    if (event.key === 'Escape' && reading.querySelector('.rating-picker:popover-open')) {
      el('.rating-picker', reading).hidePopover()
      el('.gallery-rating > button', reading).focus({ preventScroll: true })
    } else if (summary?.open && event.key === 'Escape') {
      summary.open = false
      el('summary', summary).focus()
    } else if (expanded) {
      if (event.key !== 'Escape') return
      close.click()
    } else {
      if (summary?.open || (info.contains(event.target) && !index?.list.contains(event.target))) return
      const origin = listMode ? current : target
      switch (event.key) {
        case 'ArrowLeft': case 'ArrowUp': move(origin - 1); break
        case 'ArrowRight': case 'ArrowDown': move(origin + 1); break
        case 'Home': go(0); break
        case 'End': go(count - 1); break
        case 'Enter':
          if (event.target.closest('button, a, summary')) return
          openRow(lifted ?? current)
          break
        default: return
      }
    }
    event.preventDefault()
  }

  function visibility() {
    cancelAnimationFrame(frame)
    frame = 0
    if (!document.hidden && position !== target) kick()
    schedule()
  }
  function motion() {
    if (reduced.matches) {
      pause()
      lift.reset()
      if (lifted !== undefined) fitLift()
      visibility()
      for (const card of cards.values()) card.getAnimations().forEach(a => a.cancel())
    }
  }

  const resize = new ResizeObserver(() => {
    reading.querySelector<HTMLElement>('.rating-picker:popover-open')?.hidePopover()
    layout()
  })
  resize.observe(track)
  if (headingBlock) resize.observe(headingBlock)
  const dialogs = new MutationObserver(schedule)
  dialogs.observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true })
  document.addEventListener('keydown', key, true)
  document.addEventListener('visibilitychange', visibility)
  reduced.addEventListener('change', motion)
  setExpanded(standalone)
  layout()
  display()
  if (restored >= 0) cards.get(current)?.focus({ preventScroll: true })
  if (fromArchive && canAnimate()) gathering = transfer(host, track, reduced)

  function dispose(returning: boolean) {
    disposed = true
    reading.querySelector<HTMLElement>('.rating-picker:popover-open')?.hidePopover()
    stopRow()
    clearTimeout(rememberTimer)
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    lift.reset(returning)
    resize.disconnect()
    dialogs.disconnect()
    reduced.removeEventListener('change', motion)
    document.removeEventListener('keydown', key, true)
    document.removeEventListener('visibilitychange', visibility)
    if (returning && canAnimate()) {
      if (gathering && !gathering.signal.aborted) return gathering.exit()
      return transfer(host, track, reduced, true).exit()
    }
    gathering?.finish()
  }

  return { dispose, inspect, placeDetails, get current() { return entries[current] } }
}
