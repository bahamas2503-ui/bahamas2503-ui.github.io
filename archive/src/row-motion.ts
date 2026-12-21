type Offset = {
  x: number
  y: number
  vx: number
  vy: number
  toX: number
  toY: number
}

export function rowMotion(reduced: MediaQueryList) {
  const offsets = new Map<HTMLElement, Offset>()
  let frame = 0, last = 0, rate = 0

  function step(now: number) {
    const dt = Math.max(0, Math.min((now - last) / 1000, .05))
    last = now
    const decay = Math.exp(-rate * dt)
    let moving = false
    for (const [card, offset] of offsets) {
      if (!card.isConnected) {
        offsets.delete(card)
        continue
      }
      const { x, y, vx, vy, toX, toY } = offset
      if (x === toX && y === toY && !vx && !vy) continue
      const dx = x - toX, dy = y - toY
      const sx = vx + rate * dx, sy = vy + rate * dy
      if (reduced.matches || (Math.abs(dx) + Math.abs(dy) < .05 && Math.abs(vx) + Math.abs(vy) < 1)) {
        offset.x = toX
        offset.y = toY
        offset.vx = offset.vy = 0
        if (!toX && !toY) offsets.delete(card)
      } else {
        offset.x = toX + (dx + sx * dt) * decay
        offset.y = toY + (dy + sy * dt) * decay
        offset.vx = (vx - rate * sx * dt) * decay
        offset.vy = (vy - rate * sy * dt) * decay
        moving = true
      }
      card.style.translate = offset.x || offset.y ? `${offset.x}px ${offset.y}px` : ''
    }
    frame = moving ? requestAnimationFrame(step) : 0
  }

  function move(card: HTMLElement, x: number, y: number, returning: boolean) {
    let offset = offsets.get(card)
    if (!offset) {
      if (!x && !y) return
      offset = { x: 0, y: 0, vx: 0, vy: 0, toX: 0, toY: 0 }
      offsets.set(card, offset)
    }
    rate = returning ? 12 : 20
    if (offset.toX === x && offset.toY === y) return
    offset.toX = x
    offset.toY = y
    if (reduced.matches) {
      card.style.translate = x || y ? `${x}px ${y}px` : ''
      offset.x = x
      offset.y = y
      offset.vx = offset.vy = 0
      if (!x && !y) offsets.delete(card)
    } else if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(step)
    }
  }

  function reset(keepPosition = false) {
    cancelAnimationFrame(frame)
    frame = 0
    if (!keepPosition) {
      for (const card of offsets.keys()) card.style.translate = ''
    }
    offsets.clear()
  }

  return { move, reset }
}
