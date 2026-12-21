import { strict as assert } from 'node:assert'
import { chromium, webkit } from 'playwright'
import sharp from 'sharp'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { createArchiveServer } from '../server/index.mjs'

const dir = mkdtempSync(join(tmpdir(), 'archive-audit-'))
mkdirSync('output/playwright', { recursive: true })
const server = createArchiveServer({ directory: dir, dist: process.env.AUDIT_DIST })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
p.setDefaultTimeout(6500)
const errors = []
p.on('pageerror', e => errors.push(e.message))
const click = selector => p.click(selector)
const shot = name => p.screenshot({path:'output/playwright/audit-' + name + '.png'})
const submit = '#editor [type=submit]'
const title = 'Запись без обложки'
async function delayedSave(method, fail = false) {
  const started = Promise.withResolvers()
  const resume = Promise.withResolvers()
  let calls = 0
  const path = method === 'POST' ? '**/api/entries' : '**/api/entries/*'
  const intercept = async route => {
    if (route.request().method() !== method) return route.continue()
    calls++
    started.resolve()
    await resume.promise
    if (fail) return route.fulfill({status:503, json:{error:'Временная ошибка'}})
    return route.continue()
  }
  await p.route(path, intercept)
  await click(submit)
  try {
    await Promise.race([started.promise, p.waitForTimeout(3000).then(()=>assert.fail('save missing'))])
    assert.equal((await p.textContent(submit)).trim(), 'Сохраняю…')
    for (const selector of ['#title', '#thoughts', submit, '#back']) assert(await p.isDisabled(selector), selector)
    await p.evaluate(()=>document.querySelector('#editor').requestSubmit())
    await p.waitForTimeout(250)
    assert.equal(calls, 1)
  } finally { resume.resolve() }
  await p.waitForSelector(fail ? '#editor [role=alert]:not(:empty)' : '#edit')
  await p.unroute(path, intercept)
}
try {
  await p.route('**/api/covers?*', route => route.fulfill({ json: [] }))
  await p.goto(host)
  await p.fill('#login input', randomUUID())
  await click('#login button')
  await p.waitForSelector('#empty')
  assert.equal(await p.locator('#empty button, #add').count(),1)
  await click('#add')
  await p.fill('#title', title)
  await click('.step[data-field=thoughts] summary')
  await p.fill('#thoughts','Личная заметка')
  await delayedSave('POST', true)
  assert.equal(await p.inputValue('#thoughts'),'Личная заметка')
  assert(await p.isEnabled('#title'))
  await click(submit)
  await p.waitForSelector('.gallery-add-cover')
  await p.setViewportSize({width:320,height:568})
  await p.waitForTimeout(900)
  await shot('blank-mobile')
  for (const id of ['#edit','#add-to-collection','#share']) {
    await p.locator(id).scrollIntoViewIfNeeded()
    const b = await p.locator(id).boundingBox()
    assert(b.y>=0 && b.y+b.height<=568, id)
  }
  await p.setViewportSize({width:1440,height:900})
  await click('#share')
  await p.waitForSelector('#sample h1:first-child')
  assert.equal(await p.locator('#sample .poster').count(),0)
  assert(!(await p.textContent('#sample')).includes('Личная заметка'))
  assert.match(await p.textContent('#create button'), process.env.AUDIT_DIST ? /Создать ссылку и скопировать/ : /Скопировать локальную ссылку/)
  await click('#create button')
  await p.waitForSelector('#create input')
  const url = await p.inputValue('#create input')
  if (process.env.AUDIT_DIST) {
    assert.equal(new URL(url).origin,'https://127.example.org')
    assert(!/только на этом компьютере/i.test(await p.textContent('#create')))
    console.log('PASS configured public hostname')
  } else {
    assert.equal(new URL(url).origin,host)
    const guest = await browser.newPage()
    guest.setDefaultTimeout(5000)
    await guest.route('**/api/public/*',async r=>{
      const response = await r.fetch()
      const json = await response.json()
      await r.fulfill({ json:{...json,expiresAt:json.now+1600} })
    })
    await guest.goto(url)
    await guest.waitForSelector('.work h1:first-child')
    assert.equal(await guest.locator('.poster').count(),0)
    assert(!(await guest.textContent('body')).includes('Личная заметка'))
    await guest.waitForSelector('.unavailable h1')
    const message = await guest.textContent('.unavailable')
    assert(!(await guest.textContent('body')).includes(title))
    assert.equal((await guest.goto(host + '/s/invalid')).status(),404)
    assert.equal(await guest.textContent('.unavailable'),message)
    await guest.close()
    await click('#back')
    await p.waitForSelector('.gallery-add-cover')
    await click('.gallery-close')
    await click('#add')
    await p.fill('#title',title)
    await click(submit)
    await p.waitForSelector('#editor dialog[open]')
    assert.equal(await p.locator('#match .blank').count(),0)
    await click('#cancel')
    await click('#drawer #back')
    await click('#discard-draft')
    await click('.archive-card[tabindex="0"]')
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'), click('.gallery-add-cover')])
    const png = await sharp({create:{width:80,height:120,channels:4,background:{r:255,g:255,b:255,alpha:0.3}}}).png().toBuffer()
    await chooser.setFiles({name:'test.png',mimeType:'image/png',buffer:png})
    await p.waitForSelector('#chosen img')
    assert(!await p.isVisible('#chosen img.opaque-cover'))
    await p.setInputFiles('#file','data/covers/b01.jpg')
    await p.waitForSelector('#chosen img.opaque-cover')
    assert(!await p.isVisible('.gallery-add-cover svg'))
    assert.equal(await p.locator('#chosen img').evaluate(img=>getComputedStyle(img).outlineOffset),'-1px')
    await delayedSave('PUT')
    await p.waitForSelector('.gallery-card img.opaque-cover')
    console.log('PASS empty archive, save lock, retry, guest expiry, blank cover, duplicate, upload')
  }
  if (!process.env.AUDIT_DIST) await checkSearchAndHover()
  assert.deepEqual(errors,[])
} catch(error) {
  await shot('error')
  console.error(errors,p.url().split('#').pop().split('/')[0])
  throw error
} finally {
  await browser.close()
  await new Promise(resolve=>{ server.close(resolve); server.closeAllConnections() })
  rmSync(dir,{recursive:true})
}

