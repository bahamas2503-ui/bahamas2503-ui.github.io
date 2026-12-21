import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import sharp from 'sharp'
import { archive } from '../server/archive.mjs'
import { createArchiveServer } from '../server/index.mjs'

const dir = mkdtempSync(join(tmpdir(), 'archive-calendar-'))
mkdirSync('output/playwright', { recursive: true })
mkdirSync(join(dir, 'covers'))
const fixtures = [
  ['book', 'Бегущий за ветром', '13', 'b01'], ['series', 'Яга', '13', 's04'],
  ['play', 'Дядя Ваня', '02', 'p03'], ['book', 'Безмолвный пациент', '07', 'b13'],
  ['film', 'Хамнет', '09', 'f01'], ['other', 'Выставка', '04'],
  ['film', 'Закулисье реальности', '12', 'f05'], ['film', 'Зелёный рыцарь', '12', 'f15'],
  ['book', 'Новая <книга> & Том 2'], ['series', 'Во все тяжкие', '02', 's02'],
  ...['book','film','series','play','other'].map(type => [type, 'Пример ' + type, '11'])
].map(([type,title,day,file]) => {
  const item = { type, title, activityDate: day ? '2026-12-' + day : null }
  if (file && existsSync('data/covers/' + file + '.jpg')) {
    copyFileSync('data/covers/' + file + '.jpg', join(dir,'covers',file+'.jpg'))
    item.cover = '/seed/covers/' + file + '.jpg'
  }
  return item
})
writeFileSync(join(dir,'seed.json'),JSON.stringify(fixtures))
const store = archive(dir)
await store.importSeed()
const entries = store.list()
store.close()
const server = createArchiveServer({directory:dir})
server.listen(0,'127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({channel:'chrome'})
const p = await browser.newPage({ viewport:{width:1440,height:910}, timezoneId:'America/Los_Angeles', locale:'ru-RU' })
const errors = []
p.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
p.setDefaultTimeout(5000)
const click = selector => p.locator(selector).click()
const panel = p.locator('#calendar-panel')
const day = d => '[data-day="' + d + '"]'
const selected = d => p.waitForSelector(day(d) + '[aria-pressed=true]')
const dayFocus = () => panel.locator('#calendar-days [aria-pressed=true]').evaluate(button =>
  button === document.activeElement && getComputedStyle(button, '::after').backgroundImage.includes('linear-gradient'))
const row = id => '#calendar-panel [data-entry-id="' + id + '"]'
const shot = async name => {
  await p.waitForTimeout(360)
  await p.locator('dialog[open]').screenshot({path:'output/playwright/calendar-' + name + '.png'})
}
try {
  // 13 December locally, 14 December in UTC.
  await p.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'))
  await p.route('**/api/covers?*', r => r.fulfill({ json: [] }))
  await p.goto(host)
  await p.fill('#login input', randomUUID())
  await click('#login button')
  await p.waitForSelector('#calendar')
  for (const width of [320,360,375,390,430,480,801,910,1071,1160,1281,1440]) {
    await p.setViewportSize({width,height:910})
    const clear = await p.evaluate(() => {
      const [left,title,right] = ['.discover','#header .brand','#header .actions'].map(s =>
        document.querySelector(s).getBoundingClientRect())
      return left.right <= title.left + 1 && title.right <= right.left + 1 && right.right <= innerWidth + 1
    })
    assert(clear, 'header collision at ' + width)
    const navFits = await p.evaluate(() => {
      const nav = document.querySelector('#archive-nav')
      const box = nav.getBoundingClientRect()
      const buttons = [...nav.querySelectorAll('button')]
      const grid = document.querySelector('#grid').getBoundingClientRect()
      const onGrid = (x, y) => document.elementFromPoint(x, y)?.closest('#grid')
      return grid.top === document.querySelector('#header').getBoundingClientRect().bottom &&
        grid.bottom === innerHeight && box.bottom < innerHeight && box.left > 0 &&
        Math.abs(box.left + box.right - innerWidth) < 1 &&
        onGrid(box.left / 2, box.top + 10) && onGrid((innerWidth + box.right) / 2, box.top + 10) &&
        onGrid(innerWidth / 2, (innerHeight + box.bottom) / 2) &&
        buttons.map(b => b.id).join() === 'collections,calendar,diary,add' &&
        buttons.every(b => b.clientWidth >= b.scrollWidth && b.querySelector('span').offsetWidth > 0)
    })
    assert(navFits, 'bottom navigation collision at ' + width)
  }
  await click('#calendar')
  await selected('2026-12-13')
  await shot('month')
  assert.equal(await dayFocus(), false)
  assert.match(await panel.locator('h2').textContent(), /Сегодня/)
  assert.deepEqual(await panel.locator('.calendar-legend b').allTextContents(),
    ['За месяц · 14', '3', '4', '3', '2', '2'])
  const todayStyle = () => panel.locator('[aria-current=date]').evaluate(button => {
    const fill = getComputedStyle(button, '::before')
    return [fill.backgroundColor, fill.borderTopWidth, getComputedStyle(button).textDecorationLine]
  })
  assert.deepEqual(await todayStyle(), ['rgb(0, 0, 0)', '0px', 'none'])
  await click(day('2026-12-14'))
  assert.doesNotMatch(await panel.locator('h2').textContent(), /Сегодня/)
  assert.deepEqual(await todayStyle(), ['rgb(239, 239, 239)', '0px', 'none'])
  await click('#calendar-month')
  assert.equal(await panel.locator('#calendar-months button:visible').count(), 12)
  assert.equal(await panel.locator('#calendar-months [aria-pressed=true]').textContent(), 'Декабрь')
  assert(await p.isHidden('#calendar-days'))
  await shot('months')
  await p.keyboard.press('ArrowUp')
  assert(await p.isVisible('[data-month="9"]:focus'))
  await p.keyboard.press('Escape')
  await selected('2026-12-14')
  assert(await p.isVisible('#calendar-month:focus'))
  await click('#calendar-month')
  await click('#calendar-month')
  await selected('2026-12-14')
  await click(day('2026-12-31'))
  await click('#calendar-month')
  await click('[data-month="2"]')
  await selected('2026-02-28')
  await click('#calendar-month')
  await click('#calendar-today')
  await selected('2026-12-13')
  assert.equal(await panel.locator('[data-entry-id]').count(), 2)
  const dots = d => panel.locator(day('2026-12-' + d) + ' .calendar-dot')
  assert.equal(await dots('12').count(),1)
  assert.equal(await dots('13').count(),2)
  assert.equal(await dots('11').count(),5)
  const colors = await dots('11').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor))
  assert.equal(new Set(colors).size,5)
  await click(row(entries[0].id))
  await p.waitForSelector('.gallery-date time[datetime="2026-12-13"]')
  await click('#back[aria-label="К календарю"]')
  await selected('2026-12-13')
  await click('#calendar-next')
  await p.waitForSelector(day('2027-01-01'))
  await click('#calendar-prev')
  await p.fill('#calendar-year','2024')
  await click(day('2024-12-19'))
  await selected('2024-12-19')
  await p.keyboard.press('ArrowRight')
  await selected('2024-12-20')
  assert(await dayFocus())
  await click('#calendar-month')
  await click('[data-month="1"]')
  await selected('2024-01-20')
  await click(day('2024-01-31'))
  await click('#calendar-month')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('Enter')
  await selected('2024-02-29')
  assert.equal(await panel.locator('[data-entry-id]').count(),0)
  await click('#calendar-add')
  await p.waitForSelector('#drawer')
  assert.equal(await p.inputValue('#activityDate'),'2024-02-29')
  await p.keyboard.press('Escape')
  await selected('2024-02-29')
  assert(await dayFocus())
  assert.equal(await p.locator('#calendar-day-add').count(), 0)
  await click('#calendar-add')
  await p.check('#type input[value=play]')
  assert.equal(await p.textContent('#activity-label'),'Дата посещения')
  // The initial search remains available only until a cover has been chosen.
  await p.route('**/api/covers?*', r => r.fulfill({ json: ['/api/choices/demo'] }), {times:1})
  const image = await sharp({create:{width:40,height:60,channels:3,background:'#274a52'}}).jpeg().toBuffer()
  await p.route('**/api/choices/demo', r => r.fulfill({contentType:'image/jpeg',body:image}))
  await p.fill('#title','Вишнёвый сад')
  await click('#choices button')
  assert.equal(await p.getAttribute('#chosen img','src'),'/api/choices/demo')
  assert.equal(await p.locator('#choices button, #alternatives').count(),0)
  await click('#remove')
  assert.equal(await p.locator('#chosen img').count(),0)
  await click('[data-field=activityDate] summary')
  assert.equal(await p.locator('#editor input[type=date]').count(),0)
  await selected('2024-02-29')
  await shot('date')
  await click('#calendar-next')
  assert.equal(await p.inputValue('#activityDate'),'2024-02-29')
  assert.equal(await p.locator('#calendar-days [aria-pressed=true]').count(),0)
  await click('#calendar-month')
  await p.keyboard.press('Escape')
  assert(await p.isVisible('#drawer #calendar-days'))
  await click('#calendar-prev')
  await selected('2024-02-29')
  await p.focus(day('2024-02-29'))
  await p.keyboard.press('ArrowLeft')
  assert.equal(await p.evaluate(() => document.activeElement.dataset.day), '2024-02-28')
  assert.equal(await p.inputValue('#activityDate'),'2024-02-29')
  await p.keyboard.press('Enter')
  assert.equal(await p.inputValue('#activityDate'),'2024-02-28')
  await click(day('2024-02-29'))
  await click('#drawer [type=submit]')
  await p.waitForSelector('.gallery-date time[datetime="2024-02-29"]')
  const id = await p.evaluate(()=>location.hash.split('/')[1])
  await click('#back')
  await selected('2024-02-29')
  await p.reload()
  await selected('2024-02-29')
  await click(row(id))
  await click('#edit')
  await click('#edit-panel [data-field=activityDate] summary')
  assert.equal(await p.inputValue('#activityDate'),'2024-02-29')
  await selected('2024-02-29')
  await p.waitForTimeout(450)
  await p.locator('#edit-panel').screenshot({path:'output/playwright/date-edit.png'})
  await click('#calendar-month')
  await p.keyboard.press('Escape')
  assert(await p.isVisible('#edit-panel #calendar-days'))
  await p.fill('#calendar-year','2025')
  await p.keyboard.press('Enter')
  assert.equal(await p.inputValue('#activityDate'),'2024-02-29')
  assert.equal(await p.locator(day('2025-02-29')).count(),0)
  await click('#calendar-month')
  await click('[data-month="9"]')
  await click(day('2025-09-15'))
  assert.equal(await p.inputValue('#activityDate'),'2025-09-15')
  await p.setViewportSize({width:320,height:568})
  await p.locator('[data-field=activityDate]').scrollIntoViewIfNeeded()
  await p.waitForTimeout(300)
  await p.screenshot({path:'output/playwright/date-phone.png'})
  assert(await p.locator('#edit-panel .panel-scroll').evaluate(e=>e.scrollWidth===e.clientWidth))
  assert(await p.locator('#clear-date').evaluate(b => {
    const rect = b.getBoundingClientRect()
    return b.contains(document.elementFromPoint(rect.x+rect.width/2, rect.y+rect.height/2))
  }))
  await click('#today-date')
  assert.equal(await p.inputValue('#activityDate'),'2026-12-13')
  await click('#clear-date')
  assert.equal(await p.inputValue('#activityDate'),'')
  await p.setViewportSize({width:1440,height:910})
  await click('#edit-panel .panel-foot [type=submit]')
  await p.waitForSelector('#edit')
  assert.equal(await p.locator('.gallery-date').count(),0)
  await click('#back')
  await selected('2024-02-29')
  assert.equal(await panel.locator('[data-entry-id]').count(),0)
  await click('#calendar-today')
  await selected('2026-12-13')
  const book = entries.find(e=>e.title.includes('<книга>'))
  async function pickBook() {
    await click('#calendar-pick')
    await p.fill('#calendar-search','том 2')
    await click(row(book.id))
    await p.waitForSelector('#calendar-confirm')
  }
  await pickBook()
  await click('#calendar-confirm')
  await selected('2026-12-13')
  await p.waitForSelector(row(book.id))
  assert.match(await p.textContent(row(book.id)), /<книга>/i)
  await click(day('2026-12-18'))
  await pickBook()
  await shot('move')
  await click('#calendar-confirm')
  await selected('2026-12-18')
  await p.reload()
  await selected('2026-12-18')
  await p.waitForSelector(row(book.id))
  await click(day('2026-12-13'))
  assert.equal(await panel.locator('[data-entry-id]').count(),2)
  // A stale local copy must never overwrite edits from a second tab.
  await click(day('2026-12-21'))
  await pickBook()
  const fresh = await p.evaluate(async id=>{
    const headers={'X-Archive-Key':localStorage.getItem('archive-key'),'Content-Type':'application/json'}
    const entries = await (await fetch('/api/entries',{headers})).json()
    const original = entries.find(e=>e.id===id)
    const update = await fetch('/api/entries/'+id,{headers,method:'PUT',body:JSON.stringify({...original,activityDate:'2026-12-24'})})
    return update.status
  },book.id)
  assert.equal(fresh,200)
  await click('#calendar-confirm')
  await p.waitForSelector('#calendar-panel [role=alert]:not(:empty)')
  assert(await p.isDisabled('#calendar-confirm'))
  await click('#calendar-cancel')
  await p.reload()
  await click(day('2026-12-24'))
  await p.waitForSelector(row(book.id))
  await click(day('2026-12-13'))
  await p.setViewportSize({width:320,height:640})
  await shot('phone')
  await click('#calendar-month')
  await shot('phone-months')
  assert(await panel.locator('.panel-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await click('[data-month="9"]')
  await selected('2026-09-13')
  assert.equal(await panel.locator('.calendar-legend b').first().textContent(), 'За месяц · 0')
  assert(await panel.locator('.panel-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  assert(await p.locator('#calendar-add').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
  await p.keyboard.press('Escape')
  await panel.waitFor({state:'detached'})
  assert(await p.locator('#calendar').evaluate(el=>el===document.activeElement))
  assert.deepEqual(errors,[])
  console.log('PASS calendar, dates, five types, leap day, back, add, clear, assign, move, reload, narrow header')
} catch(error) {
  await p.screenshot({path:'output/playwright/calendar-error.png'})
  console.error(p.url(),(await p.innerText('body')).slice(-500))
  throw error
} finally {
  await browser.close()
  await new Promise(resolve=>server.close(resolve))
  rmSync(dir,{recursive:true})
}
