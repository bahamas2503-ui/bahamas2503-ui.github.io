import './grid.css'
import { coverLoaded, coverUrl } from './covers'
import { icon, types } from './ui'
import { CoverTilt } from './tilt'
import type { CatalogEntry as Entry } from './types'

const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(n, limit))
const mod = (n: number, m: number) => ((n % m) + m) % m

// Score each possible row shift by the closest periodic copy, including
// diagonal copies across the wrap. Prefer spacing along the longer axis.
function rowShift(n: number, long: number, short: number) {
  const ideal = Math.max(long, Math.floor(Math.sqrt(n)))
  if (n >= ideal * (short + 1) && short > 2) return ideal
  let best = 0
  let shift = ideal
  const aspect = Math.min(2, long / short)
  for (let step = 1; step <= Math.min(ideal + 1, n / 2); step++) {
    let score = Infinity
    for (let row = 1; row <= Math.ceil(Math.sqrt(n)); row++) {
      const col = step * row % n
      const x = Math.min(col, n - col) / aspect
      score = Math.min(score, Math.max(x, row) + .05 * Math.min(x, row))
    }
    if (score > best) {
      best = score
      shift = step
    }
  }
  return shift
}

function makeCard(entry: Entry, index: number) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'archive-card'
  button.tabIndex = -1
  button.dataset.index = String(index)
  button.dataset.entryId = entry.id
  const text = (className: string, value: string, parent: HTMLElement = button) => {
    const span = document.createElement('span')
    span.className = className
    span.textContent = value
    parent.append(span)
    return span
  }
  const header = text('archive-label', '')
  if (entry.year) text('archive-year', String(entry.year), header)
  const cover = text('archive-cover', '')
  if (entry.cover) {
    const img = document.createElement('img')
    img.alt = ''
    img.draggable = false
    img.decoding = 'async'
    // A cached card can finish loading while detached from the document.
    img.onload = () => coverLoaded(img)
    img.onerror = () => { cover.textContent = entry.title }
    cover.append(img)
  } else cover.textContent = entry.title
  text('archive-title', entry.title)
  updateCardRating(button, entry)
  return button
}

function updateCardRating(button: HTMLButtonElement, entry: Entry) {
  const header = button.querySelector('.archive-label')!
  header.querySelector('.archive-rating')?.remove()
  if (entry.rating) {
    const rating = document.createElement('span')
    rating.className = 'archive-rating'
    rating.textContent = String(entry.rating)
    rating.insertAdjacentHTML('afterbegin', icon('star'))
    header.prepend(rating)
  }
  const ratingLabel = entry.rating && `Оценка ${entry.rating} из 10`
  button.setAttribute('aria-label', [entry.title, types[entry.type], entry.year, ratingLabel].filter(Boolean).join(', '))
}

type Drag = {
  id: number, x: number, y: number, time: number, vx: number, vy: number,
  pendingX: number, pendingY: number, frame: number,
}