async function checkSearchAndHover() {
  // Reproduce the audit's search and edge-hover geometry with its 52 entries.
  const entries = JSON.parse(readFileSync('data/seed.json','utf8')).map(e=>({
    ...e, id:randomUUID(), cover:'/api/images/'+basename(e.cover), genres:e.genres || [],
    rating:8, creator:e.creator || '', description:e.description || '', thoughts:'', recommendation:'', updatedAt:Date.now()
  }))
  await p.route('**/api/catalog',r=>r.fulfill({ json:entries.map(({description,thoughts,recommendation,...row})=>row) }))
  await p.route('**/api/search',r=>r.fulfill({ json:entries.filter(e=>e.title.includes(r.request().postDataJSON().query)).map(e=>({id:e.id,rank:2})) }))
  await p.route('**/api/entries/*',r=>r.fulfill({ json:entries.find(e=>r.request().url().endsWith('/'+e.id)) }))
  await p.route('**/api/images/*',r=>r.fulfill({ path:'data/covers/'+basename(new URL(r.request().url()).pathname) }))
  await p.goto(host + '/')
  await p.reload()
  await click('#search')
  await p.fill('#search-box input','Гарри Поттер')
  await p.waitForTimeout(800)
  for (const width of [320,390,960,961,1024,1440]) {
    await p.setViewportSize({width,height:900})
    await p.waitForTimeout(450)
    assert.equal(await p.textContent('#match-count'),'1 / 15')
    const field = p.locator('#search-box input')
    assert(await field.evaluate(e=>e.clientWidth>=e.scrollWidth-1), 'clipped query at '+width)
    for (const id of ['#prev','#next','#clear','#logout','#filter']) {
      const control = p.locator(id)
      assert(await control.evaluate(e=>{
        const b=e.getBoundingClientRect()
        return b.x>=0 && b.right<=innerWidth+1 && e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
      }),id+' clipped at '+width)
    }
    if (width===320 || width===961) await shot('search-'+width)
  }
  await click('#next')
  await p.waitForTimeout(1100)
  const pos = await p.evaluate(()=>Array.from(document.querySelectorAll('.archive-card:not(.is-selected)'))
    .map(n=>n.getBoundingClientRect()).find(r=>r.x>150&&r.y>145&&r.right<innerWidth-150&&r.bottom<innerHeight-100))
  await p.mouse.move(pos.x+20,pos.y+20)
  await p.waitForTimeout(350)
  for (const selector of ['.archive-card.is-selected','.archive-card:hover']) {
    assert(await p.locator(selector).first().evaluate(e=>['::before','::after'].every(s=>getComputedStyle(e,s).opacity==='1')))
  }
  await click('#clear')
  await click('#collections')
  await click('#show-filter')
  await p.waitForSelector('.gallery')
  await p.waitForSelector('.gathering',{state:'detached'})
  await click('[data-mode=list]')
  await p.waitForTimeout(1100)
  const item = p.locator('.gallery-card[data-index="7"]')
  const box = await item.boundingBox()
  await p.mouse.move(box.x+40,box.y+80)
  await p.waitForTimeout(500)
  await shot('edge')
  assert(await item.evaluate(n=>{
    const track=n.parentElement
    const bounds=track.getBoundingClientRect()
    const cut=parseFloat(getComputedStyle(track).getPropertyValue('--row-top'))
    const rect=n.getBoundingClientRect()
    return n.classList.contains('is-lifted') && rect.y>bounds.y+cut+7 && rect.bottom<bounds.bottom-7 &&
      ['::before','::after'].every(s=>getComputedStyle(n,s).opacity==='1')
  }))
  const id = await item.getAttribute('data-entry-id')
  await p.mouse.click(box.x+40,box.y+80)
  await p.waitForSelector('#edit')
  assert.equal(await p.getAttribute('.gallery-card[aria-current=true]','data-entry-id'),id)
  console.log('PASS search sizing and hover, edge markers and click')
}
