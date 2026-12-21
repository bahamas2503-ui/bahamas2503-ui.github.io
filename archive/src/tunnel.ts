import './tunnel.css'
import { el } from './ui'
import { createTunnelRenderer } from './tunnel-renderer'

const cruise = .58
const boost = 4.8

export function mountTunnel(root: HTMLElement) {
  const view = el('.tunnel', root)
  const canvas = el<HTMLCanvasElement>('canvas', view)
  const toggle = el<HTMLButtonElement>('.tunnel-toggle', root)
  const renderer = createTunnelRenderer(canvas)
  if (!renderer) {
    toggle.hidden = true
    view.classList.add('fallback')
    return () => {}
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  const { signal } = events
  let paused = reduced.matches
  let pressed = false
  let speed = cruise
  let distance = .43
  let frame = 0, last = 0

  const advance = (now: number) => {
    const dt = last ? Math.min((now - last) / 1000, .05) : 0
    last = now
    speed += ((pressed ? boost : cruise) - speed) * (1 - Math.exp(-7 * dt))
    // 168 rings repeat seamlessly (parity, 7-cell gaps and atlas cycle).
    distance = (distance + speed * dt) % 168
    renderer.draw(distance)
    frame = requestAnimationFrame(advance)
  }

  function release() {
    pressed = false
    view.classList.remove('boost')
  }

  function sync() {
    release()
    cancelAnimationFrame(frame)
    last = 0
    speed = cruise
    const label = paused ? 'Включить движение' : 'Остановить движение'
    toggle.title = label
    toggle.setAttribute('aria-label', label)
    root.classList.toggle('still', paused)
    if (!paused && !document.hidden) frame = requestAnimationFrame(advance)
  }

  renderer.resize()
  sync()
  const observer = new ResizeObserver(renderer.resize)
  observer.observe(view)
  toggle.addEventListener('click', () => { paused = !paused; sync() }, { signal })
  reduced.addEventListener('change', () => { paused = reduced.matches; sync() }, { signal })
  document.addEventListener('visibilitychange', sync, { signal })
  view.addEventListener('pointerdown', e => {
    if (paused || e.button !== 0 || !e.isPrimary) return
    pressed = true
    view.classList.add('boost')
  }, { signal })
  view.addEventListener('pointerleave', () => {
    release()
    view.classList.remove('pointing')
  }, { signal })
  window.addEventListener('blur', release, { signal })
  window.addEventListener('pointerup', release, { signal })
  window.addEventListener('pointercancel', release, { signal })
  function fallback() {
    dispose()
    toggle.hidden = true
    view.classList.remove('pointing')
    view.classList.add('fallback')
  }
  canvas.addEventListener('webglcontextlost', fallback, { signal })
  canvas.addEventListener('error', fallback, { signal })
  const dispose = () => {
    if (signal.aborted) return
    events.abort()
    observer.disconnect()
    renderer.dispose()
    cancelAnimationFrame(frame)
  }
  return dispose
}
