import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium, webkit } from 'playwright'
import { createArchiveServer } from '../server/index.mjs'
import { archive } from '../server/archive.mjs'

const mobile = !!process.env.WEBKIT
const dir = mkdtempSync(join(tmpdir(), 'archive-rating-test-'))
const film = JSON.parse(readFileSync('data/seed.json', 'utf8'))
  .find(item => item.type === 'film' && item.title.endsWith('Дары Смерти. Часть 2'))
assert(film)
symlinkSync(realpathSync('data/covers'), join(dir, 'covers'))
const extra = mobile ? [] : Array.from({length:27}, (_,i) => ({title:'Книга ' + i, type:'book'}))
writeFileSync(join(dir, 'seed.json'), JSON.stringify([{ ...film, rating: null }, ...extra]))
const db = archive(dir)
await db.importSeed()
db.close()
const server = createArchiveServer({ directory: dir })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const browser = mobile ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext(mobile
  ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
  : { viewport: { width: 1440, height: 900 } })
const p = await context.newPage()
p.setDefaultTimeout(6500)
const errors = []
p.on('pageerror', e => errors.push(e.message))
const click = selector => mobile ? p.tap(selector) : p.click(selector)
const trigger = '.gallery-rating > button'
const picker = '.rating-picker'
const value = n => picker + ' [data-rating="' + n + '"]'
const closed = () => p.waitForSelector(picker, { state: 'hidden' })
const score = async rating => {
  await closed()
  await p.waitForSelector(trigger + ':not([aria-busy])')
  assert.equal((await p.textContent(trigger)).trim(), String(rating ?? 'Оценить'))
  assert.equal(await p.locator(trigger + ' svg').count(), 1)
}
const choose = async (target, status = 200) => {
  const [response] = await Promise.all([
    p.waitForResponse(r => r.url().endsWith('/rating') && r.request().method() === 'PUT'),
    click(target)
  ])
  assert.equal(response.status(), status)
}
mkdirSync('output/playwright', { recursive: true })
const shot = async name => {
  await p.waitForTimeout(360)
  await p.screenshot({path:'output/playwright/rating-' + (mobile ? 'mobile-' : 'desktop-') + name + '.png'})
}
try {
  await p.goto(host)
  await p.fill('#login input', randomUUID())
  await click('#login button')
  await click('.archive-card[data-x="0"][data-y="0"]')
  await p.waitForSelector('#share')
  await score(null)
  await shot('empty')
  await click(trigger)
  await p.waitForSelector(value(10))
  assert.equal(await p.locator(picker + ' [aria-pressed]').count(), 10)
  await click('#header .brand')
  await closed()
  await score(null)
  if (!mobile) {
    await p.focus(trigger)
    await p.keyboard.press('Enter')
    await p.waitForSelector(value(1))
    await p.keyboard.press('Escape')
    await closed()
    assert(await p.locator(trigger + ':focus').count())
    assert(p.url().includes('#work/'))
  }
  await click(trigger)
  await p.waitForSelector(value(8))
  await choose(value(8))
  await score(8)
  await shot('set')
  await click(trigger)
  const confirm = picker + ' [data-confirm]'
  assert.equal(await p.locator(picker + ' [data-rating]').count(), 0)
  assert.match(await p.textContent(picker), /8\sиз\s10/)
  await shot('confirm')
  await click(picker + ' [data-cancel]')
  await score(8)
  await click(trigger)
  await click(confirm)
  await click('#header .brand')
  await score(8)
  await click(trigger)
  await click(confirm)
  await shot('picker')
  if (mobile) {
    await p.setViewportSize({width:320,height:568})
    await closed()
    await click(trigger)
    await click(confirm)
    await shot('narrow')
  }
  const rect = await p.locator(picker).boundingBox()
  const viewport = p.viewportSize()
  assert(rect && rect.x >= 0 && rect.x + rect.width <= viewport.width + 1 &&
    rect.y >= 0 && rect.y + rect.height <= viewport.height + 1, JSON.stringify(rect))
  await p.route('**/api/entries/*/rating', r => r.fulfill({ status:503, json:{error:'Временная ошибка'} }), { times:1 })
  await choose(value(10), 503)
  await p.waitForSelector('[role=alert]:has-text("Временная ошибка")')
  assert.equal((await p.textContent(trigger)).trim(), '8')
  if (!await p.isVisible(picker)) await click(trigger)
  await click(confirm)
  await choose(value(10))
  await score(10)
  assert.equal(await p.locator('.undo-notice[role=alert]').count(), 0)
  await p.reload()
  await score(10)
  await click('#edit')
  assert(await p.locator('#rating-field input[value="10"]').isChecked())
  await click('#cancel-edit')
  await p.waitForSelector('#share')
  await click('#back')
  await p.waitForSelector('.archive-card .archive-rating')
  assert.equal((await p.locator('.archive-rating').first().textContent()).trim(), '10')
  if (mobile) await p.setViewportSize({width:390,height:844})
  await click('#collections')
  await click('#show-filter')
  await click('.gallery-open')
  await p.waitForSelector('#share')
  await click(trigger)
  await click(confirm)
  await choose(value(1))
  await score(1)
  await click('.gallery-close')
  await p.waitForSelector('.gallery-open')
  assert.equal(await p.textContent('.collection-rating'), 'Средняя оценка 1,0 · Оценено 1')
  await click('.gallery-open')
  await p.waitForSelector('#share')
  await click(trigger)
  await click(confirm)
  await choose(picker + ' button:has-text("Снять оценку")')
  await score(null)
  await p.reload()
  await score(null)
  if (!mobile) {
    // Another tab updates the score. Saving a note here should refresh it.
    const other = await p.context().newPage()
    await other.goto(p.url())
    await other.click(trigger)
    await other.click(value(9))
    await other.waitForSelector(trigger + ':has-text("9"):not([aria-busy])')
    await other.close()
    await click(trigger)
    await choose(value(5), 409)
    await p.waitForSelector('[role=alert]:has-text("Карточка изменилась")')
    await click('.undo-notice button')
    await click('#gallery-row-1 summary')
    await click('#notes-panel .panel-foot .primary')
    await p.fill('#notes-panel textarea', 'Оценка из другой вкладки сохранена')
    await click('#notes-panel [type=submit]')
    await p.waitForSelector('#notes-panel article')
    await click('#notes-panel .panel-close')
    await score(9)
    await click(trigger)
    await click(confirm)
    assert.equal(await p.getAttribute(value(9), 'aria-pressed'), 'true')
    await p.keyboard.press('Escape')

    // A delayed response must not recreate or steal focus from the grid.
    await p.goto(host)
    await p.waitForSelector('.archive-card')
    const cell = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('.archive-card')]
      const target = cards.find(card => {
        if (card.querySelector('img')) return false
        const rect = card.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && rect.top > 80 && rect.bottom < innerHeight - 80 &&
          cards.some(other => other !== card && other.dataset.entryId === card.dataset.entryId)
      })
      return target && [target.dataset.x, target.dataset.y]
    })
    assert(cell)
    await click('.archive-card[data-x="' + cell[0] + '"][data-y="' + cell[1] + '"]')
    await p.waitForSelector('.gallery-add-cover:enabled')
    const entryId = p.url().split('/').pop()
    const { promise, resolve } = Promise.withResolvers()
    await p.route('**/api/entries/*/rating', async r => {
      await promise
      await r.continue()
    }, {times:1})
    await click(trigger)
    await click(value(7))
    try {
      await p.waitForSelector(trigger + '[aria-busy=true]')
      assert(await p.isDisabled('.gallery-add-cover'))
      await click('#back')
      await p.waitForSelector('#collection-view', { state:'detached' })
      await p.focus('.archive-card[tabindex="0"]')
      const previous = await p.evaluateHandle(() => document.activeElement)
      resolve()
      const copies = p.locator('.archive-card[data-entry-id="' + entryId + '"]')
      await copies.first().locator('.archive-rating').waitFor()
      assert(await copies.count() > 1)
      assert(await copies.evaluateAll(cards => cards.every(card =>
        card.querySelector('.archive-rating')?.textContent.trim() === '7' && card.getAttribute('aria-label').includes('7 из 10'))))
      assert(await previous.evaluate(el => el.isConnected && document.activeElement === el))
    } finally { resolve() }
  }
  assert.deepEqual(errors, [])
  console.log('PASS quick rating, cancel, retry, persistence, editor, grid, collection stats and clear')
} catch(error) {
  await shot('error')
  throw error
} finally {
  await browser.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  rmSync(dir, {recursive:true, force:true})
}
