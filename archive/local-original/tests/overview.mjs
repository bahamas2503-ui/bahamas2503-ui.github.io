import { strict as assert } from 'node:assert'
import { chromium, webkit } from 'playwright'
import { mkdirSync, mkdtempSync, symlinkSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { createArchiveServer } from '../server/index.mjs'
import { archive } from '../server/archive.mjs'

const dir = mkdtempSync(join(tmpdir(), 'archive-overview-'))
mkdirSync('output/playwright', { recursive: true })
for (const name of ['seed.json','covers']) symlinkSync(realpathSync('data/' + name), join(dir, name))
const db = archive(dir)
await db.importSeed()
const entries = db.list()
db.close()
const server = createArchiveServer({ directory: dir })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
p.setDefaultTimeout(7500)
const errors = []
p.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
const click = selector => p.click(selector)
const shot = name => p.screenshot({path:'output/playwright/overview-' + name + '.png'})
const rows = p.locator('.gallery-list button')
const current = '.gallery-card[aria-current=true]'
const list = '.gallery-mode [data-mode=list]'
const gallery = '.gallery-mode [data-mode=gallery]'
const exit = p.getByRole('button', { name: 'Закрыть галерею и вернуться в архив' })
async function checkExit() {
  const box = await exit.boundingBox()
  const mode = await p.locator('.gallery-mode').boundingBox()
  const title = await p.locator('.collection-title').boundingBox()
  assert(box && box.width >= 44 && box.height >= 44 && box.x + box.width <= p.viewportSize().width)
  assert(title.x + title.width <= mode.x && mode.x + mode.width < box.x)
  assert(Math.abs(mode.y + mode.height / 2 - box.y - box.height / 2) <= 1)
}
const save = '#edit-panel [type=submit]'
async function checkSelection(item) {
  await p.waitForSelector(current + '[data-entry-id="' + item.id + '"]')
  if (await p.isVisible('.gallery-list')) {
    assert.equal(await p.getAttribute('.gallery-list [aria-current=true]', 'data-entry-id'), item.id)
    assert(!await p.isVisible('.gallery-reading'))
    assert(!await p.isVisible('.gallery-open'))
  } else {
    assert.equal(await p.textContent('.gallery-reading > h2'), item.title)
  }
}
async function panelFits() {
  assert(await p.locator('#edit-panel .panel-scroll').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  if (p.viewportSize().width < 750) {
    const thumbnail = await p.locator('#chosen img').boundingBox()
    assert(thumbnail && thumbnail.height >= 65 && thumbnail.width >= 44)
    assert.equal(await p.getAttribute('#chosen img', 'src'), await p.getAttribute(current + ' img', 'src'))
  }
  const rect = await p.locator(save).boundingBox()
  assert(rect && rect.y > 0 && rect.y + rect.height <= p.viewportSize().height)
}
try {
  await p.route('**/api/covers?*', route => route.fulfill({ json: [] }))
  await p.goto(host)
  await p.fill('#login input', randomUUID())
  await click('#login button')
  await click('#collections')
  await click('#show-filter')
  await p.waitForSelector('.gallery')
  await p.waitForSelector('.gathering', {state:'detached'})
  await click('.gallery-next')
  await click(list)
  await p.waitForSelector('.gallery.is-list')
  await p.waitForTimeout(1000)
  assert.deepEqual(await rows.evaluateAll(items => items.map(e=>e.dataset.entryId)), entries.map(e=>e.id))
  assert.equal(await p.textContent('.gallery-count'), String(entries.length))
  await checkSelection(entries[1])
  assert(await p.locator('.gallery-info .gallery-list').isVisible())
  const pane = await p.locator('.gallery-list').boundingBox()
  const stage = await p.locator('.gallery-track').boundingBox()
  assert(pane.x >= stage.x + stage.width && stage.width > 1000)
  await shot('start')
  // Each wheel event contributes, including fine deltas and quick reversals.
  await p.mouse.move(60, stage.y + stage.height * .67)
  const wheel = pixels => p.mouse.wheel(0, pixels)
  const x = () => p.locator('.gallery-card[data-index="1"]').evaluate(e => e.getBoundingClientRect().x)
  const before = await x()
  await wheel(24)
  // Wait for the first rendered motion frame, including on slow CI hosts.
  await p.waitForFunction(left => document.querySelector('.gallery-card[data-index="1"]')
    ?.getBoundingClientRect().x < left - 1, before, { timeout: 350 })
  await wheel(96)
  await wheel(120)
  await wheel(120)
  await wheel(-120)
  await p.waitForTimeout(630)
  await checkSelection(entries[3])
  async function gesture(deltas, expected) {
    await p.locator('.gallery-track').evaluate((track, events) => {
      for (const [deltaX, deltaY] of events) {
        track.dispatchEvent(new WheelEvent('wheel', { deltaX, deltaY, bubbles:true, cancelable:true }))
      }
    }, deltas)
    await p.waitForTimeout(420)
    await checkSelection(entries[expected])
  }
  const diagonal = Array.from({length:16}, (_, i) => [i % 2 ? -14 : -16, 15])
  const reverse = diagonal.map(([x, y]) => [-x, -y])
  await gesture(diagonal, 5)
  await gesture(reverse, 3)
  const half = Array(8).fill([-14, 15])
  await gesture([...half, [-1, 0], ...half], 5)
  await gesture(reverse, 3)
  const uneven = Array.from({length:24}, (_, i) => i % 2 ? [-16, 4] : [-4, 16])
  await gesture(uneven, 5)
  await gesture(uneven.map(([x, y]) => [-x, -y]), 3)
  await gesture([...diagonal, ...reverse.slice(0, 8)], 4)
  await gesture([[-40, 4], [-40, 44], [-40, 44]], 3)
  await gesture([[120, 0]], 4)
  await gesture([[-120, 0]], 3)
  await p.focus('.gallery-list [aria-current=true]')
  for (let i=0; i<3; i++) await p.keyboard.press('ArrowDown')
  await checkSelection(entries[6])
  await p.waitForTimeout(680)
  // Hover a visible part of another cover rather than the centre of an overlapping poster.
  const hit = await p.evaluate(() => {
    const track = document.querySelector('.gallery-track').getBoundingClientRect()
    for (const card of document.querySelectorAll('.gallery-card[aria-current=false]')) {
      if (card.dataset.index !== '5') continue
      const r = card.getBoundingClientRect()
      const y = r.top + r.height / 2
      for (let x = r.left + r.width / 2; x < r.right; x += 6) {
        if (x >= track.x && x < track.right && document.elementFromPoint(x,y)?.closest('.gallery-card') === card) {
          return { x, y, id: card.dataset.entryId }
        }
      }
    }
  })
  assert(hit)
  // The pointer comes to rest before the gallery-to-list transition ends.
  await click(gallery)
  await p.waitForTimeout(760)
  await click(list)
  await p.waitForTimeout(405)
  const raised = p.locator('.gallery-card[data-index="5"]')
  const layer = await raised.evaluate(e=>e.style.zIndex)
  await p.mouse.move(hit.x, hit.y)
  await p.waitForSelector('.gallery-card.is-lifted')
  await p.waitForTimeout(750)
  assert.equal(await p.getAttribute('.gallery-list [aria-current=true]', 'data-entry-id'),hit.id)
  assert.equal(await raised.evaluate(e=>getComputedStyle(e).zIndex),layer)
  assert(await raised.evaluate(card=>['::before','::after'].every(
    pseudo=>getComputedStyle(card, pseudo).opacity === '1' && getComputedStyle(card, pseudo).content !== 'none')))
  assert(await raised.evaluate(card => {
    const rect = card.getBoundingClientRect()
    return [...document.querySelectorAll('.gallery-card')].every(other => {
      const r = other.getBoundingClientRect()
      return other === card || r.right <= rect.left || r.left >= rect.right
    })
  }), 'The raised cover should clear both neighbours')
  await shot('desktop')
  const crossing = await raised.evaluate(async card => {
    const next = document.querySelector('.gallery-card[data-index="6"]')
    const r = card.getBoundingClientRect()
    const n = next.getBoundingClientRect()
    const move = (x, y) => document.elementFromPoint(x,y).dispatchEvent(
      new PointerEvent('pointermove', { bubbles:true, pointerType:'mouse', clientX:x, clientY:y }))
    const active = () => document.querySelector('.gallery-list [aria-current=true]').dataset.entryId
    const y = r.top + r.height / 2
    move((r.right + n.left) / 2, y)
    const gap = active()
    move(n.left + 20, n.top + n.height / 2)
    const neighbour = active()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const halfway = card.getBoundingClientRect().x
    move(halfway + r.width / 2, y)
    return { gap, neighbour, back:active(), shift:r.x - halfway, width:r.width }
  })
  assert.equal(crossing.gap, hit.id)
  assert.equal(crossing.neighbour, entries[6].id)
  assert.equal(crossing.back, hit.id)
  assert(crossing.shift > 0 && crossing.shift < crossing.width / 2, JSON.stringify(crossing))
  await p.waitForTimeout(600)
  const top = () => raised.evaluate(e=>e.getBoundingClientRect().top)
  const lifted = await top()
  await p.mouse.move(10,10)
  await p.waitForTimeout(110)
  const falling = await top()
  await p.waitForTimeout(630)
  const idle = await top()
  assert(lifted < falling && falling < idle && idle - lifted > 30, JSON.stringify({lifted,falling,idle}))
  assert.equal(await p.locator('.is-lifted').count(),0)
  await checkSelection(entries[6])
  await p.mouse.click(hit.x,hit.y)
  await p.waitForSelector('#edit')
  assert(!await p.isVisible('.gallery-list'))
  await p.waitForFunction(() => {
    const heading = document.querySelector('.gallery-exit')?.closest('.collection-head')
    return heading?.inert && getComputedStyle(heading).opacity === '0'
  })
  await checkSelection(entries[5])
  await p.keyboard.press('Escape')
  await p.waitForSelector('.gallery.is-list:not(.gallery-expanded)')
  await checkSelection(entries[5])
  await p.mouse.move(10,10)
  await rows.last().click()
  await p.waitForSelector('#edit')
  await checkSelection(entries.at(-1))
  await click('#back')
  await p.waitForSelector('.gallery-list')
  await click(gallery)
  await checkSelection(entries.at(-1))
  await click(list)
  await checkSelection(entries.at(-1))
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.focus('.gallery-list [aria-current=true]')
  await p.keyboard.press('Home')
  await checkSelection(entries[0])
  const item = entries.find(e=>e.title === 'Яга')
  await rows.nth(entries.indexOf(item)).click()
  await checkSelection(item)
  await p.waitForSelector('#edit')
  const cover = await p.locator(current).elementHandle()
  await click('#edit')
  await p.waitForSelector('#edit-panel')
  assert(await cover.evaluate(node=>node.isConnected), 'Editing must preserve the main poster')
  assert.equal(await p.inputValue('#title'), item.title)
  assert.equal(await p.inputValue('#creator'), item.creator)
  assert.equal(await p.inputValue('#description'), item.description)
  assert.equal(await p.inputValue('#type :checked'), item.type)
  assert.equal(await p.locator('.gallery-info .step').count(), 7)
  await panelFits()
  await shot('editor')
  await p.fill('#title','Не сохранять')
  await click('#cancel-edit')
  await p.waitForSelector('#edit')
  await checkSelection(item)
  await click('#edit')
  await click('[data-field=thoughts] summary')
  await p.fill('#thoughts','Первая строка\n<em>Заметка</em>')
  await click(save)
  await p.waitForSelector('#edit')
  assert.equal(await p.textContent('#gallery-row-1 p'),'Первая строка\n<em>Заметка</em>')
  assert.equal(await p.locator('#gallery-row-1 em').count(),0)
  await click('#back')
  await p.waitForSelector('.gallery.is-list')
  await checkSelection(item)
  await p.reload()
  await p.waitForSelector('.gallery.is-list')
  await checkSelection(item)
  for (const width of [1024, 750, 640, 390, 320]) {
    await p.setViewportSize({width, height:width === 320 ? 568 : 800})
    await p.waitForTimeout(100)
    assert(await p.isVisible(list))
    await checkExit()
    assert(await p.isVisible('.gallery-list'))
    assert(await p.locator('.gallery-list').evaluate(el=>el.clientHeight > 30 && el.scrollWidth <= el.clientWidth + 1))
    if (width === 390) await shot('mobile')
    await rows.last().click()
    await checkSelection(entries.at(-1))
    await click('#edit')
    await panelFits()
    if (width === 390) await shot('editor-mobile')
    await p.keyboard.press('Escape')
    await p.waitForSelector('#edit')
    await click('#back')
    await p.waitForSelector('.gallery.is-list')
  }
  await p.setViewportSize({width:568,height:320})
  await checkExit()
  await p.setViewportSize({width:1440,height:900})
  await p.emulateMedia({reducedMotion:'no-preference'})
  await p.waitForTimeout(150)
  for (const mode of [list, gallery]) {
    if (mode === gallery) {
      await click('#collections')
      await click('#show-filter')
      await p.waitForSelector('.gathering', {state:'detached'})
      await click(gallery)
    }
    await p.waitForSelector(mode + '[aria-pressed=true]')
    await checkExit()
    if (mode === list) {
      await exit.click()
      await p.waitForSelector('#collection-view.returning')
    } else {
      // Keyboard navigation intentionally skips transfers to restore focus immediately.
      await exit.press('Enter')
      await p.waitForURL(url => !url.hash)
      assert.equal(await p.locator('#collection-view.returning').count(), 0)
    }
    await p.waitForSelector('#collection-view', { state:'detached' })
    await p.waitForSelector('.archive-card')
  }
  assert.deepEqual(errors, [])
  console.log('PASS full list, hover, selection, mode, keyboard, edit/cancel/save, restore, mobile')
} catch(error) {
  await shot('error')
  throw error
} finally {
  await browser.close()
  await new Promise(resolve => {server.close(resolve); server.closeAllConnections()})
  rmSync(dir, {recursive:true})
}
