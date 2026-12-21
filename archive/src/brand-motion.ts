import './brand-motion.css'
import { workTiming } from './panel-motion'

// The title stays in place for layout, copying and screen readers. Measure
// the shaped text before adding the temporary, decorative flip layers.
function flip(title: HTMLElement) {
  const text = title.firstChild
  if (!(text instanceof Text) || !title.offsetWidth || title.querySelector('.brand-wave')) return
  const bounds = title.getBoundingClientRect()
  const wave = document.createElement('span')
  wave.className = 'brand-wave'
  wave.setAttribute('aria-hidden', 'true')
  wave.style.color = getComputedStyle(title).color
  const letters = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('ru', { granularity: 'grapheme' }).segment(text.data), part => part.segment)
    : Array.from(text.data)
  const range = document.createRange()
  let offset = 0
  letters.forEach((letter, index) => {
    range.setStart(text, offset)
    offset += letter.length
    if (letter === ' ') return
    range.setEnd(text, offset)
    const cell = document.createElement('span')
    cell.dataset.letter = letter
    cell.style.left = (range.getBoundingClientRect().left - bounds.left) + 'px'
    cell.style.setProperty('--delay', index * 44 + 'ms')
    wave.append(cell)
  })
  title.append(wave)
  // Remove both layers after the final letter, including on motion cancellation.
  const clear = () => wave.remove()
  Promise.all(wave.getAnimations({ subtree: true }).map(animation => animation.finished)).then(clear, clear)
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)')

// Navigation replaces the title node. Start at its last visible position,
// including when the user turns back during the previous slide.
export function shiftWorkTitle(render: () => void) {
  if (reduced.matches || document.hidden || document.body.classList.contains('keyboard')) return render()
  const title = () => document.querySelector<HTMLElement>('#header .brand')
  const before = title()?.getBoundingClientRect()
  render()
  const next = title()
  if (!before?.width || !next) return
  const after = next.getBoundingClientRect()
  const offset = before.x + before.width / 2 - after.x - after.width / 2
  if (!after.width || Math.abs(offset) < 1) return
  next.animate([{ translate: offset + 'px' }, { translate: 'none' }], workTiming(offset < 0))
}

export function playBrandIntro() {
  const title = document.querySelector<HTMLElement>('#login h1') ?? document.querySelector<HTMLElement>('#header .brand')
  if (title) play(title)
}

function play(title: HTMLElement) {
  if (!document.hidden && !reduced.matches && !title.closest('.entrance.still')) flip(title)
}

export function startBrandMotion() {
  playBrandIntro()
  // The header is rebuilt on navigation. Capture entry on the title itself.
  document.addEventListener('pointerenter', event => {
    const title = event.target
    if (event.pointerType !== 'touch' && title instanceof HTMLElement && title.matches('#login h1, #header .brand')) {
      play(title)
    }
  }, true)
}
