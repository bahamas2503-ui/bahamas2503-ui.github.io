import { strict as assert } from 'node:assert'
import { chromium, webkit } from 'playwright'
import { prose } from '../src/typography.ts'

const text = 'После спектакля мы зашли в кафе и до полуночи спорили о финале. Мне хотелось ещё раз увидеть эту сцену.'
assert.equal(prose(text, -1, 5), prose(text))
assert.equal(prose(text, 4, 0), prose(text))
assert.match(prose('До 8 МБ можно загрузить'), /class="keep">До 8 МБ</)
assert.match(prose('В театре\nУ моря'), /театре<\/span>\n<span class="keep">У моря/)
const phrase = 'кафе и до полуночи'
const original = '«Книга» & <mark>\n\n  текст с пробелами'
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  await page.setContent(`<html lang="ru"><body><main class="work"><section class="note">
    <p id="note">${prose(text)}</p>
    <p id="results">${prose(text, text.indexOf(phrase), phrase.length)}</p>
    <p id="original">${prose(original)}</p>
    <p id="long">${prose('Из ' + 'а'.repeat(150))}</p>
  </section></main></body></html>`)
  await page.addStyleTag({ path: 'src/shell.css' })
  await page.addStyleTag({ content: 'main.work { width:calc(100vw - 72px) }' })
  assert.equal(await page.textContent('#original'), original)
  assert.equal(await page.textContent('#results'), text)
  assert.deepEqual(await page.locator('mark').allTextContents(), [phrase])
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({width, height: 900})
    assert(await page.locator('p').evaluateAll(ps => ps.every(p => p.scrollWidth <= p.clientWidth)))
    const lines = await page.locator('#note').evaluate(node => {
      const byTop = new Map()
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      while (walker.nextNode()) {
        const part = walker.currentNode
        for (const word of part.data.matchAll(/\S+/gu)) {
          range.setStart(part, word.index)
          range.setEnd(part, word.index + word[0].length)
          const y = Math.round(range.getBoundingClientRect().top)
          if (!byTop.has(y)) byTop.set(y, [])
          byTop.get(y).push(word[0])
        }
      }
      return [...byTop.values()]
    })
    for (const line of lines) assert(!['и', 'о', 'в', 'до'].includes(line.at(-1)), line.join(' '))
    assert(lines.at(-1).length >= 2, JSON.stringify(lines))
  }
  console.log('PASS Russian line endings, escaped text, highlights and wrapping at 320–1440px')
} finally {
  await browser.close()
}
