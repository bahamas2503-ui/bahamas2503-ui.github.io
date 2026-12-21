import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { archive } from '../server/archive.mjs'
import { createArchiveServer } from '../server/index.mjs'

const dir = mkdtempSync(join(tmpdir(), 'archive-review-'))
const out = 'output/diary-polish/'
mkdirSync(out,{recursive:true})
const work = {type:'book',title:'Поменяй воду цветам', creator:'Валери Перрен',year:2018}
if (existsSync('data/covers/b02.jpg')) {
  mkdirSync(join(dir,'covers'))
  copyFileSync('data/covers/b02.jpg', join(dir,'covers/b02.jpg'))
  work.cover = '/seed/covers/b02.jpg'
}
writeFileSync(join(dir,'seed.json'),JSON.stringify([work]))
const store = archive(dir)
await store.importSeed()
let [entry] = store.list()
let selected
const intro = 'Удивительно, как много можно узнать о людях по тому, какие цветы они выбирают и как за ними ухаживают. Особенно запомнилась сцена, в которой Виолетта встречает гостей и предлагает им чай. За этим простым жестом чувствуется целая жизнь.'
for (let i=0;i<14;i++) {
  const end = i===6 ? 'Думаю о том, как она создаёт уют в таком неожиданном месте.' : 'Об этом стоит подумать ещё.'
  const result = store.saveNote(entry.id, {
    date:'2026-12-17', text:intro+'\n\n'+end, updatedAt:entry.updatedAt
  })
  if (i===6) selected=result.id
  entry=result.entry
}
const other = store.notes(entry.id)[0].id
const onCard = store.share(entry.id,{noteId:other,fields:['thoughts'],updatedAt:entry.updatedAt})
const shared = store.share(entry.id,{noteId:selected,fields:['thoughts'],updatedAt:entry.updatedAt})
store.close()
const server = createArchiveServer({directory:dir})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const host='http://127.0.0.1:'+server.address().port
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({channel:'chrome'})
const p = await browser.newPage({viewport:{width:844,height:390}, locale:'ru-RU'})
const errors = []
p.on('pageerror', e=>errors.push(e.message))
p.setDefaultTimeout(8000)
const shot = name=>p.screenshot({path:out+name+'.png'})
try {
  await p.goto(host)
  await p.fill('#login input',randomUUID())
  await p.click('#login button')
  await p.click('#diary')
  await p.waitForSelector('.diary-note')
  await p.locator('#diary-view').evaluate(host=>host.scrollTop=600)
  await p.waitForTimeout(300)
  const visible = await p.evaluate(()=>({
    monthTop:document.querySelector('.diary-index nav').getBoundingClientRect().top,
    searchBottom:document.querySelector('.diary-search').getBoundingClientRect().bottom,
    area:innerHeight-document.querySelector('.diary-index nav').getBoundingClientRect().bottom
  }))
  console.log(visible)
  assert(visible.monthTop>=0 && visible.searchBottom<0 && visible.area>=280)
  await shot('landscape')
  await p.click('.diary-index nav button:nth-child(2)')
  assert(await p.locator('#diary-view').evaluate(node=>node.scrollTop<120))
  await p.setViewportSize({width:390,height:844})
  await p.fill('.diary-index input','СОЗДАЕТ   УЮТ')
  await p.waitForSelector('.diary-fragment mark')
  assert.equal(await p.textContent('.diary-fragment mark'),'создаёт уют')
  await shot('search')
  await p.click('.diary-note')
  const trash = '#notes-panel article[aria-current] .note-remove'
  const modal = p.locator('#note-delete-dialog')
  const toggle = modal.locator('input')
  const list = p.locator('#notes-panel .panel-scroll')
  const offset = ()=>list.evaluate(node=>node.scrollTop)
  await p.waitForSelector(trash)
  await p.waitForTimeout(400)
  const position = await offset()
  assert(position>1000)
  await p.click(trash)
  await p.waitForTimeout(250)
  assert(await toggle.isVisible())
  assert(!(await toggle.isChecked()))
  await shot('links')
  await modal.getByText('Показать полностью').click()
  assert((await p.textContent('#note-delete-text')).endsWith('неожиданном месте.'))
  assert(await p.locator('#note-delete-text').evaluate(el=>el.clientHeight>=el.scrollHeight-1))
  await toggle.check()
  await p.keyboard.press('Escape')
  assert.equal(await offset(),position)
  assert.equal((await p.request.get(host+shared.url)).status(),200)
  await p.setViewportSize({width:1440,height:900})
  await p.emulateMedia({colorScheme:'dark'})
  await p.locator(trash).evaluate(el=>el.closest('article').scrollIntoView({block:'start'}))
  await p.click(trash)
  assert(!(await toggle.isChecked()))
  await p.waitForTimeout(220)
  await shot('desktop')
  await toggle.check()
  const before = await offset()
  await modal.getByRole('button',{name:'Удалить',exact:true}).click()
  await p.waitForFunction(()=>document.querySelectorAll('#notes-panel article').length===13)
  await p.waitForTimeout(400)
  assert.equal(await offset(),before)
  assert.equal((await p.request.get(host+shared.url)).status(),404)
  await p.click('#notes-panel .panel-close')
  await p.getByText(/Ничего не найдено/).waitFor()
  await p.fill('.diary-index input','')
  await p.locator('.diary-note').first().click()
  await p.click('.notes-source button')
  await p.waitForSelector('.gallery-owner #list .row')
  await p.click('#gallery-row-1 summary')
  await p.locator('#notes-panel article .note-remove').first().click()
  await toggle.check()
  await modal.getByRole('button',{name:'Удалить',exact:true}).click()
  await p.waitForFunction(()=>document.querySelectorAll('#notes-panel article').length===12)
  await p.click('#notes-panel .panel-close')
  await p.waitForSelector('.gallery-owner #list:empty', {state:'attached'})
  assert.equal((await p.request.get(host+onCard.url)).status(),404)
  assert.deepEqual(errors,[])
  console.log('PASS contextual search, sticky months, full text, cancel, scroll preservation and access revocation')
} catch(error) {
  await shot('failure')
  throw error
} finally {
  await browser.close()
  await new Promise(resolve=>server.close(resolve))
  rmSync(dir,{recursive:true,force:true})
}
