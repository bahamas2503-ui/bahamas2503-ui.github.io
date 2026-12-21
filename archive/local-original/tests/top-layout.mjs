import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { archive } from '../server/archive.mjs'
import { createArchiveServer } from '../server/index.mjs'

const dir = mkdtempSync(join(tmpdir(), 'top-layout-'))
const films = JSON.parse(readFileSync('data/seed.json','utf8')).filter(e => e.type === 'film')
const sample = [
  { ...films.find(e => e.title.endsWith('Дары Смерти. Часть 2')), rating: 3 },
  { ...films.find(e => e.title === 'Хамнет'), rating: null },
  { type: 'book', title: 'Книга без обложки', rating: 10 }
]
symlinkSync(realpathSync('data/covers'), join(dir,'covers'))
writeFileSync(join(dir,'seed.json'),JSON.stringify(sample))
const db = archive(dir)
await db.importSeed()
const top = db.tops.save(null, {name:'Лето 2026', intro:'', limit:10,
  items:db.catalog().map(entry=>({entryId:entry.id, comment:''}))})
db.close()
const server = createArchiveServer({ directory:dir })
server.listen(0,'127.0.0.1')
await once(server,'listening')
const host = 'http://127.0.0.1:' + server.address().port
const password = randomUUID()
mkdirSync('output/tops', {recursive:true})

async function measure(page) {
  return page.evaluate(async () => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect()
    const img = document.querySelector('.top-art img')
    if (img) await img.decode()
    await Promise.all(document.querySelector('.top-work').getAnimations().map(a=>a.finished))
    const poster = rect('.top-art .poster')
    const center = r => r.x + r.width / 2
    const caption = [...document.querySelectorAll('.top-captions > :not([aria-hidden]) > *')]
    const offset = Math.max(...caption.map(el=>Math.abs(center(el.getBoundingClientRect())-center(poster))))
    return { top:poster.y, bottom:poster.bottom, rank:rect('.top-rank').top,
      title:caption[0].getBoundingClientRect().top, controls:rect('.top-controls').top, offset }
  })
}
try {
  for (const [engine,width,height] of [[chromium,1440,900],[webkit,1792,920],[webkit,390,844],[webkit,320,620]]) {
    const mobile = width < 760
    const browser = await engine.launch(engine === chromium ? {channel:'chrome'} : {})
    try {
      const p = await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile})
      p.setDefaultTimeout(5000)
      await p.goto(host+'/#top/'+top.id)
      await p.fill('#login input',password)
      await p.click('#login button')
      await p.waitForSelector('.top-rank')
      const positions = []
      for (let i=0;i<3;i++) {
        if(i) await p.click('.top-controls button:last-child')
        positions.push(await measure(p))
        if (i<2) await p.screenshot({path:'output/tops/aligned-'+width+'-'+i+'.png'})
      }
      console.log(width, 'poster Y', positions.map(item=>item.top), 'caption offset', positions.map(item=>item.offset))
      for (const item of positions) {
        for (const key of ['top','bottom','rank','title','controls']) {
          assert(Math.abs(item[key]-positions[0][key]) < 1, key+' moved')
        }
        assert(item.offset >= 0 && item.offset < 1, 'caption off center')
      }
    } finally { await browser.close() }
  }
} finally {
  server.closeAllConnections()
  await new Promise(resolve=>server.close(resolve))
  rmSync(dir,{recursive:true})
}
