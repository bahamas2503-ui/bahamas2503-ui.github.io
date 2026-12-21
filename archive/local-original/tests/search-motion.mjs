import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { archive } from '../server/archive.mjs'
import { createArchiveServer } from '../server/index.mjs'

const dir = mkdtempSync(join(tmpdir(), 'search-motion-'))
mkdirSync(join(dir,'covers'))
copyFileSync('data/covers/b01.jpg',join(dir,'covers','b01.jpg'))
const data = Array.from({length:60},(_,i)=>({
  title:'Книга '+(i+1), type:'book', creator:'Автор',
  ...(i===3 ? {cover:'/seed/covers/b01.jpg',thoughts:'Впечатление'} : {})
}))
writeFileSync(join(dir,'seed.json'),JSON.stringify(data))
const db = archive(dir)
await db.importSeed()
const item = db.list()[3]
db.close()
const server = createArchiveServer({directory:dir})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const host = 'http://127.0.0.1:'+server.address().port
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({channel:'chrome'})
const field = '#search-box input'
const target = '.archive-card.is-selected[tabindex="0"]'
const errors = []
const password = randomUUID()
function pauseRequest(page,path) {
  let release
  const gate = new Promise(resolve=>{ release=resolve })
  return page.route(host+path,async route=>{ await gate; await route.continue() },{times:1}).then(()=>release)
}
try {
  for (const width of [1440,390]) {
    const mobile = width===390
    const p = await browser.newPage({viewport:{width,height:844},hasTouch:mobile})
    p.setDefaultTimeout(6000)
    p.on('pageerror',e=>errors.push(e.message))
    const click = selector => mobile ? p.tap(selector) : p.click(selector)
    const closed = async () => {
      assert.equal(await p.getAttribute('#search','aria-expanded'),'false')
      assert.equal(await p.inputValue(field),'')
      assert(await p.isHidden('#suggestions'))
      assert.equal(await p.locator('.archive-card.is-selected').count(),0)
    }
    await p.goto(host)
    await p.fill('#login input', password)
    await click('#login button')
    await click('#search')
    await p.fill(field,'Книга')
    await click('#result-3')
    await p.waitForFunction(()=>{
      const r = document.querySelector('.archive-card.is-selected[tabindex="0"]')?.getBoundingClientRect()
      const grid = document.querySelector('#grid').getBoundingClientRect()
      return r && !document.querySelector('.archive-gliding') &&
        Math.abs(r.x+r.width/2-grid.width/2-grid.x)<1 &&
        Math.abs(r.y+r.height/2-grid.height/2-grid.y)<1
    })
    assert.equal(p.url(),host+'/')
    assert.equal(await p.getAttribute(target,'data-entry-id'),item.id)
    assert(await p.isHidden('#suggestions'))
    assert(await p.locator(target).evaluate(el=>['::before','::after'].every(s=>getComputedStyle(el,s).opacity==='1')))
    await click(field)
    await p.waitForSelector('#result-3[aria-selected=true]')
    await click('#result-3')
    await p.waitForFunction(()=>document.querySelector('.is-selected[tabindex="0"] img')?.naturalWidth)
    const releaseText = await pauseRequest(p,'/api/entries/'+item.id)
    const releaseImage = await pauseRequest(p,item.cover)
    try {
      await p.evaluate(()=>document.addEventListener('click',()=>{
        const card = document.querySelector('.single-work .gallery-card')
        const animation = card.getAnimations()[0]
        const duration = animation.effect.getTiming().duration
        const sizes = [0, 100, duration / 2, duration * .75, duration].map(time => {
          animation.currentTime = time
          return card.getBoundingClientRect().width
        })
        animation.currentTime = 0
        const slideTime = selector => document.querySelector(selector).getAnimations()
          .find(a => !(a instanceof CSSAnimation))?.effect.getTiming().duration
        window.opening = {duration, sizes, panel:slideTime('.gallery-info'), title:slideTime('#header .brand')}
      },{once:true}))
      await click(target)
      await p.waitForSelector('.single-work .gallery-card canvas')
      assert(await p.isDisabled('#edit'))
      const {duration, sizes, panel, title} = await p.evaluate(()=>window.opening)
      // Check the production bundle, where CSS milliseconds may be minified to seconds.
      assert(panel >= 200 && panel <= 300)
      if (!mobile) assert.equal(title, panel)
      const [start, early, middle, late, end] = sizes
      const progress = size => (size - start) / (end - start)
      console.log(width, 'opening duration', duration, 'widths', sizes.map(Math.round))
      assert(duration >= 450 && duration <= 550)
      assert(start < early && early < middle && middle < late && late < end)
      assert(progress(early) > .05 && progress(early) < .25)
      assert(progress(middle) > .5 && progress(middle) < .8)
      assert(end - late < late - middle)
    } finally { releaseText(); releaseImage() }
    await p.waitForSelector('#edit:enabled')
    await p.waitForSelector('.gallery-card canvas',{state:'detached'})
    assert.equal(await p.textContent('#gallery-row-1 p'),item.thoughts)
    await click('#back')
    await p.waitForSelector('#finder.expanded')
    assert.equal(await p.inputValue(field),'Книга')
    assert.equal(await p.textContent('#match-count'),'4 / 60')
    assert.equal(await p.getAttribute(target,'data-entry-id'),item.id)
    await click('#clear')
    await closed()
    await p.waitForSelector('.in-transit, .transfer-paper, .returning',{state:'detached'})
    await click('#search')
    const releaseSearch = await pauseRequest(p,'/api/search')
    try {
      const sent = p.waitForRequest(host+'/api/search')
      await p.fill(field,'Книга')
      await sent
      await click('#filter')
      await p.waitForSelector('#filters')
    } finally { releaseSearch() }
    await click('#dismiss')
    await closed()
    await click('#search')
    await p.fill(field,'Книга')
    await p.waitForSelector('#result-0')
    await p.waitForSelector('.archive-gliding',{state:'detached'})
    const pt = await p.evaluate(()=>{
      const clear = (x,y)=>document.elementFromPoint(x,y)?.id==='grid'
      for(let y=440;y<680;y+=16) for(let x=40;x<innerWidth-40;x+=16)
        if([-30,0,30].every(dx=>[-30,0,30].every(dy=>clear(x+dx,y+dy)))) return {x,y}
    })
    assert(pt)
    await p.evaluate(()=>document.addEventListener('click',event=>{window.hit=event.target.id || event.target.className},{capture:true,once:true}))
    if (mobile) await p.touchscreen.tap(pt.x,pt.y)
    else await p.mouse.click(pt.x,pt.y)
    assert.equal(await p.evaluate(()=>window.hit),'grid',JSON.stringify(pt)+' '+p.url())
    await closed()
    await p.emulateMedia({reducedMotion:'reduce'})
    await click('#search')
    await p.fill(field,'Книга 4')
    await p.press(field,'Enter')
    await p.waitForSelector(target+':focus')
    await p.keyboard.press('Enter')
    await p.waitForSelector('#edit')
    assert.equal(await p.locator('.gathering, .transfer-paper').count(),0)
    await click('#back')
    await p.waitForURL(host+'/')
    await p.reload()
    await p.waitForSelector('.archive-card')
    await p.evaluate(({mobile,id})=>{
      const fetchData = window.fetch
      const wait = new Promise(resolve=>{ window.unblock=resolve })
      const path='/api/entries/'+id
      window.fetch = async (url,options)=>{
        const shares = url===path+'/shares'
        if (!shares && url!==path) return fetchData(url,options)
        if (shares===mobile) await wait
        return new Response(JSON.stringify({error:shares?'Ошибка ссылок':'Ошибка карточки'}),{status:503})
      }
    },{mobile,id:item.id})
    await click('#search')
    await p.fill(field,item.title)
    await click('#result-0')
    try {
      await click(target)
      await p.waitForSelector('.gallery-owner > [role=alert]:not(:empty)',{state:'attached'})
    } finally { await p.evaluate(()=>window.unblock()) }
    await p.waitForFunction(()=>document.querySelectorAll('.gallery-owner > [role=alert]:not(:empty)').length===2)
    assert(await p.isDisabled('#share'))
    await Promise.all([p.waitForEvent('load'),click('.gallery-owner > [role=alert] button')])
    await p.waitForSelector('#edit:enabled')
    assert.equal(await p.textContent('#gallery-row-1 p'),item.thoughts)
    await p.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS outside click, tap, Enter, filter, delayed search, thumbnail and text, motion, return')
} finally {
  await browser.close()
  await new Promise(resolve=>server.close(resolve))
  rmSync(dir,{recursive:true})
}
