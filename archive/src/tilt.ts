type Axis = { position: number, speed: number, target: number }
type Motion = { x: Axis, y: Axis, depth: number }

const axis = (): Axis => ({ position: 0, speed: 0, target: 0 })

// Exact critically damped spring step. Keep velocity when the pointer changes direction.
function advance(axis: Axis, frequency: number, seconds: number) {
  const offset = axis.position - axis.target
  const slope = axis.speed + frequency * offset
  const decay = Math.exp(-frequency * seconds)
  axis.position = axis.target + (offset + slope * seconds) * decay
  axis.speed = (axis.speed - slope * frequency * seconds) * decay
  if (Math.abs(axis.position - axis.target) < .002 && Math.abs(axis.speed) < .04) {
    axis.position = axis.target
    axis.speed = 0
    return true
  }
  return false
}

export class CoverTilt {
  private active?: HTMLElement
  private motions = new Map<HTMLElement, Motion>()
  private frame = 0
  private lastTime = 0

  follow(event: PointerEvent) {
    const card = (event.target as Element).closest<HTMLButtonElement>('.archive-card')
    if (!card) return
    const cover = card.querySelector<HTMLElement>('.archive-cover')!
    // Measure the stable hit area, never the rotating face.
    const rect = card.getBoundingClientRect()
    if (this.active !== cover) {
      this.leave()
      this.active = cover
    }
    const motion = this.motions.get(cover) ?? { x: axis(), y: axis(), depth: rect.height * 2.8 }
    motion.x.target = (event.clientX - rect.left) / rect.width * 2 - 1
    motion.y.target = (event.clientY - rect.top) / rect.height * 2 - 1
    this.motions.set(cover, motion)
    this.start()
  }

  leave() {
    if (!this.active) return
    const motion = this.motions.get(this.active)!
    motion.x.target = motion.y.target = 0
    this.active = undefined
    this.start()
  }

  reset() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.active = undefined
    for (const cover of this.motions.keys()) cover.style.removeProperty('transform')
    this.motions.clear()
  }

  private start() {
    if (this.frame) return
    this.lastTime = performance.now()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    const seconds = Math.max(0, now - this.lastTime) / 1000
    this.lastTime = now
    let moving = false
    for (const [cover, motion] of this.motions) {
      const rate = cover === this.active ? 24 : 17
      const doneX = advance(motion.x, rate, seconds)
      const doneY = advance(motion.y, rate, seconds)
      if (doneX && doneY && cover !== this.active) {
        cover.style.removeProperty('transform')
        this.motions.delete(cover)
        continue
      }
      const x = motion.x.position
      const y = motion.y.position
      cover.style.transform = `perspective(${motion.depth}px) rotateX(${-9 * y}deg) rotateY(${12 * x}deg)`
      moving ||= !doneX || !doneY
    }
    this.frame = moving ? requestAnimationFrame(this.tick) : 0
  }
}
