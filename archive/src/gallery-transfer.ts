import { el } from './ui'
import { workTiming } from './panel-motion'

function intersects(a: DOMRect, b: DOMRect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

// The infinite grid also mounts overscan rows and sometimes multiple copies of a work.
function visibleCovers() {
  const grid = el('#grid')
  const bounds = grid.getBoundingClientRect()
  return [...grid.querySelectorAll<HTMLElement>('.archive-cover')].map(cover => ({
    cover, id: cover.parentElement!.dataset.entryId, rect: cover.getBoundingClientRect()
  })).filter(cell => intersects(cell.rect, bounds))
}

export function transfer(host: HTMLElement, track: HTMLElement, reduced: MediaQueryList, returning = false) {
  const single = !!host.querySelector('.single-work')
  const cells = visibleCovers()
  const viewport = track.getBoundingClientRect()
  const bounds = host.getBoundingClientRect()
  const list = host.querySelector('.gallery-list:not([hidden])')
  const top = list ? parseFloat(getComputedStyle(track).getPropertyValue('--row-top')) : 0
  const visible = new DOMRect(viewport.left, viewport.top + top, viewport.width, viewport.height - top)
  const animations: Animation[] = []
  const hidden: HTMLElement[] = []
  const suspended: HTMLElement[] = []
  const events = new AbortController()
  const { signal } = events

  // The cover keeps its longer zoom. Start the drawer with the title
  // immediately, and retarget it in place if Back interrupts the zoom.
  let panelSlide: Animation | undefined
  function slidePanel(panel: HTMLElement, exit: boolean) {
    const offscreen = 'translateX(100%)'
    const from = exit ? getComputedStyle(panel).transform : offscreen
    panelSlide?.cancel()
    // Keep an outgoing drawer offscreen until the cover lands.
    panelSlide = panel.animate([{ transform: from }, { transform: exit ? offscreen : 'none' }],
      { ...workTiming(exit), fill: exit ? 'forwards' : 'none' })
  }

  const timing = single
    ? returning
      ? { duration: 310, easing: 'cubic-bezier(.58,0,.8,.45)' }
      : { duration: 540, easing: 'cubic-bezier(.35,.14,.35,1)' }
    : { duration: returning ? 700 : 800, easing: 'cubic-bezier(.42,0,.5,1)' }
  function animate(element: HTMLElement, frames: Keyframe[]) {
    animations.push(element.animate(frames, {
      ...timing, fill: 'both',
      direction: returning ? 'reverse' : 'normal'
    }))
  }

  for (const card of track.querySelectorAll<HTMLElement>('.gallery-card')) {
    const rect = card.getBoundingClientRect()
    const style = getComputedStyle(card)
    if (!rect.width || !rect.height || !Number(style.opacity) || !intersects(rect, visible)) {
      animate(card, [{ opacity: 0 }, { opacity: 0 }])
      continue
    }
    const distance = (r: DOMRect) => Math.hypot(r.x - rect.x, r.y - rect.y)
    const cell = cells.filter(c => c.id === card.dataset.entryId)
      .sort((a, b) => distance(a.rect) - distance(b.rect))[0]
    const source = cell && getComputedStyle(cell.cover)
    if (cell) hidden.push(cell.cover)

    // The carousel scales about the bottom centre. Preserve that anchor and
    // both dimensions, including when leaving in the middle of a zoom or drag.
    const dest = cell?.rect
    const width = dest?.width ?? rect.width * .55
    const height = dest?.height ?? rect.height * .55
    const left = rect.left + rect.width / 2 < viewport.left + viewport.width / 2
    const x = dest?.left ?? (left ? bounds.left - width : bounds.right)
    const y = dest?.bottom ?? rect.bottom
    const dx = x - rect.left + (width - rect.width) / 2
    const dy = y - rect.bottom
    const transform = style.transform
    // Skewed covers have a larger bounding box. Map the unprojected button
    // directly to the destination cell so the tilt unwinds on the way back.
    const arrival = list
      ? `translate(${x + width / 2 - viewport.left - card.offsetWidth / 2}px,${y - viewport.top - card.offsetHeight}px) scale(${width / card.offsetWidth},${height / card.offsetHeight})`
      : `translate(${dx}px,${dy}px) ${transform} scale(${width / rect.width},${height / rect.height})`
    if (single) {
      animate(card, [{ transform: arrival, opacity: source?.opacity ?? 0 }, { transform, opacity: 1 }])
      continue
    }
    animate(card, [{
      transform: arrival, translate: 'none',
      opacity: source?.opacity ?? 0, filter: source?.filter ?? 'none', boxShadow: 'none'
    }, { transform, translate: style.translate, opacity: style.opacity, filter: style.filter, boxShadow: style.boxShadow }])
  }

  let paper: HTMLElement | undefined
  if (single) {
    paper = document.createElement('div')
    paper.className = 'transfer-paper'
    host.prepend(paper)
    host.style.background = 'transparent'
    animate(paper, [{ opacity: 0 }, { opacity: 1, offset: .86 }, { opacity: 1 }])
  } else {
    // Open the track's clip into the full archive, including the area behind the panel.
    const right = viewport.right - bounds.right
    const bottom = viewport.bottom - bounds.bottom
    const clipPath = list ? getComputedStyle(track).clipPath : 'inset(0 0 0 0)'
    animate(track, [
      { clipPath: `inset(0 ${right}px ${bottom}px 0)` },
      { clipPath, offset: .84 },
      { clipPath }
    ])
    animate(host, [{ backgroundColor: 'transparent' }, { backgroundColor: 'white', offset: .72 }])
  }
  for (const part of host.querySelectorAll<HTMLElement>('.collection-head, .gallery-info, .gallery-controls, .gallery-zoom')) {
    if (!single && !returning && !part.inert) {
      part.inert = true
      suspended.push(part)
    }
    if (part.matches('.gallery-info')) {
      if (single) {
        slidePanel(part, returning)
        continue
      }
      animate(part, [
        { opacity: 0, transform: 'translateX(100%)' },
        { opacity: 0, transform: 'translateX(100%)', offset: .5 },
        { opacity: 1, transform: 'none' }
      ])
      continue
    }
    if (single) {
      animate(part, [{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1 }])
      continue
    }
    animate(part, [{ opacity: 0 }, { opacity: 0, offset: .68 }, { opacity: getComputedStyle(part).opacity }])
  }
  hidden.forEach(cover => cover.classList.add('in-transit'))
  host.classList.add(returning ? 'returning' : 'gathering')

  function finish() {
    events.abort()
  }
  signal.addEventListener('abort', () => {
    panelSlide?.cancel()
    animations.forEach(animation => animation.cancel())
    if (paper) {
      paper.remove()
      host.style.removeProperty('background')
    }
    hidden.forEach(cover => cover.classList.remove('in-transit'))
    suspended.forEach(part => { part.inert = false })
    host.classList.remove('gathering')
    if (returning) host.remove()
  }, { once: true })

  function exit() {
    if (!returning) {
      // At time zero reverse() seeks to the far end, flashing the entire gallery.
      // Let the route remove the host normally if no frame has played yet.
      if (Number(animations[0].currentTime) <= 0) {
        finish()
        return
      }
      returning = true
      host.classList.replace('gathering', 'returning')
      if (single) slidePanel(el('.gallery-info', host), true)
      animations.forEach(animation => animation.reverse())
    }
    host.inert = true
    host.parentElement!.after(host)
    // Let the first archive interaction take effect without moving a landing target.
    for (const type of ['pointerdown', 'wheel']) {
      document.addEventListener(type, finish, { signal, capture: true })
    }
    return events
  }

  // Restore interactivity immediately when the user switches to the keyboard.
  document.addEventListener('keydown', finish, { signal, capture: true })
  animations[0].onfinish = finish
  window.addEventListener('resize', finish, { signal })
  reduced.addEventListener('change', finish, { signal })
  return { finish, exit, signal }
}
