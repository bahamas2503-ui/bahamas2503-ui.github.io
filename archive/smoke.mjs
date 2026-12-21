import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
for (const mobile of [false,true]) {
 const b=await (mobile?webkit.launch():chromium.launch({channel:'chrome'}))
 const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile})
 const base='https://demo.test/archive-pages/'
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 await p.route('**/*',async r=>{
 const url=r.request().url().split('#')[0]
 if(!url.startsWith(base)){errors.push(url);return r.abort()}
 try {await r.fulfill({path:resolve('docs',url.slice(base.length)||'index.html')})}catch{errors.push(url);await r.abort()}
 })
 p.setDefaultTimeout(4500)
 try{
 await p.goto(base)
 assert.equal(await p.locator('#login input,.tunnel-cursor').count(),0)
 await p.getByRole('button',{name:/Войти без пароля/i}).click()
 await p.waitForSelector('.archive-card img')
 await p.waitForTimeout(650)
 await p.screenshot({path:'grid'+mobile+'.png'})
 await p.click('.archive-card[data-x="0"][data-y="0"]')
 await p.click('.gallery-rating > button')
 await p.click('[data-rating="8"]')
 await p.waitForSelector('.gallery-rating.rated')
 await p.reload()
 await p.waitForSelector('.gallery-rating.rated')
 await p.goto(base)
 await p.reload()
 await p.click('#collections')
 await p.click('#show-filter')
 await p.waitForSelector('.gallery-open')
 await p.goto(base)
 await p.reload()
 await p.click('#add')
 await p.fill('#title','Тест')
 await p.click('#editor [type=submit]')
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('archive-demo-v1:/archive-pages/'))?.entries.length===51)
 assert.deepEqual(errors,[])
 console.log('PASS',mobile)
 }catch(e){console.log(e.message,p.url(),(await p.locator('body').innerText()).slice(-400));process.exitCode=1}finally{await b.close()}
}
