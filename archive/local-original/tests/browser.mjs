import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import sharp from 'sharp'
import { createArchiveServer } from '../server/index.mjs'
import { archive } from '../server/archive.mjs'

const directory = mkdtempSync(join(tmpdir(), 'archive-browser-'))
mkdirSync('output/playwright', { recursive: true })
mkdirSync(join(directory, 'covers'))
const file = join(directory, 'covers/0.jpg')
await sharp({
  create: { width: 160, height: 240, channels: 3, background: '#40382b' },
})
  .jpeg()
  .toFile(file)
const seed = Array.from({ length: 48 }, (_, i) => ({
  title: 'Тест ' + (i + 1),
  type: ['film', 'play', 'book', 'series'][i % 4],
  creator: 'Автор ' + i,
  description: 'Описание ' + i,
  cover: '/seed/covers/0.jpg',
}))
seed[0].creator = 'Режиссёр с очень длинным именем и фамилией'
seed[0].year = 2021
seed[0].rating = 10
seed[1].creator = ''
seed[1].rating = 6
writeFileSync(join(directory, 'seed.json'), JSON.stringify(seed))
const store = archive(directory)
try {
  await store.importSeed()
} finally {
  store.close()
}
const server = createArchiveServer({ directory })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const root = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome' })
const password = randomUUID()
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
})
const p = await context.newPage()
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.setDefaultTimeout(5600)
const click = (s) => p.locator(s).first().click()
async function pickDate(date) {
  const [year, month] = date.split('-')
  await p.fill('#calendar-year',year)
  await click('#calendar-month')
  await click('#calendar-months [data-month="' + Number(month) + '"]')
  await click('#calendar-days [data-day="' + date + '"]')
  assert.equal(await p.inputValue('#activityDate'), date)
}
const centered = async (target = p) => {
  await target.waitForFunction(() => {
    const grid = document.querySelector('#grid').getBoundingClientRect()
    return (
      !document.querySelector('.archive-gliding') &&
      Array.from(document.querySelectorAll('.is-selected')).some((card) => {
        const r = card.getBoundingClientRect()
        return (
          Math.abs(grid.left + grid.width / 2 - r.left - r.width / 2) < 1 &&
          Math.abs(grid.top + grid.height / 2 - r.top - r.height / 2) < 1
        )
      })
    )
  })
}
const checkActions = async page => {
  assert.equal(await page.locator('#header #edit, #header #share').count(), 0)
  assert.equal(await page.locator('.gallery-footer > #share.primary svg').count(), 1)
  const [row, edit, add, share] = await Promise.all(
    ['#gallery-row-0', '#edit', '#add-to-collection', '#share'].map(s => page.locator(s).boundingBox()),
  )
  const aligned = (a,b) => assert(Math.abs(a-b) <= 1, `${a} vs ${b}`)
  assert.deepEqual(await page.locator('.gallery-row').evaluateAll(rows => rows.map(row => row.id)),
    ['gallery-row-1','gallery-row-2','gallery-row-0'])
  assert.equal(await page.locator('#delete').count(), 0)
  assert.equal(await page.locator('.gallery-footer button').count(), 1)
  aligned(edit.y, row.y + row.height)
  aligned(edit.x, row.x)
  aligned(add.x, row.x + row.width / 2)
  aligned(edit.width, add.width)
  aligned(share.x, row.x)
  aligned(share.width, row.width)
  for (const id of ['edit','add-to-collection','share']) {
    const button = page.locator('#' + id)
    const box = await button.boundingBox()
    const icon = await button.locator('svg').boundingBox()
    aligned(icon.x - box.x, 12)
    aligned(icon.width, 18)
    assert.equal(await button.evaluate(el => getComputedStyle(el).gap), '8px')
  }
  await page.locator('#add-to-collection').scrollIntoViewIfNeeded()
  aligned((await page.locator('#share').boundingBox()).y, share.y)
}
const shot = async (n) => {
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'output/playwright/' + n + '.png' })
}
try {
  await context.route('**/api/covers?*', (route) => route.fulfill({ json: [] }))
  await p.goto(root)
  await p.fill('#login input', password)
  await click('#login button')
  await p.waitForSelector('.archive-card')
  await shot('grid')
  // Track the same cell even if scrolling shifts keyboard focus to a neighbour.
  const card = p.locator('.archive-card[data-x="0"][data-y="0"]')
  assert.equal(await card.locator('.archive-year').textContent(), '2021')
  assert.equal(await p.locator('.archive-label').getByText('№').count(), 0)
  const cover = card.locator('.archive-cover')
  const bounds = await card.boundingBox()
  const point = (x, y) => p.mouse.move(bounds.x + x * bounds.width, bounds.y + y * bounds.height)
  const rotation = () => cover.evaluate((element) => {
    const matrix = new DOMMatrix(getComputedStyle(element).transform)
    return [matrix.m13, matrix.m23, matrix.m33]
  })
  await point(0.9, 0.1)
  await p.waitForTimeout(320)
  assert.equal(await card.locator('.archive-rating svg path').count(), 1)
  assert.equal((await card.locator('.archive-rating').textContent()).trim(), '10')
  assert.match(await card.getAttribute('aria-label'), /Оценка 10 из 10/)
  assert(await card.locator('.archive-label').evaluate(row =>
    row.scrollWidth <= row.clientWidth && getComputedStyle(row).opacity === '1'))
  assert.equal(await p.locator('.archive-card[data-index="1"] .archive-rating').first().textContent().then(s => s.trim()), '6')
  assert.equal(await p.locator('.archive-card[data-index="2"] .archive-rating').count(), 0)
  assert.deepEqual(await card.locator('.archive-label > span, .archive-title').allTextContents().then(values => values.map(s => s.trim())), ['10', '2021', 'Тест 1'])
  assert.equal(await card.locator('.archive-creator, .archive-credit').count(), 0)
  assert(await card.locator('.archive-title').isVisible())
  const first = await rotation()
  await point(0.1, 0.9)
  await p.waitForTimeout(320)
  const second = await rotation()
  assert(first[0] * second[0] < 0 && first[1] * second[1] < 0)
  for (const [horizontal, vertical, facing] of [first, second]) {
    // At 80% of the travel both axes should be visibly stronger than the old 6° tilt.
    assert(Math.abs(horizontal) > 0.14 && Math.abs(horizontal) < 0.19)
    assert(Math.abs(vertical) > 0.1 && Math.abs(vertical) < 0.15)
    assert(facing > 0.96)
  }
  assert.deepEqual(await card.boundingBox(), bounds)
  await point(1.2, 0.5)
  await p.waitForTimeout(100)
  const returning = await rotation()
  assert(Math.abs(returning[0]) > 0 && Math.abs(returning[0]) < Math.abs(second[0]))
  await p.waitForFunction(() => getComputedStyle(document.querySelector('.archive-card[data-x="0"][data-y="0"] .archive-cover')).transform === 'none')
  await point(0.1, 0.2)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await point(0.8, 0.8)
  await p.waitForTimeout(100)
  assert.deepEqual(await rotation(), [0, 0, 1])
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.waitForTimeout(100)
  for (const delta of [6, -6]) {
    await point(delta > 0 ? 0.7 : 0.3, 0.3)
    await p.waitForTimeout(140)
    assert((await rotation())[2] < 1)
    await p.mouse.wheel(0, delta)
    await p.waitForTimeout(300)
    assert.deepEqual(await rotation(), [0, 0, 1])
  }
  // Cross cell boundaries on both axes. The visible card must move with the
  // layer and keep its own layout, even when offscreen neighbours are recycled.
  for (const sign of [1, -1]) {
    const travel = await card.evaluate(async (element, sign) => {
      const grid = element.closest('.archive-grid')
      const start = element.getBoundingClientRect()
      const style = element.style.cssText
      let previous = start
      const next = () => new Promise(resolve => requestAnimationFrame(resolve))
      for (let i = 0; i < 24 || grid.classList.contains('archive-gliding'); i++) {
        if (i > 180) throw Error('Grid did not settle')
        if (i < 24) {
          grid.dispatchEvent(new WheelEvent('wheel', {
            deltaX: 14 * sign, deltaY: 10 * sign, cancelable: true,
          }))
        }
        await next()
        const rect = element.getBoundingClientRect()
        if (!element.isConnected || element.style.cssText !== style) throw Error('Visible card relaid out')
        if ((rect.x - previous.x) * sign > .01 || (rect.y - previous.y) * sign > .01) {
          throw Error('Grid reversed during continuous scroll')
        }
        previous = rect
      }
      return [start.x - previous.x, start.y - previous.y]
    }, sign)
    assert(Math.abs(travel[0] - sign * 336) < .01)
    assert(Math.abs(travel[1] - sign * 240) < .01)
  }
  const state = () => p.locator('.archive-plane').getAttribute('style')
  const initial = await state()
  await point(0.85, 0.25)
  await p.mouse.down()
  await p.mouse.move(250, 220, { steps: 10 })
  assert.equal(await p.locator('.archive-cover[style*=transform]').count(), 0)
  await p.mouse.up()
  await p.waitForTimeout(500)
  assert.equal(p.url(), root + '/')
  assert.notEqual(initial, await state())
  for (const [x, y] of [
    [15000, 0],
    [0, 20000],
    [-14000, 0],
    [0, -12000],
  ]) {
    await p.mouse.wheel(x, y)
    await p.waitForTimeout(600)
    assert((await p.locator('.archive-card').count()) < 120)
    assert((await p.locator('.archive-card').count()) > 15)
  }
  await p.waitForSelector('.archive-gliding', { state: 'detached' })
  const pos = await state()
  await click('.archive-card[tabindex="0"]')
  await p.waitForSelector('#edit')
  await p.waitForSelector('#collection-view.gathering', { state: 'detached' })
  assert.equal(await p.locator('.gallery-expanded .gallery-pin').count(), 0)
  assert.equal(await p.locator('.gallery-expanded .gallery-card').count(), 1)
  assert.equal(await p.locator('.work, .gallery-open:visible').count(), 0)
  assert.equal(await p.getAttribute('#back', 'aria-label'), 'В архив')
  await checkActions(p)
  await shot('detail')
  await click('#back')
  await p.waitForSelector('#filter')
  assert.equal(await state(), pos)
  await click('#filter')
  assert.equal(await p.textContent('#filters label:has(input[value=film]) small'), '12')
  await p.uncheck('#filters input[value=film]')
  await p.keyboard.press('Escape')
  assert(await p.isHidden('#filters'))
  assert(await p.locator('#filter:focus.active').count())
  await click('#filter')
  await click('#all')
  assert.equal(await p.locator('.is-muted').count(), 0)
  const mounted = await p.locator('.archive-card').count()
  await click('#filter')
  for (const key of ['book', 'series', 'play'])
    await p.locator('#filters input[value=' + key + ']').uncheck()
  await click('#dismiss')
  assert.equal(await p.locator('.archive-card').count(), mounted)
  assert.equal(await state(), pos)
  await shot('muted')
  assert((await p.locator('.is-muted').count()) > 0)
  assert(
    await p
      .locator('.is-muted .archive-cover')
      .first()
      .evaluate(
        (e) =>
          getComputedStyle(e).filter === 'grayscale(1)' &&
          Number(getComputedStyle(e).opacity) < 1,
      ),
  )
  await click('#search')
  await p.fill('#search-box input', 'Тест 11')
  await centered()
  assert.equal(await p.innerText('#match-count'), '1 / 1')
  await click('.is-selected:not(.is-muted)[tabindex="0"]')
  await p.waitForSelector('#edit')
  await click('#back')
  await p.waitForSelector('#finder.expanded')
  assert.equal(await p.inputValue('#search-box input'), 'Тест 11')
  assert(await p.locator('#filter.active').count())
  await click('#clear')
  assert(await p.locator('.is-muted').count())
  await click('#search')
  await p.fill('#search-box input', 'Тест 1')
  await centered()
  assert.equal(await p.innerText('#match-count'), '1 / 11')
  assert.equal(
    await p.textContent('.is-selected[tabindex="0"] .archive-title'),
    'Тест 1',
  )
  await click('#next')
  await centered()
  assert.equal(await p.innerText('#match-count'), '2 / 11')
  await p.fill('#search-box input', 'нет такой записи')
  await p.waitForFunction(
    () => document.querySelector('#match-count')?.textContent === 'Нет совпадений',
  )
  await p.keyboard.press('Escape')
  await click('#add')
  await p.waitForSelector('#drawer[open]')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#drawer', { state: 'detached' })
  await click('#add')
  await p.waitForSelector('#drawer[open]')
  await p.waitForTimeout(380)
  const drawer = await p.locator('#drawer').boundingBox()
  assert(drawer.x > 0 && drawer.x + drawer.width === 1440)
  await p.mouse.click(100, 300)
  await p.waitForSelector('#drawer', { state: 'detached' })
  await click('#add')
  const step = key => click('[data-field="' + key + '"] summary')
  const progress = async n => {
    assert.equal(await p.textContent('.progress-count'), n + '/7')
    assert.equal(await p.locator('.step.done').count(), n)
    assert.equal(await p.locator('.step.done .panel-index svg').count(), n)
  }
  const checkSquare = async () => {
    const box = await p.locator('#chosen').boundingBox()
    const upload = await p.locator('#upload').boundingBox()
    assert(box.width === box.height && box.height === upload.height)
  }
  await checkSquare()
  assert.equal(await p.locator('#drawer [type=submit]').count(), 1)
  assert(await p.isVisible('#drawer .panel-foot [type=submit] svg'))
  assert(await p.isVisible('#drawer .panel-head #back'))
  assert(await p.locator('#title').evaluate(el => el === document.activeElement))
  assert.equal(await p.locator('.step[open]').count(), 0)
  assert.equal(await p.textContent('[data-field=creator] .panel-index'), '01')
  await progress(0)
  assert.equal(await p.textContent('#upload-label'), 'Загрузить')
  await p.fill('#title', 'Архив тест')
  await p.locator('[data-field=creator] summary').press('Enter')
  await click('[data-field=creator] .step-next')
  await p.fill('#year', '999')
  await step('thoughts')
  await click('#drawer [type=submit]')
  assert(await p.isVisible('#year'))
  await progress(0)
  await p.fill('#year', '2003')
  await step('thoughts')
  assert.equal(await p.innerText('[data-field=year] .step-preview'), '2003')
  await p.fill('#thoughts', 'невидимая мысль')
  await progress(2)
  await step('recommendation')
  await p.fill('#recommendation', 'совет другу')
  assert.equal(await p.locator('#type input').count(), 5)
  assert(await p.getByRole('radio', { name: 'Книга' }).isChecked())
  const typeRadio = (page, name) => page.getByRole('radio', { name, exact: true })
  const checkSelected = async (page, name) => {
    await page.waitForFunction(() => {
      const field = document.querySelector('#type')
      return field.getAnimations({ subtree: true }).length === 0
    })
    assert(await typeRadio(page, name).isChecked())
    const current = page.locator('#type input:checked ~ .type-name')
    assert(await current.evaluate(label => {
      const mark = label.querySelector('path')
      return getComputedStyle(label).opacity === '1' &&
        getComputedStyle(mark).strokeDashoffset === '0px' &&
        label.offsetWidth <= label.parentElement.clientWidth
    }))
  }
  await p.mouse.move(10, 10)
  await checkSelected(p, 'Книга')
  await shot('drawer-types')
  const play = typeRadio(p, 'Спектакль')
  await play.hover()
  await checkSelected(p, 'Книга')
  assert(await p.locator('#type input[value=play] ~ .type-name').evaluate(label =>
    getComputedStyle(label).opacity === '1' && label.offsetWidth <= label.parentElement.clientWidth))
  const film = typeRadio(p, 'Фильм')
  const restWidth = (await film.boundingBox()).width
  await film.hover()
  await p.waitForTimeout(380)
  assert((await film.boundingBox()).width > restWidth)
  await checkSelected(p, 'Книга')
  await p.locator('#type').screenshot({ path: 'output/playwright/type-preview.png' })
  await film.click()
  await p.mouse.move(10, 10)
  await checkSelected(p, 'Фильм')
  await film.press('ArrowLeft')
  await checkSelected(p, 'Книга')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await typeRadio(p, 'Книга').press('ArrowRight')
  await checkSelected(p, 'Фильм')
  assert.equal(await p.locator('#type').evaluate(el => el.getAnimations({ subtree: true }).length), 0)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await progress(3)
  assert.equal(await p.locator('#type + #rating-field .stars').count(), 1)
  assert.equal(await p.locator('.step').count(), 7)
  const star = n => p.getByRole('radio', { name: n + ' из 10', exact: true })
  assert.equal(await p.locator('.stars').getByRole('radio').count(), 10)
  assert.equal(await p.locator('.stars :checked').count(), 0)
  await star(7).hover()
  assert.equal(await p.locator('.stars .filled').count(), 7)
  assert.equal(await p.locator('.stars :checked').count(), 0)
  await star(7).click()
  await star(3).hover()
  assert.equal(await p.locator('.stars .filled').count(), 3)
  await p.locator('#rating-value').hover()
  assert.equal(await p.locator('.stars .filled').count(), 7)
  await progress(3)
  await click('#clear-rating')
  await progress(3)
  assert.equal(await p.locator('.stars :checked').count(), 0)
  await star(8).click()
  await p.keyboard.press('ArrowRight')
  assert(await star(9).isChecked())
  await step('activityDate')
  assert.equal(await p.textContent('#activity-label'), 'Дата просмотра')
  await click('#today-date')
  await progress(4)
  await click('#clear-date')
  assert(await p.locator('#today-date').evaluate(el => el === document.activeElement))
  assert(await p.locator('#activityDate').evaluate(el => el.value === '' && el.checkValidity()))
  await progress(3)
  await pickDate('2024-02-29')
  await progress(4)
  await step('activityDate')
  assert.match(await p.textContent('[data-field=activityDate] .step-preview'), /29 февраля 2024/)
  const labels = { series: 'Дата просмотра', play: 'Дата посещения', other: 'Дата события', book: 'Дата прочтения' }
  for (const [type, label] of Object.entries(labels)) {
    await p.check(`#type input[value="${type}"]`)
    assert.equal(await p.textContent('#activity-label'), label)
    assert.equal(await p.inputValue('#activityDate'), '2024-02-29')
    assert.equal(await p.locator('#rating-field select').count(), 0)
    assert(await star(9).isChecked())
  }
  await star(6).click()
  await p.locator('#rating-field').scrollIntoViewIfNeeded()
  await p.mouse.move(10, 10)
  await shot('stars')
  await p.setInputFiles('#file', file)
  await p.waitForSelector('#chosen img')
  await checkSquare()
  assert.equal(await p.locator('#alternatives, #choices button').count(), 0)
  assert.equal(await p.textContent('#upload-label'), 'Поменять')
  await click('#remove')
  assert.equal(await p.textContent('#upload-label'), 'Загрузить')
  await p.setInputFiles('#file', file)
  await p.waitForSelector('#chosen img')
  await shot('editor')
  await click('#drawer [type=submit]')
  const checkScore = async page => {
    const score = page.getByRole('img', { name: 'Оценка 6 из 10' })
    await score.waitFor()
    assert.equal(await score.locator('svg').count(), 10)
    assert.equal(await score.locator('.filled svg').count(), 6)
  }
  await p.waitForSelector('.gallery-rating')
  assert.equal((await p.textContent('.gallery-rating > button')).trim(), '6')
  assert.equal(await p.locator('.gallery-rating svg').count(), 1)
  assert.equal(await p.locator('.related').count(), 0)
  assert.equal(await p.getAttribute('.gallery-date time', 'datetime'), '2024-02-29')
  await shot('book-score')
  await click('#share')
  await checkScore(p)
  assert.match(await p.textContent('#create button'), /Скопировать локальную ссылку/)
  assert.match(await p.textContent('#create'), /только на этом/i)
  const view = p.viewportSize()
  const preview = await p.locator('#sample').boundingBox()
  assert((await p.locator('.options').boundingBox()).x >= preview.x + preview.width)
  await p.setViewportSize({ width: 320, height: 568 })
  assert(await p.isVisible('#switch-preview'))
  assert(!await p.isVisible('#sample'))
  await p.check('.options input[value=thoughts]')
  await click('#create button')
  assert.equal(await p.locator('#create input').count(), 0)
  assert((await p.innerText('#sample')).includes('невидимая'))
  assert(!await p.isVisible('.options'))
  await click('#switch-preview')
  await p.uncheck('.options input[value=thoughts]')
  const submitLink = await p.locator('#create button').boundingBox()
  assert(submitLink.y + submitLink.height <= 568 && submitLink.x + submitLink.width <= 320)
  await p.setViewportSize(view)
  await p.uncheck('.options input[value=rating]')
  assert.equal(await p.locator('#sample .score').count(), 0)
  await p.check('.options input[value=rating]')
  assert(!(await p.innerText('#sample')).includes('невидимая'))
  await click('#create button')
  const url = await p.locator('#create input').inputValue()
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await guest.goto(url)
  await guest.waitForSelector('.work')
  assert.equal(await guest.textContent('.work'), await p.textContent('#sample .work'))
  assert(await p.isDisabled('.options input[value=rating]'))
  assert.equal(await guest.locator('.related, .gallery-caption').count(), 0)
  assert(!(await guest.content()).includes('невидимая'))
  assert(!(await guest.content()).includes('2024-02-29'))
  assert((await guest.innerText('body')).toLowerCase().includes('совет другу'))
  assert.equal((await guest.request.get(root + '/api/entries')).status(), 401)
  await guest.screenshot({ path: 'output/playwright/guest.png' })
  await click('#back')
  await click('#edit')
  assert(await star(6).isChecked())
  assert.equal(await p.locator('.gallery-info #edit-panel [type=submit]').count(), 1)
  await checkSquare()
  await progress(4)
  assert.equal(await p.textContent('[data-field=thoughts] .step-preview'), 'невидимая мысль')
  const posterSelector = '.gallery-card[aria-current=true]'
  const originalCover = await p.getAttribute('#chosen img', 'src')
  assert.equal(await p.getAttribute(posterSelector + ' img', 'src'), originalCover)
  await click('#remove')
  assert(await p.isVisible(posterSelector + ' .blank'))
  await p.setInputFiles('#file', file)
  await p.waitForSelector('#chosen img')
  assert.equal(await p.getAttribute(posterSelector + ' img', 'src'), await p.getAttribute('#chosen img', 'src'))
  await click('#cancel-edit')
  await p.waitForSelector('#edit')
  assert.equal(await p.getAttribute(posterSelector + ' img', 'src'), originalCover)
  await click('#edit')
  assert.equal(await p.inputValue('#type input:checked'), 'book')
  assert.equal(await p.inputValue('#year'), '2003')
  assert.equal(await p.inputValue('#activityDate'), '2024-02-29')
  await p.check('#type input[value=play]')
  assert.equal(await p.textContent('#activity-label'), 'Дата посещения')
  await p.check('#type input[value=book]')
  await step('activityDate')
  await click('#clear-date')
  assert.equal(await p.inputValue('#activityDate'), '')
  await pickDate('2025-03-01')
  await p.locator('#rating-field').scrollIntoViewIfNeeded()
  await shot('book-rating')
  await click('#clear-rating')
  await step('recommendation')
  await p.fill('#recommendation', 'второй совет')
  await click('#edit-panel .panel-foot [type=submit]')
  await p.waitForSelector('#share')
  assert.match(await p.textContent('.gallery-rating > button'), /Оценить/)
  await guest.reload()
  await guest.waitForSelector('.work')
  assert((await guest.innerText('body')).toLowerCase().includes('совет другу'))
  await checkScore(guest)
  await click('#list button')
  await p.waitForSelector('#list button', { state: 'detached' })
  const gone = await guest.reload()
  assert.equal(gone.status(), 404)
  assert.match(gone.headers()['content-type'], /^text\/html/)
  assert.match(await guest.innerText('body'), /ссылка недоступна/i)
  assert.equal(await guest.locator('.work, #login, .archive-card').count(), 0)
  await click('#back')
  await click('#search')
  await p.fill('#search-box input', 'невидимая')
  await centered()
  assert.equal(await p.locator('.archive-card.is-selected').first().textContent().then(s => s.includes('невидимая')), false)
  await shot('one')
  await click('.archive-card.is-selected[tabindex="0"]')
  await click('#edit')
  await p.waitForSelector('.stars')
  assert.equal(await p.locator('.stars :checked').count(), 0)
  assert.equal(await p.inputValue('#activityDate'), '2025-03-01')
  await step('creator')
  await p.fill('#creator', 'Автор после правки')
  await click('#edit-panel .panel-foot [type=submit]')
  await p.waitForSelector('#share')
  await click('#back')
  await p.waitForSelector('#finder.expanded')
  assert.equal(await p.inputValue('#search-box input'), 'невидимая')
  await p.waitForSelector('.archive-card.is-selected')
  await click('#clear')
  await click('#add')
  await p.fill('#title', 'Архив тест')
  await p.check('#type input[value="book"]')
  await step('activityDate')
  await pickDate('2025-03-02')
  await step('thoughts')
  await p.fill('#thoughts', 'Новая мысль')
  await click('#drawer [type=submit]')
  await p.waitForSelector('#conflicts')
  assert.match(await p.textContent('#conflicts'), /дата прочтения/)
  await click('#open')
  await p.waitForSelector('#send')
  assert.equal(await p.inputValue('#activityDate'), '2025-03-01')
  assert((await p.inputValue('#thoughts')).includes('невидимая мысль'))
  assert((await p.inputValue('#thoughts')).includes('Новая мысль'))
  await p.goto(root)
  await p.waitForSelector('#add')
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('mobile')
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    storageState: await context.storageState(),
  })
  const phone = await mobile.newPage()
  await phone.setViewportSize({ width: 320, height: 568 })
  await phone.goto(root)
  await phone.waitForSelector('.archive-card')
  assert(await phone.locator('.archive-title').evaluateAll(titles => {
    const visible = titles.map(title => title.getBoundingClientRect())
      .filter(box => box.width && box.right > 0 && box.left < innerWidth)
    return visible.length >= 2 && visible.every(box => box.left >= 0 && box.right <= innerWidth)
  }))
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.waitForFunction(() => document.querySelector('#grid').clientWidth === 390)
  assert(await phone.locator('#header .brand').evaluate(brand => {
    const range = document.createRange()
    // The introductory animation adds decorative elements beside the text.
    range.selectNodeContents(brand.firstChild)
    const box = range.getBoundingClientRect()
    return range.getClientRects().length === 1 &&
      box.left >= document.querySelector('#filter').getBoundingClientRect().right &&
      box.right <= document.querySelector('#logout').getBoundingClientRect().left
  }))
  assert((await phone.locator('.archive-cover').first().boundingBox()).width > 74)
  assert(await phone.locator('.archive-title').first().evaluate(title => parseFloat(getComputedStyle(title).fontSize) >= 11))
  const actions = phone.locator('#archive-nav button')
  assert.equal(await actions.count(), 4)
  assert(await actions.evaluateAll(buttons => buttons.every(button => button.offsetHeight >= 44 && button.offsetWidth >= 44)))
  const cdp = await mobile.newCDPSession(phone)
  const before = await phone.locator('.archive-plane').getAttribute('style')
  for (const [type, x, y] of [
    ['touchStart', 280, 550],
    ['touchMove', 230, 460],
    ['touchMove', 110, 270],
    ['touchEnd', 0, 0],
  ]) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    })
  }
  await phone.waitForTimeout(500)
  assert.notEqual(
    before,
    await phone.locator('.archive-plane').getAttribute('style'),
  )
  assert.equal(phone.url(), root + '/')
  assert.equal(await phone.locator('.archive-cover[style*=transform]').count(), 0)
  await phone.locator('.archive-card[tabindex="0"]').tap()
  await phone.waitForSelector('#edit')
  await phone.waitForSelector('#collection-view.gathering', { state:'detached' })
  await checkActions(phone)
  await phone.locator('.gallery-row summary').last().tap()
  assert(await phone.locator('.gallery-row').last().evaluate(row => row.open))
  await phone.tap('#edit')
  await phone.tap('#delete')
  await phone.tap('#cancel-delete')
  await phone.tap('#cancel-edit')
  await phone.tap('.gallery-close')
  await phone.click('#search')
  await phone.fill('#search-box input', 'Тест 27')
  await centered(phone)
  await phone.click('#clear')
  await phone.click('#add')
  await phone.waitForSelector('#drawer[open]')
  await typeRadio(phone, 'Спектакль').tap()
  await checkSelected(phone, 'Спектакль')
  await phone.setViewportSize({ width: 320, height: 740 })
  await checkSelected(phone, 'Спектакль')
  assert(await phone.locator('#drawer .panel-scroll').evaluate(el => el.scrollWidth <= el.clientWidth))
  await phone.locator('#type').screenshot({ path: 'output/playwright/type-small.png' })
  await phone.setViewportSize({ width: 390, height: 844 })
  await typeRadio(phone, 'Фильм').tap()
  await checkSelected(phone, 'Фильм')
  await phone.screenshot({path: 'output/playwright/phone-types.png'})
  assert(await phone.isVisible('#type + #rating-field .stars'))
  await phone.getByRole('radio', { name: '10 из 10' }).tap()
  assert.equal(await phone.textContent('#rating-value'), '10 / 10')
  await phone.screenshot({ path: 'output/playwright/stars-mobile.png' })
  await phone.tap('#clear-rating')
  assert.equal(await phone.locator('.stars :checked').count(), 0)
  assert(
    await phone
      .locator('#drawer')
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  )
  await phone.tap('[data-field=recommendation] summary')
  await phone.locator('#recommendation').scrollIntoViewIfNeeded()
  assert(await phone.locator('#drawer .panel-scroll').evaluate(el => {
    const rect = el.getBoundingClientRect()
    return el.scrollTop > 0 && el.scrollWidth <= el.clientWidth &&
      rect.top >= document.querySelector('#drawer .panel-head').getBoundingClientRect().bottom &&
      rect.bottom <= document.querySelector('#drawer .panel-foot').getBoundingClientRect().top
  }))
  await phone.tap('#drawer #back')
  await phone.tap('#discard-draft')
  await phone.waitForSelector('#drawer', { state: 'detached' })
  await phone.tap('#collections')
  await phone.tap('#show-filter')
  await phone.waitForSelector('.gallery')
  await phone.waitForSelector('#collection-view.gathering', { state: 'detached' })
  await phone.tap('[data-mode=list]')
  await phone.waitForTimeout(800)
  const highlighted = phone.locator('.gallery-list [aria-current=true]')
  const initialId = await highlighted.getAttribute('data-entry-id')
  for (let i = 0; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: i ? 'touchMove' : 'touchStart',
      touchPoints: [{ x: 278 - 13 * i, y: 265 + i }],
    })
    await phone.waitForTimeout(14)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await phone.waitForTimeout(750)
  assert(await highlighted.isVisible())
  const highlightedId = await highlighted.getAttribute('data-entry-id')
  assert.notEqual(highlightedId, initialId)
  const currentCover = phone.locator('.gallery-card[aria-current=true]')
  assert.equal(await currentCover.getAttribute('data-entry-id'), highlightedId)
  await currentCover.tap()
  await phone.waitForSelector('#edit')
  assert.equal(new URL(phone.url()).hash, '#work/' + highlightedId)
  await mobile.close()
  await click('#logout')
  await p.waitForSelector('#login')
  await p.fill('#login input', password)
  await click('#login button')
  await p.waitForSelector('.archive-card')
  const headers = {
    'X-Archive-Key': await p.evaluate(() =>
      localStorage.getItem('archive-key'),
    ),
  }
  const entries = await (
    await context.request.get(root + '/api/entries', { headers })
  ).json()
  assert.equal(entries.length, 49)
  assert.equal(entries[0].thoughts, 'невидимая мысль')
  await p.goto(root + '/#edit/' + entries[0].id)
  await p.waitForSelector('#send')
  assert.equal(await p.inputValue('#activityDate'), '2025-03-01')
  await step('thoughts')
  await p.fill('#thoughts', 'Мой черновик')
  const writer = await context.request.put(
    root + '/api/entries/' + entries[0].id,
    {
      headers,
      data: { ...entries[0], creator: 'Правка из другой вкладки' },
    },
  )
  assert.equal(writer.status(), 200)
  await click('#edit-panel .panel-foot [type=submit]')
  await p.waitForSelector('#editor [role=alert]:not(:empty)')
  assert.equal(await p.inputValue('#thoughts'), 'Мой черновик')
  await click('#cancel-edit')
  await p.waitForSelector('#edit')
  assert(
    (await p.innerText('.gallery-expanded .gallery-creator'))
      .toLowerCase()
      .includes('правка из другой вкладки'),
  )
  await click('#share')
  await click('#create button')
  const active = await p.locator('#create input').inputValue()
  await click('#back')
  await click('#edit')
  await click('#delete')
  await click('#cancel-delete')
  assert.equal((await guest.request.get(active)).status(), 200)
  await click('#delete')
  await click('#confirm-delete')
  await p.waitForSelector('#add')
  assert.equal((await guest.request.get(active)).status(), 404)
  await p.reload()
  await p.waitForSelector('#add')
  const remaining = await (
    await context.request.get(root + '/api/entries', { headers })
  ).json()
  assert.equal(remaining.length, 48)
  assert(!remaining.some((item) => item.id === entries[0].id))
  assert.deepEqual(errors, [])
  console.log(
    'PASS hover tilt, reduced motion, continuous pan, grid, muted filters, centered search, restore, drawer, star rating, upload, edit, guest, snapshot, revoke, logout/login, deletion',
  )
} catch (e) {
  await shot('error')
  console.log(errors, p.url(), (await p.innerText('body')).slice(-500))
  throw e
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(resolve))
  rmSync(directory, { recursive: true })
}
