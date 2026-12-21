const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let outgoing: HTMLElement | undefined
let styles: CSSStyleSheet | undefined

// Share the drawer timing with CSS transitions on the poster and title.
export function workTiming(exiting: boolean) {
  const style = getComputedStyle(document.documentElement)
  // The CSS minifier can turn 270ms into .27s. WAAPI always takes ms.
  const time = style.getPropertyValue(exiting ? '--work-exit' : '--work-enter').trim()
  return {
    duration: parseFloat(time) * (time.endsWith('ms') ? 1 : 1000),
    easing: style.getPropertyValue('--ease-out').trim()
  }
}

function clearExit() {
  outgoing?.remove()
  outgoing = undefined
}

// Navigation and native dialog close must release focus synchronously. A short-lived,
// inert shadow tree keeps the outgoing controls and their IDs out of the active page.
export function slideOut(panel: HTMLElement | null) {
  if (!panel || reduced.matches || document.hidden || !panel.isConnected) return
  if (document.body.classList.contains('keyboard')) return
  try {
    animateSnapshot(panel)
  } catch {
    // Older engines may lack constructed stylesheets or access to a stylesheet.
    // Motion is optional and must never prevent navigation.
    clearExit()
  }
}

function animateSnapshot(panel: HTMLElement) {
  const share = panel.matches('.share-layout')
  const filter = panel.id === 'filters'
  const anchor = share ? panel.querySelector<HTMLElement>('.panel-head')! : panel
  const rect = panel.getBoundingClientRect()
  const { left, width } = anchor.getBoundingClientRect()
  if (!width || left >= innerWidth) return
  clearExit()
  const layer = document.createElement('div')
  layer.inert = true
  layer.className = 'panel-exit'
  const root = layer.attachShadow({ mode: 'closed' })
  // All app styles are same-origin. Reuse one parsed copy across transitions.
  if (!styles) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync([...document.styleSheets].filter(sheet =>
      !sheet.href || new URL(sheet.href).origin === location.origin
    ).flatMap(sheet =>
      [...sheet.cssRules].map(rule => rule.cssText)
    ).join('\n') + '\n * { animation: none !important; transition: none !important }')
    styles = sheet
  }
  root.adoptedStyleSheets = [styles]
  const frame = document.createElement('div')
  Object.assign(frame.style, {
    position: 'absolute', top: rect.top + 'px', left: left + 'px',
    width: width + 'px', height: rect.height + 'px', background: 'white',
    opacity: getComputedStyle(anchor).opacity
  })
  const copy = panel.cloneNode(true) as HTMLElement
  copy.removeAttribute('autofocus')
  copy.querySelectorAll('[autofocus]').forEach(node => node.removeAttribute('autofocus'))
  copy.querySelectorAll('dialog').forEach(node => node.removeAttribute('open'))
  if (panel.matches('.gallery-info')) {
    frame.className = panel.parentElement!.className
    frame.style.display = 'block'
    frame.style.inset = rect.top + 'px auto auto ' + left + 'px'
  }
  if (share && matchMedia('(min-width: 750px)').matches) {
    copy.querySelector<HTMLElement>('#sample')!.hidden = true
    copy.style.gridTemplateColumns = '0 100%'
  }
  Object.assign(copy.style, { position: 'static', width: '100%', height: '100%', margin: '0' })
  frame.append(copy)
  root.append(frame)
  if (panel instanceof HTMLDialogElement) {
    const dim = Number(getComputedStyle(panel, '::backdrop').opacity)
    layer.style.background = 'rgb(0 0 0 / ' + .24 * dim + ')'
  }
  outgoing = layer
  document.body.append(layer)
  const scrollables = '.panel-scroll, .panel-foot, .gallery-reading, textarea, #sample'
  const originals = panel.querySelectorAll(scrollables)
  copy.querySelectorAll(scrollables).forEach((node, i) => { node.scrollTop = originals[i].scrollTop })
  const slide = panel.matches('#notes-panel, .gallery-info') ? workTiming(true)
    : { duration: filter ? 145 : 240, easing: 'cubic-bezier(.23,1,.32,1)' }
  const timing = { ...slide, fill: 'forwards' as const }
  const transform = filter ? 'translateY(-6px)' : 'translateX(100%)'
  frame.animate([{ transform: 'none' }, { transform }], timing)
  const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: timing.duration })
  fade.onfinish = fade.oncancel = () => { if (outgoing === layer) clearExit() }
}

document.addEventListener('beforetoggle', event => {
  const panel = event.target
  if (!(panel instanceof HTMLDialogElement) || !panel.matches('.side-panel')) return
  if ((event as ToggleEvent).newState === 'closed') slideOut(panel)
  else clearExit()
}, true)

// A pointer immediately after a keyboard open restores the normal CSS duration.
// Settle any still-current entrances before hit targets can move under the pointer.
document.addEventListener('pointerdown', () => {
  if (!document.body.classList.contains('keyboard')) return
  document.body.classList.remove('keyboard')
  for (const animation of document.getAnimations()) {
    if (animation instanceof CSSAnimation && ['drawer-in', 'edit-in', 'filter-in', 'dim-in'].includes(animation.animationName)) {
      animation.finish()
    }
  }
}, true)

for (const type of ['pointerdown', 'keydown', 'visibilitychange']) {
  document.addEventListener(type, clearExit, true)
}
window.addEventListener('resize', clearExit)
reduced.addEventListener('change', clearExit)
