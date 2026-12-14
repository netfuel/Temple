// Renders og/card.html to the share images in public/.
// Needs Playwright with Chromium available (not a project dependency):
//   npm i -D playwright && npx playwright install chromium
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')

const root = path.join(__dirname, '..')
const cards = [
  { file: 'og.jpg', width: 1200, height: 630 },
  { file: 'og-square.jpg', width: 1200, height: 1200 },
]

;(async () => {
  const browser = await chromium.launch()
  for (const { file, width, height } of cards) {
    const page = await browser.newPage({ viewport: { width, height } })
    await page.goto(pathToFileURL(path.join(root, 'og/card.html')).href)
    await page.waitForFunction(() => document.querySelector('.logo').complete)
    await page.screenshot({ path: path.join(root, 'public', file), type: 'jpeg', quality: 90 })
    await page.close()
    console.log(`public/${file} ${width}x${height}`)
  }
  await browser.close()
})()