export class Grid {
  private host: HTMLElement
  private guides = document.createElement('div')
  private originX = 0
  private originY = 0
  private layer = document.createElement('div')
  private observer = new ResizeObserver(() => this.layout())
  private events = new AbortController()
  private entries: Entry[] = []
  private mounted = new Map<string, HTMLButtonElement>()
  private excluded = new Set<string>()
  private selectedId?: string
  private centeredId?: string
  private painted = ''
  private skippingCovers = false
  private positions: number[] = []
  private spare: HTMLButtonElement[] = []
  private width = 0
  private height = 0
  private pitch = 1
  private cols = 1
  private rows = 1
  private sparse = false
  private stride = 1
  private x = 0
  private y = 0
  private tilt = new CoverTilt()
  private drag?: Drag
  private moving = false
  private frame = 0
  private dx = 0
  private dy = 0
  private decay = 0
  private lastTime = 0
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(host: HTMLElement, onOpen: (entry: Entry) => void) {
    this.host = host
    host.classList.add('archive-grid')
    this.layer.className = 'archive-plane'
    this.guides.className = 'archive-guides'
    host.append(this.guides, this.layer)
    const options = { signal: this.events.signal }
    const clearTilt = () => this.tilt.reset()
    host.addEventListener('pointerout', () => this.tilt.leave(), options)
    window.addEventListener('blur', clearTilt, options)
    this.reduced.addEventListener('change', clearTilt, options)
    host.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || this.drag) return
      this.stop()
      this.moving = false
      this.drag = {
        id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, vx: 0, vy: 0,
        pendingX: 0, pendingY: 0, frame: 0,
      }
      const target = e.target as HTMLElement
      target.setPointerCapture(e.pointerId)
    }, options)
    host.addEventListener('pointermove', e => {
      const d = this.drag
      if (!d) {
        if (e.pointerType === 'mouse' && !e.buttons && !this.frame && !this.reduced.matches) {
          this.tilt.follow(e)
        }
        return
      }
      if (d.id !== e.pointerId) return
      const x = e.clientX - d.x
      const y = e.clientY - d.y
      if (!this.moving) {
        if (Math.hypot(x, y) < 6) return
        this.moving = true
        host.setPointerCapture(e.pointerId)
        host.classList.add('archive-dragging')
      }
      const dt = Math.max(8, e.timeStamp - d.time)
      const weight = 1 - Math.exp(-dt / 28)
      d.vx += (x / dt - d.vx) * weight
      d.vy += (y / dt - d.vy) * weight
      d.x = e.clientX
      d.y = e.clientY
      d.time = e.timeStamp
      d.pendingX += x
      d.pendingY += y
      if (!d.frame) d.frame = requestAnimationFrame(() => this.flushDrag(d))
    }, options)
    const release = (e: PointerEvent) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      // Release can arrive before the display has painted the last pointer move.
      if (d.frame) {
        cancelAnimationFrame(d.frame)
        this.flushDrag(d)
      }
      this.drag = undefined
      host.classList.remove('archive-dragging')
      if (this.moving && e.type === 'pointerup' && !this.reduced.matches) {
        const gain = 240 * Math.exp(-(e.timeStamp - d.time) / 55)
        this.glide(clamp(d.vx, 4) * gain, clamp(d.vy, 4) * gain, 240)
      }
    }
    host.addEventListener('pointerup', release, options)
    host.addEventListener('pointercancel', release, options)
    host.addEventListener('wheel', e => {
      if (e.ctrlKey) return
      e.preventDefault()
      if (this.drag) return
      this.tilt.reset()
      const unit = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? this.height : 1
      const swap = e.shiftKey && !e.deltaX
      const x = -(swap ? e.deltaY : e.deltaX) * unit
      const y = swap ? 0 : -e.deltaY * unit
      if (this.centeredId !== undefined) this.stop()
      if (this.reduced.matches) this.pan(x, y)
      else this.glide(x, y, 52)
    }, { ...options, passive: false })
    host.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.repeat) {
        e.preventDefault()
        return
      }
      const steps: Record<string, number[]> = {
        ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
      }
      const step = steps[e.key]
      if (!step || e.metaKey || e.ctrlKey || e.altKey) return
      e.preventDefault()
      this.stop()
      const source = e.target as HTMLElement
      const x = Number(source.dataset.x) - step[0]
      const y = Number(source.dataset.y) - step[1]
      const target = this.mounted.get(x + ',' + y)
      if (!target) return
      const box = target.getBoundingClientRect()
      const hostBox = this.host.getBoundingClientRect()
      this.pan(hostBox.left + (this.width - box.width) / 2 - box.left,
        hostBox.top + (this.height - box.height) / 2 - box.top)
      target.focus({ preventScroll: true })
    }, options)
    host.addEventListener('click', e => {
      const target = (e.target as Element).closest<HTMLButtonElement>('.archive-card')
      if (!target || (e.detail && this.moving)) return
      this.stop()
      onOpen(this.entries[Number(target.dataset.index)])
    }, options)
    this.observer.observe(host)
  }

  setEntries(entries: Entry[], reset = true) {
    this.stop()
    if (reset) this.x = this.y = 0
    this.entries = entries
    this.mounted.clear()
    this.spare = []
    this.layer.replaceChildren()
    this.layout()
  }

  updateRating(entry: Entry) {
    for (const card of [...this.mounted.values(), ...this.spare]) {
      if (card.dataset.entryId === entry.id) updateCardRating(card, entry)
    }
  }

  setHighlights(excluded: ReadonlySet<string>, selectedId?: string) {
    if (this.centeredId !== undefined && this.centeredId !== selectedId) this.stop()
    this.excluded = new Set(excluded)
    this.selectedId = selectedId
    for (const card of this.mounted.values()) this.highlight(card)
  }

  private highlight(card: HTMLButtonElement) {
    const entry = this.entries[Number(card.dataset.index)]
    const selected = entry.id === this.selectedId
    card.classList.toggle('is-muted', !selected && this.excluded.has(entry.type))
    card.classList.toggle('is-selected', selected)
    card.setAttribute('aria-current', String(selected))
  }

  centerOn(id: string, focusFrom?: HTMLElement) {
    const index = this.entries.findIndex(entry => entry.id === id)
    if (index < 0) return
    this.stop()
    this.centeredId = id
    if (!this.width || !this.height) return
    const [x, y] = this.destination(index)
    const dx = x - this.x
    const dy = y - this.y
    const distance = Math.hypot(dx, dy)
    const focusResult = () => {
      if (focusFrom && document.activeElement === focusFrom) {
        this.layer.querySelector<HTMLButtonElement>('.is-selected[tabindex="0"]')?.focus({ preventScroll: true })
      }
    }
    if (this.reduced.matches || distance < 1) {
      this.pan(dx, dy)
      focusResult()
      return
    }
    // For distant search results animate only the last two cells, keeping
    // the direction and easing without mounting the intervening rows.
    const travel = Math.min(distance, 2 * this.pitch)
    const duration = Math.min(480, 260 + travel * .25)
    const start = performance.now()
    this.host.classList.add('archive-gliding')
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / duration)
      const remaining = (1 - t) ** 3 * (travel / distance)
      this.pan(x - dx * remaining - this.x, y - dy * remaining - this.y)
      if (t < 1) this.frame = requestAnimationFrame(step)
      else {
        this.frame = 0
        this.host.classList.remove('archive-gliding')
        focusResult()
      }
    }
    this.frame = requestAnimationFrame(step)
  }

  private destination(index: number): [number, number] {
    const p = this.pitch
    if (this.sparse) {
      const cell = this.positions.indexOf(index)
      return [((this.cols - 1) / 2 - cell % this.cols) * p,
        ((this.rows - 1) / 2 - Math.floor(cell / this.cols)) * p]
    }
    const ox = this.cols % 2 ? 0 : .5
    const oy = this.rows % 2 ? 0 : .5
    const x = ox - this.x / p
    const y = oy - this.y / p
    const landscape = this.width >= this.height
    const [u, v] = landscape ? [x, y] : [y, x]
    // On each row, copies are exactly n columns apart. Once the row
    // distance alone exceeds our best distance, no further copy can win.
    const n = this.entries.length
    let best = Infinity
    let col = 0
    let row = 0
    for (let d = 0; d <= best + .5; d++) {
      for (const r of d ? [Math.round(v) - d, Math.round(v) + d] : [Math.round(v)]) {
        const residue = mod(index - this.stride * r, n)
        const c = residue + n * Math.round((u - residue) / n)
        const distance = Math.hypot(c - u, r - v)
        if (distance < best) {
          best = distance
          col = c
          row = r
        }
      }
    }
    return [(ox - (landscape ? col : row)) * p, (oy - (landscape ? row : col)) * p]
  }

  destroy() {
    this.stop()
    this.events.abort()
    this.observer.disconnect()
    this.guides.remove()
    this.layer.remove()
    this.host.classList.remove('archive-grid', 'archive-dragging')
  }

  private flushDrag(d: Drag) {
    this.pan(d.pendingX, d.pendingY)
    d.frame = d.pendingX = d.pendingY = 0
  }

  stop() {
    if (this.drag) {
      cancelAnimationFrame(this.drag.frame)
      this.drag = undefined
      this.host.classList.remove('archive-dragging')
    }
    this.tilt.reset()
    this.centeredId = undefined
    // A user can interrupt a high-speed wheel glide at any point.
    if (this.skippingCovers) this.pan(0, 0)
    cancelAnimationFrame(this.frame)
    this.frame = this.dx = this.dy = 0
    this.host.classList.remove('archive-gliding')
  }

  private glide(x: number, y: number, decay: number) {
    if (this.decay !== decay) this.stop()
    this.decay = decay
    this.dx += x
    this.dy += y
    if (this.frame) return
    this.host.classList.add('archive-gliding')
    this.lastTime = performance.now()
    const step = (now: number) => {
      // After a slow frame, spread the remaining displacement across future frames.
      const elapsed = Math.min(32, Math.max(0, now - this.lastTime))
      this.lastTime = now
      const remaining = Math.exp(-elapsed / decay)
      if (Math.hypot(this.dx, this.dy) * remaining <= .3) {
        this.pan(this.dx, this.dy)
        this.stop()
        return
      }
      const dx = this.dx * (1 - remaining)
      const dy = this.dy * (1 - remaining)
      this.pan(dx, dy, Math.hypot(dx, dy) > this.pitch * 1.5)
      this.dx *= remaining
      this.dy *= remaining
      this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  private layout() {
    this.tilt.reset()
    const w = this.width = this.host.clientWidth
    const h = this.height = this.host.clientHeight
    if (!w || !h) return
    this.painted = ''
    const n = this.entries.length
    let pitch = Math.round(Math.max(166, Math.min(w / 6.2, h), Math.sqrt(w * h / 27)))
    // Keep two full columns across a portrait phone.
    if (w <= 480) pitch = Math.round(Math.max(174, w / 2))
    // Limit the number of cells even in unusually long, narrow windows.
    while (Math.ceil(w / pitch) * Math.ceil(h / pitch) > 36) pitch = Math.ceil(pitch * 1.02)
    this.x *= pitch / this.pitch
    this.y *= pitch / this.pitch
    this.pitch = pitch
    this.host.style.setProperty('--pitch', pitch + 'px')
    this.layer.style.setProperty('--label-size', Math.min(12, Math.max(11, pitch / (w <= 480 ? 16 : 20))) + 'px')
    const across = Math.ceil(w / pitch)
    const down = Math.ceil(h / pitch)
    const cols = Math.max(1, Math.round(w / pitch))
    let rows = Math.max(1, Math.round(h / pitch))
    // The top and bottom can both show part of an extra poster.
    if (h / pitch - rows > .35 && (rows + 2) * cols > n) rows++
    const visibleRows = rows + (h / pitch - rows > .35 ? 2 : 0)
    const sparse = n < Math.max(4, across * down)
    if (sparse !== this.sparse) this.x = this.y = 0
    this.sparse = sparse
    if (sparse) {
      this.cols = Math.min(across, Math.max(Math.ceil(n / down), Math.round(Math.sqrt(n * w / h)), 1), Math.max(n, 1))
      this.rows = Math.ceil(n / this.cols)
      // Fill the middle first so the most recent entry is always in view.
      const distance = (i: number) => Math.hypot(
        i % this.cols - (this.cols - 1) / 2,
        Math.floor(i / this.cols) - (this.rows - 1) / 2,
      )
      this.positions = []
      Array.from({ length: this.cols * this.rows }, (_, i) => i)
        .sort((a, b) => distance(a) - distance(b))
        .forEach((cell, index) => { this.positions[cell] = index })
    } else {
      this.cols = cols
      this.rows = rows
      const line = w >= h ? cols : visibleRows
      const lines = w >= h ? visibleRows : cols
      this.stride = rowShift(n, Math.max(across, down), Math.min(across, down))
      // If the opening viewport fills the archive, tile its exact rectangle.
      if (lines >= 2 && (this.stride < line || this.stride * (lines - 1) + line > n)) {
        this.stride = line
      }
    }
    // Keep the outer titles within the viewport without resizing covers or cells.
    const available = w - (this.cols - 1) * pitch - 12
    this.layer.style.setProperty('--title-width', Math.max(.46 * pitch, available) + 'px')
    if (this.centeredId !== undefined) {
      const id = this.centeredId
      const index = this.entries.findIndex(entry => entry.id === id)
      this.stop()
      if (index >= 0) {
        this.centeredId = id
        const [x, y] = this.destination(index)
        this.x = x
        this.y = y
      }
    }
    this.pan(0, 0)
  }

  private pan(dx: number, dy: number, skipCovers = false) {
    this.skippingCovers = skipCovers
    const p = this.pitch
    this.x += dx
    this.y += dy
    if (this.sparse) {
      this.x = clamp(this.x, Math.max(0, (this.cols - 1) * p / 2))
      this.y = clamp(this.y, Math.max(0, (this.rows - 1) * p / 2))
    }
    const left = this.width / 2 + this.x - (this.cols % 2 ? 0 : p / 2)
    const top = this.height / 2 + this.y - (this.rows % 2 ? 0 : p / 2)
    // The repeating lines can wrap every pitch. The card layer travels continuously:
    // existing covers keep their coordinates when a new row comes into view.
    const cx = Math.round(-left / p)
    const cy = Math.round(-top / p)
    this.guides.style.transform = 'translate3d(' + (left + cx * p) + 'px,' + (top + cy * p) + 'px,0)'
    // Rebase occasionally to keep subpixel precision in very long sessions.
    const rebase = Math.abs(cx - this.originX) * p > 16384 || Math.abs(cy - this.originY) * p > 16384
    if (rebase || !this.painted) {
      this.originX = cx
      this.originY = cy
    }
    this.layer.style.transform = `translate3d(${left + this.originX * p}px,${top + this.originY * p}px,0)`
    // Only reconcile the overscan window on cell boundaries.
    const right = Math.round((this.width - left) / p)
    const bottom = Math.round((this.height - top) / p)
    // Keep neighbours mounted for arrow keys. Fetch one extra strip only
    // on the leading edge, ignoring minor drift on the other axis.
    const aheadX = this.centeredId !== undefined || Math.abs(dx) < Math.abs(dy) * .25 ? 0 : -Math.sign(dx)
    const aheadY = this.centeredId !== undefined || Math.abs(dy) < Math.abs(dx) * .25 ? 0 : -Math.sign(dy)
    const windowKey = [cx, cy, right, bottom, aheadX, aheadY, skipCovers,
      Math.round((this.width / 2 - left) / p), Math.round((this.height / 2 - top) / p)].join()
    if (!this.entries.length || this.painted === windowKey) return
    const reposition = rebase || !this.painted
    this.painted = windowKey
    const keep = new Set<string>()
    let nearest: HTMLButtonElement | undefined
    let best = Infinity
    for (let y = cy - 1; y <= bottom + 1; y++) {
      for (let x = cx - 1; x <= right + 1; x++) {
        const index = this.indexAt(x, y)
        if (index < 0 || index >= this.entries.length) continue
        const key = x + ',' + y
        keep.add(key)
        let card = this.mounted.get(key)
        if (card && Number(card.dataset.index) !== index) {
          card.remove()
          card = undefined
        }
        const place = !card || reposition
        if (!card) {
          const i = this.spare.findIndex(el => Number(el.dataset.index) === index)
          card = i < 0 ? makeCard(this.entries[index], index) : this.spare.splice(i, 1)[0]
          card.dataset.x = String(x)
          card.dataset.y = String(y)
          this.highlight(card)
          this.mounted.set(key, card)
          this.layer.append(card)
        }
        const visible = x >= cx && x <= right && y >= cy && y <= bottom
        if (!skipCovers && (visible ||
            (x >= cx + aheadX && x <= right + aheadX && y >= cy + aheadY && y <= bottom + aheadY))) {
          const img = card.querySelector<HTMLImageElement>('img:not([src])')
          if (img) {
            img.fetchPriority = visible ? 'auto' : 'low'
            img.src = coverUrl(this.entries[index].cover, 320)
          }
        }
        if (place) {
          card.style.left = (x - this.originX) * p + 'px'
          card.style.top = (y - this.originY) * p + 'px'
        }
        const distance = Math.hypot(left + x * p - this.width / 2, top + y * p - this.height / 2)
        if (distance < best) {
          best = distance
          nearest = card
        }
      }
    }
    if (nearest && nearest.tabIndex !== 0) {
      const current = this.layer.querySelector<HTMLButtonElement>('[tabindex="0"]')
      if (current) current.tabIndex = -1
      nearest.tabIndex = 0
    }
    for (const [key, card] of this.mounted) {
      if (keep.has(key)) continue
      card.tabIndex = -1
      card.remove()
      this.mounted.delete(key)
      this.spare.push(card)
    }
    // Drop outstanding requests as well as DOM references on eviction.
    for (const card of this.spare.splice(0, Math.max(0, this.spare.length - 72))) {
      card.querySelector('img')?.removeAttribute('src')
    }
  }

  private indexAt(x: number, y: number) {
    if (!this.sparse) {
      const offset = this.width >= this.height ? x + this.stride * y : y + this.stride * x
      return mod(offset, this.entries.length)
    }
    const col = x + Math.floor((this.cols - 1) / 2)
    const row = y + Math.floor((this.rows - 1) / 2)
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return -1
    return this.positions[row * this.cols + col]
  }
}
