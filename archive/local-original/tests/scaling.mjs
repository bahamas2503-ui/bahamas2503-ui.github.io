import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { archive } from '../server/archive.mjs'
import { createArchiveServer } from '../server/index.mjs'

// Real HTTP + SQLite, synthetic text, no covers. Always use an isolated archive.
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({channel:'chrome'})
const median = values => Math.round(values.sort((a,b) => a-b)[1])
async function exercise(n) {
  const dir = mkdtempSync(join(tmpdir(), 'archive-scale-'))
  let server, p
  try {
    writeFileSync(join(dir,'seed.json'),JSON.stringify(Array.from({length:n}, (_,i) => ({
      title: 'Произведение ' + (i+1), creator: 'Автор', type: 'film', genres: [],
      description: 'Описание '.repeat(20), recommendation: 'Посмотреть',
      thoughts: i === n-1 ? 'Секрет ёжика' : 'Мысли'
    }))))
    const db = archive(dir)
    let last
    try {
      assert.equal(await db.importSeed(), n)
      last = db.list().at(-1)
    } finally { db.close() }
    server = createArchiveServer({ directory:dir })
    server.listen(0,'127.0.0.1')
    await once(server, 'listening')
    const host = 'http://127.0.0.1:' + server.address().port
    p = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'})
    p.setDefaultTimeout(8000)
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    const requests = []
    p.on('request', r => requests.push(r.method() + ' ' + new URL(r.url()).pathname))
    await p.goto(host)
    await p.fill('#login input', randomUUID())
    await p.click('#login button')
    await p.waitForSelector('.archive-card')
    assert(requests.includes('GET /api/catalog'))
    assert(!requests.some(r=>r.startsWith('GET /api/entries')))
    const cells = await p.locator('.archive-card').count()
    assert(cells < 100)
    if (n === 70) {
      const ids = await p.locator('.archive-card').evaluateAll(cards => Array.from(new Set(cards
        .map(c=>c.dataset.entryId))).slice(2,4))
      const firstPath = host + '/api/entries/' + ids[0]
      let release
      const gate = new Promise(resolve=>{ release=resolve })
      await p.route(firstPath, async route=>{ await gate; await route.continue() },{times:1})
      const seen = p.waitForRequest(firstPath)
      const choose = id => p.locator('.archive-card[data-entry-id="'+id+'"]').first().evaluate(el=>el.click())
      await choose(ids[0])
      await seen
      await p.waitForSelector('.gallery-info h2')
      await p.click('#back')
      await p.waitForURL(host+'/')
      await choose(ids[1])
      await p.waitForSelector('#edit')
      const delivered = p.waitForResponse(firstPath)
      release()
      await delivered
      assert.equal(p.url(),host+'/#work/'+ids[1])
      await p.click('#back')
      await p.waitForURL(host+'/')
    }
    await p.click('#search')
    const input = '#search-box input'
    const times = []
    for (let i=0; i<3; i++) {
      const ms = await p.evaluate(n => new Promise((resolve,reject) => {
        const input = document.querySelector('#search-box input')
        const status = document.querySelector('#match-count')
        const timeout = setTimeout(()=>reject(Error('Search timeout: '+status.textContent)),6000)
        const observer = new MutationObserver(() => {
          if (!status.textContent.endsWith('/ ' + n)) return
          observer.disconnect()
          clearTimeout(timeout)
          void document.querySelector('#suggestions').scrollHeight
          resolve(performance.now()-start)
        })
        observer.observe(status,{childList:true})
        const start = performance.now()
        input.value='произведение'
        input.dispatchEvent(new Event('input',{bubbles:true}))
        input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}))
      }), n)
      times.push(ms)
    }
    const options = await p.locator('#suggestions [role=option]').count()
    assert(options > 0 && options <= 80)
    await p.press(input,'ArrowUp')
    await p.press(input,'ArrowUp')
    assert.equal(await p.getAttribute(input,'aria-activedescendant'), 'result-'+(n-1))
    await p.press(input,'Enter')
    const result = '.archive-card.is-selected[tabindex="0"]'
    await p.waitForSelector(result)
    assert.equal(await p.getAttribute(result,'data-entry-id'),last.id)
    assert.equal(p.url(),host+'/')
    assert(await p.isHidden('#suggestions'))
    await p.click(result)
    await p.waitForFunction(()=>document.querySelector('#gallery-row-1 p')?.textContent==='Секрет ёжика')
    assert.equal(await p.textContent('.gallery-info h2'),last.title)
    assert.equal(await p.textContent('#gallery-row-1 p'),last.thoughts)
    await p.click('#back')
    await p.waitForSelector('#finder.expanded')
    await p.click(input)
    await p.fill(input,'Произведение')
    await p.press(input,'ArrowDown')
    await p.fill(input,'секрет ежика')
    await p.waitForFunction(()=>document.querySelector('#match-count').textContent==='1 / 1')
    assert.equal(await p.textContent('#suggestions b'),last.title)
    await p.click('#clear')
    if (n === 1000) {
      // A transient failure in the preview must not persist when the detail retry succeeds.
      await p.route('**/api/entries/*', r=>r.fulfill({status:503,json:{error:'Временная ошибка'}}),{times:1})
    }
    await p.click('#collections')
    await p.click('#show-filter')
    await p.waitForSelector('.gallery-mode')
    await p.waitForSelector('.gathering',{state:'detached'})
    if (n === 1000) {
      await p.waitForFunction(()=>document.querySelector('#gallery-row-1 p')?.textContent==='Временная ошибка')
      await p.click('.gallery-open')
      await p.waitForSelector('#edit')
      assert.equal(await p.textContent('#gallery-row-1 p'),'Мысли')
      await p.click('#back')
      await p.waitForSelector('.gallery-open')
    }
    const listTime = await p.evaluate(() => {
      const start = performance.now()
      document.querySelector('.gallery-mode [data-mode=list]').click()
      void document.querySelector('.gallery-list').scrollHeight
      return Math.round(performance.now()-start)
    })
    await p.waitForSelector('.gallery-list [aria-current=true]')
    const rows = await p.locator('.gallery-list button').count()
    assert(rows > 0 && rows <= 80)
    await p.focus('.gallery-list [aria-current=true]')
    await p.keyboard.press('End')
    const target = '[data-entry-id="'+last.id+'"]'
    await p.waitForSelector('.gallery-list '+target+'[aria-current=true]')
    const bounds = await p.locator('.gallery-list '+target).evaluate(el=>{
      const list = el.closest('nav').getBoundingClientRect()
      const rect = el.getBoundingClientRect()
      return { top:rect.top-list.top, bottom:list.bottom-rect.bottom, scroll:el.closest('nav').scrollTop, height:list.height }
    })
    assert(bounds.top>=-1 && bounds.bottom>=-1, JSON.stringify(bounds))
    await p.click('.gallery-list '+target)
    await p.waitForSelector('#edit')
    assert.equal(await p.textContent('.gallery-info h2'),last.title)
    await p.click('#back')
    await p.waitForSelector('.gallery-list')
    await p.click('.gallery-exit')
    await p.waitForSelector('#calendar')
    await p.setViewportSize({width:390,height:844})
    await p.waitForFunction(()=> document.querySelectorAll('.archive-card').length < 50)
    const mobileCells = await p.locator('.archive-card').count()
    await p.click('#calendar')
    await p.click('#calendar-pick')
    await p.waitForSelector('#calendar-results button')
    const calendar = await p.locator('#calendar-results button').count()
    assert(calendar > 0 && calendar <= 80)
    await p.press('#calendar-search','ArrowUp')
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.entryId),last.id)
    await p.keyboard.press('Enter')
    await p.click('#calendar-confirm')
    await p.waitForSelector('#calendar-works '+target)
    const saved = await p.evaluate(async id=>{
      const response = await fetch('/api/entries/'+id,{headers:{'X-Archive-Key':localStorage.getItem('archive-key')}})
      return response.json()
    },last.id)
    assert(saved.activityDate)
    for (const key of ['description','thoughts','recommendation']) assert.equal(saved[key],last[key])
    assert(!requests.includes('GET /api/entries'))
    assert.deepEqual(errors,[])
    console.log({n,cells,mobileCells,options,rows,calendar,searchMedianMs:median(times),listMs:listTime})
  } catch (error) {
    console.error(n, p?.url(), await p?.locator('body').innerText().then(s=>s.slice(-240)))
    throw error
  } finally {
    await p?.close()
    if (server) await new Promise(resolve=>server.close(resolve))
    rmSync(dir,{recursive:true})
  }
}
try {
  for (const n of [70,1000,10000]) await exercise(n)
} finally { await browser.close() }
