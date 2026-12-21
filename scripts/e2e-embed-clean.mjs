// Сквозная проверка витрины ?embed=clean: терминал, встроенный в чужую страницу, показывает сделку
// и не трогает рабочее место пользователя на том же адресе — ни запись, ни чтение.
//   npm run build && node scripts/e2e-embed-clean.mjs
// Свечи — настоящие (официальный адрес рыночных данных Binance), как в e2e-chart.
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const { routeMarket, fakeStreams } = await import('./tutorial/market.mjs')

const DIST = resolve('dist')
const OUT = resolve(process.env.SHOTS ?? 'e2e-shots')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (ok, what, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${what}${ok || !extra ? '' : ` — ${extra}`}`)
  if (!ok) failed++
}

// сделка: шорт BTC сутки назад, со стопом и тейком
const now = Date.now()
const tOpen = Math.floor((now - 30 * 3600_000) / 60_000) * 60_000
const tClose = tOpen + 4 * 3600_000
const code = (entry) => Buffer.from(JSON.stringify(['BTCUSDT', 0, -1, entry, tOpen, 0, tClose, +(entry * 1.01).toFixed(1), +(entry * 0.95).toFixed(1), null])).toString('base64url')

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/host.html') {
    // чужая страница: на ней только окно терминала
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(`<!doctype html><title>host</title><iframe id="f" style="width:1100px;height:640px;border:0" src="/?embed=clean&lang=ru#trade=${url.searchParams.get('trade')}"></iframe>`)
    return
  }
  const path = join(DIST, url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname)
  try {
    const body = await readFile(path)
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const site = `http://localhost:${server.address().port}/`

const state = (page) =>
  page.evaluate(async () => ({
    ls: Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])),
    idb: (await indexedDB.databases?.())?.map((d) => d.name).sort() ?? [],
  }))

let browser
try {
  await mkdir(OUT, { recursive: true })
  browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, locale: 'en-US' })
  await routeMarket(ctx)
  await ctx.addInitScript(fakeStreams)

  // рабочее место пользователя: английский интерфейс, свой рисунок на BTC
  const own = await ctx.newPage()
  await own.goto(site)
  await own.waitForSelector('.chart-host canvas', { timeout: 30000 })
  await own.evaluate(() => {
    localStorage.setItem('tvx:lang', 'en')
    localStorage.setItem('tvx:onboarded', '1')
    const d = JSON.parse(localStorage.getItem('tvx:drawings') ?? '{}')
    d['binance:futures:BTCUSDT'] = [{ id: 'mine-1', type: 'hline', color: '#ff00ff', pts: [{ t: 1, p: 12345 }] }]
    localStorage.setItem('tvx:drawings', JSON.stringify(d))
  })
  await own.close()
  const probe = await ctx.newPage()
  await probe.goto(site + 'favicon.svg')
  const before = await state(probe)

  // цена входа — близко к рынку, чтобы позиция была на экране
  const px = await (await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1m&startTime=${tOpen}&limit=1`)).json().then((k) => +k[0][1]).catch(() => 90000)
  const host = await ctx.newPage()
  await host.goto(`${site}host.html?trade=${code(px)}`)
  const frame = host.frameLocator('#f')
  await frame.locator('.chart-host canvas').first().waitFor({ timeout: 30000 })
  await sleep(7000)
  const f = host.frames().find((x) => x.url().includes('embed=clean'))
  check((await f.evaluate(() => document.documentElement.lang)) === 'ru', 'язык витрины — из адреса, а не из настроек пользователя')
  check((await f.evaluate(() => document.body.innerText.includes('Нет связи'))) === false, 'свечи загрузились')
  await host.screenshot({ path: join(OUT, 'embed-clean.png') })
  await host.close()

  const after = await state(probe)
  check(JSON.stringify(after.ls) === JSON.stringify(before.ls), 'localStorage пользователя не изменился', JSON.stringify({ before: Object.keys(before.ls), after: Object.keys(after.ls) }))
  check(JSON.stringify(after.idb) === JSON.stringify(before.idb), 'новых баз IndexedDB не появилось', `${before.idb} → ${after.idb}`)
} finally {
  await browser?.close()
  server.close()
}
console.log(failed ? `\nОшибок: ${failed}` : '\nВсё в порядке')
process.exit(failed ? 1 : 0)
