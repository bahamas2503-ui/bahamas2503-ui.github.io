// Keep natural row heights in short lists. For long lists the inner track
// provides full scroll travel while only visible rows and focus stay mounted.
export function virtualList<T extends HTMLElement>(host: HTMLElement, height: number, scroller = host) {
  let track: HTMLElement | undefined
  let count = 0
  let render: (index: number) => T
  let pinned = -1
  const rows = new Map<number, T>()
  const observer = new ResizeObserver(draw)

  function draw() {
    if (!track) return
    const top = scroller.getBoundingClientRect().top - track.getBoundingClientRect().top
    const first = Math.max(0, Math.floor(top / height) - 6)
    const end = Math.min(count, Math.ceil((top + scroller.clientHeight) / height) + 6)
    const needed = new Set<number>()
    for (let i = first; i < end; i++) needed.add(i)
    if (pinned >= 0) needed.add(pinned)
    for (const [i, node] of rows) {
      if (node === document.activeElement) needed.add(i)
      if (!needed.has(i)) {
        rows.delete(i)
        node.remove()
      }
    }
    // Insert around retained nodes so scrolling does not blur a focused button.
    let next: T | null = null
    for (const i of [...needed].sort((a, b) => b - a)) {
      let node = rows.get(i)
      if (!node) {
        node = render(i)
        node.style.top = i * height + 'px'
        node.style.height = height + 'px'
        track.insertBefore(node, next)
        rows.set(i, node)
      }
      next = node
    }
  }

  function clear() {
    observer.disconnect()
    scroller.removeEventListener('scroll', draw)
    rows.clear()
    pinned = -1
    track = undefined
    count = 0
    host.replaceChildren()
    scroller.scrollTop = 0
  }

  function reset(length: number, create: (index: number) => T) {
    clear()
    count = length
    render = create
    if (count <= 80) {
      for (let i = 0; i < count; i++) host.append(render(i))
      return
    }
    track = document.createElement('div')
    track.className = 'virtual-track'
    track.style.height = count * height + 'px'
    host.append(track)
    draw()
    scroller.addEventListener('scroll', draw, { passive: true })
    observer.observe(scroller)
  }

  function reveal(index: number) {
    let node: T
    if (count <= 80) node = host.children[index] as T
    else {
      pinned = index
      draw()
      node = rows.get(index)!
    }
    // WebKit can truncate scrollTop while row boundaries are fractional.
    const rect = node.getBoundingClientRect()
    const top = rect.top - scroller.getBoundingClientRect().top - scroller.clientTop
    const bottom = top + rect.height - scroller.clientHeight
    if (top < 0) scroller.scrollTop += Math.floor(top)
    else if (bottom > 0) scroller.scrollTop += Math.ceil(bottom)
    if (count > 80) draw()
    return node
  }
  return { clear, reset, reveal }
}
