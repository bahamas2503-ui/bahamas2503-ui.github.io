import { strict as assert } from 'node:assert'
import { chromium, webkit } from 'playwright'
import { mkdirSync, mkdtempSync, symlinkSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { createArchiveServer } from '../server/index.mjs'
import { archive } from '../server/archive.mjs'

const dir = mkdtempSync(join(tmpdir(), 'archive-review-'))
mkdirSync('output/playwright', { recursive: true })
for (const name of ['seed.json','covers']) symlinkSync(realpathSync('data/' + name), join(dir, name))
const db = archive(dir)
await db.importSeed()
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
const shot = name => p.screenshot({path:'output/playwright/review-' + name + '.png'})
try {
  await p.route('**/api/covers?*', route => route.fulfill({ json: [] }))
  await p.goto(host)
  await p.fill('#login input', randomUUID())
  await click('#login button')
  await p.waitForSelector('#add')
  for (const width of [320,390,480,481,500,749,768,820,960,1024,1440]) {
    await p.setViewportSize({width,height:840})
    await p.waitForTimeout(140)
    const result = await p.evaluate(() => {
      const titles = [...document.querySelectorAll('.archive-title')].filter(el => {
        const card = el.parentElement.getBoundingClientRect()
        return card.x >= 0 && card.right <= innerWidth && card.y > 100 && card.bottom < innerHeight - 80
      })
      const buttons = ['search','filter','logout'].map(id=>document.getElementById(id).getBoundingClientRect())
      return {
        readable: titles.length > 0 && titles.every(el => parseFloat(getComputedStyle(el).fontSize) >= 11),
        clipped: titles.some(el => el.getBoundingClientRect().x < -1 || el.getBoundingClientRect().right > innerWidth + 1),
        tappable: buttons.every(b=> b.width >= 44 && b.height >= 44),
        labels: titles.every(el => /Книга|Сериал|Фильм|Спектакль|Другое/.test(el.parentElement.ariaLabel))
      }
    })
    assert(result.readable && result.labels, 'grid at '+width)
    if (width === 481) { await shot('481'); assert(!result.clipped) }
    if (width <= 800) assert(result.tappable,'touch at '+width)
  }
  await click('#add')
  await p.fill('#title','Черновик')
  await p.setInputFiles('#file',realpathSync('data/covers/b01.jpg'))
  await p.waitForSelector('#chosen img')
  await p.check('#type input[value=film]')
  await p.check('.stars input[value="7"]')
  await click('[data-field=thoughts] summary')
  await p.fill('#thoughts','Проверка текста')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#draft-dialog[open]')
  await click('#resume-draft')
  await p.mouse.click(100,300)
  await click('#keep-draft')
  await p.waitForSelector('#drawer',{state:'detached'})
  await click('#add')
  assert.equal(await p.inputValue('#title'),'Черновик')
  assert.equal(await p.inputValue('#thoughts'),'Проверка текста')
  await p.reload()
  assert.equal(await p.inputValue('#title'),'Черновик')
  assert.equal(await p.inputValue('#type :checked'), 'film')
  assert.equal(await p.inputValue('.stars :checked'), '7')
  assert.match(await p.getAttribute('#chosen img','src'), /^data:image/)
  await p.goBack()
  await p.waitForSelector('#draft-dialog[open]')
  await shot('draft')
  await click('#discard-draft')
  await p.waitForSelector('#drawer',{state:'detached'})
  await click('#add')
  assert.equal(await p.inputValue('#title'),'')
  await p.fill('#title','Заметка без года')
  await click('[data-field=year] summary')
  await p.fill('#year','999')
  assert.match(await p.textContent('#year-error'), /1000.+9999/)
  const clear = '[data-field=year] .step-next'
  assert.equal(await p.textContent(clear),'Очистить')
  await click(clear)
  assert.equal(await p.inputValue('#year'),'')
  assert.equal(await p.textContent(clear),'Пропустить')
  await click('#editor [type=submit]')
  await p.waitForSelector('#edit')
  assert.deepEqual(await p.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('archive-new:'))), [])
  await click('#edit')
  await click('#delete')
  await click('#confirm-delete')
  await click('.undo-notice button')
  await p.waitForSelector('.undo-notice',{state:'detached'})
  await click('#search')
  const field = '#search-box input'
  await p.fill(field,'Заметка без года')
  const selected = '.archive-card.is-selected[tabindex="0"]'
  await p.press(field,'Enter')
  await p.waitForSelector(selected)
  await p.waitForSelector('.archive-gliding',{state:'detached'})
  assert.equal(p.url(),host+'/')
  assert(await p.isHidden('#suggestions'))
  await click(selected)
  await p.waitForSelector('#edit')
  assert.equal(await p.textContent('.gallery-info h2'),'Заметка без года')
  await click('#back')
  await p.waitForSelector('#finder.expanded')
  assert.equal(await p.inputValue(field),'Заметка без года')
  await click('#clear')
  await click('#search')
  await p.fill(field,'Гарри Поттер')
  await p.waitForSelector('#suggestions [role=option] img')
  await p.press(field,'ArrowDown')
  assert.equal(await p.getAttribute(field,'aria-activedescendant'),'result-1')
  const chosen = await p.textContent('#result-2 b')
  await click('#result-2')
  await p.waitForSelector('.archive-gliding',{state:'detached'})
  assert.equal(p.url(),host+'/')
  assert(await p.isHidden('#suggestions'))
  assert.equal(await p.textContent(selected+' .archive-title'),chosen)
  assert.match(await p.textContent('#match-count'),/^3 \//)
  await click('#clear')
  await click('#collections')
  await click('#show-filter')
  const playing = '.gallery-play[aria-pressed=true]'
  await p.waitForSelector(playing)
  await p.waitForSelector('.gathering',{state:'detached'})
  const current = '.gallery-card[aria-current=true]'
  await p.focus(current)
  const id = await p.getAttribute(current,'data-entry-id')
  await p.waitForTimeout(5200)
  assert.equal(await p.getAttribute(current,'data-entry-id'),id)
  assert.equal(await p.getAttribute('.gallery-play','aria-pressed'),'false')
  await p.keyboard.press('Enter')
  await p.waitForSelector('#edit')
  assert(p.url().endsWith(id))
  await click('#back')
  await click('.gallery-play')
  await p.waitForSelector(playing)
  await click('.gallery-play')
  assert.equal(await p.getAttribute('.gallery-play','aria-pressed'),'false')
  for (const [width,height] of [[740,375],[390,844],[320,568]]) {
    await p.setViewportSize({width,height})
    await p.waitForTimeout(350)
    assert((await p.locator('[data-mode=list]').boundingBox()).height >= 44)
    const toggle = await p.locator('.gallery-mode').boundingBox()
    const summary = await p.locator('.collection-summary summary').boundingBox()
    assert(toggle.x >= summary.x + summary.width || toggle.y + toggle.height <= summary.y)
    await shot('mode-'+width)
  }
  await click('[data-mode=list]')
  await click('#back')
  await click('#collections')
  await click('#show-filter')
  await p.waitForSelector('.gallery.is-list')
  assert.deepEqual(errors, [])
  console.log('PASS readable grid, drafts, year, undo, Enter, results, focus, saved mode, touch')
} catch(error) {
  await shot('error')
  throw error
} finally {
  await browser.close()
  await new Promise(resolve => {server.close(resolve); server.closeAllConnections()})
  rmSync(dir, {recursive:true})
}
