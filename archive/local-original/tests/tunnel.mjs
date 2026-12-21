import { createArchiveServer } from '../server/index.mjs'
import { strict as assert } from 'node:assert'
import sharp from 'sharp'
import { chromium, webkit } from 'playwright'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
const dir = mkdtempSync(tmpdir() + '/tunnel-')
const server = createArchiveServer({ directory: dir })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const engine = process.env.WEBKIT ? 'webkit' : 'chrome'
const browser = process.env.WEBKIT
  ? await webkit.launch()
  : await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = [],
    urls = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => urls.push(r.url()))
  p.setDefaultTimeout(7500)
  const password = randomUUID()
  mkdirSync('output/playwright', { recursive: true })
  const shot = async (n) =>
    p.screenshot({ path: 'output/playwright/login-' + engine + '-' + n + '.png' })
  await p.goto(host)
  await p.waitForSelector('#login')
  await p.waitForTimeout(600)
  await shot('setup')
  assert(
    urls.every((u) => u.startsWith(host) && !u.includes('/entries') && !u.includes('/api/images')),
  )
  await p.waitForSelector('.tunnel canvas.ready')
  const pose = async () =>
    (await p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 500 } })).toString('base64')
  const first = await pose()
  await p.waitForTimeout(260)
  assert((await pose()) !== first)
  await p.click('.tunnel-toggle')
  const paused = await pose()
  await p.waitForTimeout(180)
  assert((await pose()) === paused)
  await p.click('.tunnel-toggle')
  await p.mouse.move(160, 280)
  await p.mouse.down()
  await p.waitForSelector('.tunnel.boost')
  await p.waitForTimeout(480)
  await shot('fast')
  await p.mouse.up()
  await p.waitForSelector('.tunnel.boost', { state: 'detached' })
  await p.fill('#login input', password)
  await p.click('#login button')
  await p.waitForSelector('#logout')
  assert.equal(await p.locator('.tunnel').count(), 0)
  await p.click('#logout')
  await p.waitForSelector('#login')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.mouse.move(720, 440)
  await p.waitForTimeout(400)
  const frozen = await pose()
  await p.waitForTimeout(200)
  assert((await pose()) === frozen)
  for (const name of ['login', 'phone']) {
    if (name === 'phone') {
      await p.setViewportSize({ width: 390, height: 844 })
      await p.waitForTimeout(400)
    }
    const frame = await shot(name)
    const { channels } = await sharp(frame).resize(180).removeAlpha().stats()
    assert(channels[0].mean > 20, 'The gallery should be visible on ' + name)
  }

  await p.fill('#login input', randomUUID())
  await p.click('#login button')
  await p.waitForSelector('#login [role=alert]')
  await p.setViewportSize({ width: 568, height: 320 })
  await p.waitForTimeout(200)
  await shot('error')
  await p.fill('#login input', password)
  await p.press('#login input', 'Enter')
  await p.waitForSelector('#logout')
  assert.equal(await p.locator('.tunnel').count(), 0)
  await p.click('#logout')
  await p.waitForSelector('#login')
  await p.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl' ? null : getContext.call(this, type, ...args)
    }
  })
  await p.reload()
  await p.waitForSelector('.tunnel.fallback')
  assert(await p.locator('.tunnel-toggle').isHidden())
  await p.fill('#login input', password)
  await p.click('#login button')
  await p.waitForSelector('#logout')
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    engine,
    'setup, motion, pause, boost, reduced motion, retry, login, cleanup, fallback',
  )
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(resolve))
  rmSync(dir, { recursive: true })
}
