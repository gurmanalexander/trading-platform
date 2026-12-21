// Сквозная проверка правок по отзывам (настоящие свечи — через официальный адрес рыночных данных Binance):
//   node scripts/e2e-feedback.mjs
// - логарифмическая шкала: нажатие и перетаскивание по графику не уносят цену к 10^цена;
// - перемещение горизонтальной линии отменяется Ctrl+Z;
// - рисунок «только в этом окне» не виден в другом окне с той же монетой;
// - подпись линии справа, у шкалы цены;
// - стрелка рисуется двумя щелчками;
// - объём позиции по риску в $ у самой позиции;
// - сработавшее оповещение — окно справа внизу, которое не исчезает само и открывает монету щелчком;
// - свой светлый фон в тёмной теме не перекрашивает поля ввода.
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } })
  process.exit(r.status ?? 1)
}

const { chromium } = createRequire(import.meta.url)('playwright')
const { routeMarket, fakeStreams } = await import('./tutorial/market.mjs')
const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
let failed = 0
const check = (ok, what, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${what}${ok || !extra ? '' : ' — ' + extra}`)
  if (!ok) failed++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const freePort = () =>
  new Promise((r) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port
      s.close(() => r(p))
    })
  })

const port = await freePort()
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--host', 'localhost'], { cwd: root, stdio: 'ignore' })
const site = `http://localhost:${port}/`
let browser
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(site).then((r) => r.ok).catch(() => false)) break
    await sleep(200)
  }
  browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 850 } })
  await routeMarket(ctx)
  await ctx.addInitScript(fakeStreams)
  await ctx.addInitScript(() => {
    localStorage.setItem('tvx:onboarded', '1')
    localStorage.setItem('tvx:lang', 'ru')
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => {
    console.log('pageerror:', e.message)
    failed++
  })
  await page.goto(site)
  await page.waitForFunction(async () => (await import('/src/chart/registry.ts')).chartAt(0)?.bars.length > 0, null, { timeout: 30000 })
  const ev = (fn, arg) => page.evaluate(fn, arg)
  await ev(async () => {
    const { app, setLayout } = await import('/src/stores/app.ts')
    setLayout({ dir: 'cols', groups: [1] })
    app.panes[0].tf = '1h'
    app.panes[0].symbol = { exchange: 'binance', market: 'futures', symbol: 'ETHUSDT' }
  })
  await sleep(2500)
  const box = await page.locator('.pane').first().boundingBox()
  const cx = box.x + box.width * 0.45
  const cy = box.y + box.height * 0.45

  // ---------- логарифмическая шкала ----------
  const scale = () =>
    ev(async () => {
      const c = (await import('/src/chart/registry.ts')).chartAt(0)
      const r = c.chart.priceScale('right', 0).getVisibleRange()
      const last = c.bars.at(-1)?.close
      return { from: r.from, to: r.to, last }
    })
  await page.click('.pane-tools .chip:has-text("лог")')
  await sleep(800)
  const before = await scale()
  check(before.last >= before.from && before.last <= before.to, 'лог: цена на экране', JSON.stringify(before))
  await page.mouse.click(cx, cy)
  await sleep(400)
  let after = await scale()
  check(after.to < before.last * 10 && after.from > 0 && Math.abs(after.to - before.to) / before.to < 0.05, 'лог: щелчок по графику не уносит шкалу', JSON.stringify(after))
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(cx - 15 * i, cy + 4 * i)
  await page.mouse.up()
  await sleep(500)
  after = await scale()
  check(after.to < before.last * 3 && after.from > before.last / 3, 'лог: перетаскивание двигает цену, а не уносит к 10^цена', JSON.stringify(after))
  await page.mouse.move(box.x + box.width - 30, cy)
  await page.mouse.wheel(0, 200)
  await sleep(400)
  after = await scale()
  check(after.to < before.last * 10 && after.from > 0, 'лог: колесо над шкалой сжимает разумно', JSON.stringify(after))
  await page.click('.pane-tools .chip:has-text("лог")')
  await page.click('.pane-tools .chip:has-text("авто")')
  await sleep(600)

  // ---------- линия: перемещение отменяется Ctrl+Z ----------
  const key = 'binance:futures:ETHUSDT'
  const list = () => ev(async (key) => JSON.parse(JSON.stringify((await import('/src/stores/drawings.ts')).drawings[key] ?? [])), key)
  const lastPrice = (await scale()).last
  const priceY = (p) => ev(async (p) => (await import('/src/chart/registry.ts')).chartAt(0).main.priceToCoordinate(p), p)
  await ev(async (p) => {
    const c = (await import('/src/chart/registry.ts')).chartAt(0)
    c.draw.addHLine(+p.toFixed(2))
  }, lastPrice)
  await sleep(400)
  let ds = await list()
  const line = ds.at(-1)
  const y0 = box.y + (await priceY(line.pts[0].p))
  await page.mouse.move(cx, y0)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(cx, y0 + 10 * i)
  await page.mouse.up()
  await sleep(300)
  ds = await list()
  const moved = ds.find((d) => d.id === line.id).pts[0].p
  check(moved !== line.pts[0].p, 'линию перетащили', `${line.pts[0].p} → ${moved}`)
  await page.keyboard.press('Control+z')
  await sleep(300)
  ds = await list()
  check(ds.find((d) => d.id === line.id)?.pts[0].p === line.pts[0].p, 'Ctrl+Z возвращает линию на место', JSON.stringify(ds.find((d) => d.id === line.id)?.pts))
  await page.keyboard.press('Control+y')
  await sleep(300)
  ds = await list()
  check(ds.find((d) => d.id === line.id)?.pts[0].p === moved, 'Ctrl+Y снова сдвигает')

  // ---------- подпись линии справа ----------
  await ev(async ({ key, id }) => {
    const { drawings, selection } = await import('/src/stores/drawings.ts')
    drawings[key].find((d) => d.id === id).text = 'уровень'
    selection.value = { pane: 0, id }
  }, { key, id: line.id })
  await sleep(400)
  await page.click('[data-test=align-right]')
  await sleep(300)
  ds = await list()
  check(ds.find((d) => d.id === line.id)?.align === 'right', 'подпись линии — справа, у шкалы')
  const prefs = await ev(async () => (await import('/src/stores/drawings.ts')).drawPrefs.align)
  check(prefs === 'right', 'выбор запомнен для новых линий')

  // ---------- только в этом окне ----------
  await page.click('.dbar .vis-btn')
  await sleep(300)
  await page.click('[data-test=sync-local]')
  await sleep(300)
  ds = await list()
  check(ds.find((d) => d.id === line.id)?.win === 0, 'рисунок отмечен «только в этом окне»')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await ev(async () => {
    const { app, setLayout } = await import('/src/stores/app.ts')
    setLayout({ dir: 'cols', groups: [1, 1] })
    app.panes[1].symbol = { ...app.panes[0].symbol }
    app.panes[1].tf = '4h'
  })
  await sleep(3000)
  const vis = await ev(async (id) => {
    const r = await import('/src/chart/registry.ts')
    const shown = (i) => r.chartAt(i).draw.shown(r.chartAt(i).draw.list.find((d) => d.id === id))
    return [shown(0), shown(1)]
  }, line.id)
  check(vis[0] && !vis[1], 'в другом окне с той же монетой рисунка нет', JSON.stringify(vis))
  await ev(async () => {
    const { setLayout } = await import('/src/stores/app.ts')
    setLayout({ dir: 'cols', groups: [1] })
  })
  await sleep(1500)

  // ---------- стрелка ----------
  const n0 = (await list()).length
  await page.click('[title="Стрелка"]')
  await page.mouse.click(cx - 100, cy + 60)
  await page.mouse.click(cx + 40, cy - 40)
  await sleep(400)
  ds = await list()
  check(ds.length === n0 + 1 && ds.at(-1).type === 'arrow' && ds.at(-1).pts.length === 2, 'стрелка рисуется двумя щелчками', JSON.stringify(ds.at(-1)))
  // новые рисунки — тоже «только в этом окне», как выбрали последним
  check(ds.at(-1).win === 0, 'выбор «только в этом окне» перешёл на новый рисунок')
  await page.keyboard.press('Escape')

  // ---------- объём по риску у позиции ----------
  await ev(async () => {
    const { app } = await import('/src/stores/app.ts')
    app.risk = { deposit: 1000, pct: 1, usd: 0 }
  })
  await page.click('[title="Длинная позиция"]')
  await page.mouse.click(cx, cy)
  await sleep(500)
  await page.click('[data-test=pos-risk]')
  await sleep(300)
  await page.click('[data-test=pos-risk-usd]')
  await page.fill('[data-test=pos-risk-value]', '25')
  await page.locator('[data-test=pos-risk-value]').press('Enter')
  await page.locator('[data-test=pos-risk-value]').evaluate((el) => el.dispatchEvent(new Event('change')))
  await sleep(300)
  ds = await list()
  const pos = ds.find((d) => d.type === 'long')
  const sizeTxt = await page.locator('[data-test=pos-risk]').textContent()
  check(pos?.risk?.usd === 25 && /25/.test(sizeTxt), 'у позиции свой риск 25 $', `${JSON.stringify(pos?.risk)} · ${sizeTxt}`)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  // ---------- оповещение: окно справа внизу ----------
  await ev(async () => {
    const { alertPops } = await import('/src/stores/alerts.ts')
    alertPops.push({ id: 999, alertId: 'x', ref: { exchange: 'binance', market: 'futures', symbol: 'SOLUSDT' }, title: 'Пробой', text: 'SOLUSDT: цена поднялась до 200', at: Date.now() })
  })
  await sleep(500)
  const pb = await page.locator('.pop').first().boundingBox()
  check(!!pb && pb.x + pb.width > 1300 && pb.y + pb.height > 750, 'окно оповещения — справа внизу', JSON.stringify(pb))
  await sleep(4500)
  check((await page.locator('.pop').count()) === 1, 'окно не исчезает само')
  await page.screenshot({ path: '/tmp/claude-0/s/237242993266/scratchpad/e2e-pop.png' })
  await page.click('.pop-main')
  await sleep(800)
  const sym = await ev(async () => (await import('/src/stores/app.ts')).app.panes[0].symbol.symbol)
  check(sym === 'SOLUSDT' && (await page.locator('.pop').count()) === 0, 'щелчок по окну открывает монету и закрывает окно', sym)

  // ---------- испорченный запомненный вид (цены 10^85 от старой ошибки лог-шкалы) ----------
  await page.waitForFunction(async () => (await import('/src/chart/registry.ts')).chartAt(0)?.bars.length > 60, null, { timeout: 30000 })
  await ev(async () => {
    const { app, setSymbol } = await import('/src/stores/app.ts')
    const { setView, viewKey } = await import('/src/stores/views.ts')
    const c = (await import('/src/chart/registry.ts')).chartAt(0)
    app.view.coinView = true
    app.panes[0].scale = 'log'
    setView(viewKey('binance:futures:ETHUSDT', c.tf.id), { spacing: 8, realtime: false, offset: -40, center: c.bars[Math.max(0, c.bars.length - 50)]?.time ?? Math.floor(Date.now() / 1000) - 3600 * 10, price: { from: 9.16e85, to: 1.2e86 }, at: Date.now() })
    setSymbol({ exchange: 'binance', market: 'futures', symbol: 'ETHUSDT' })
  })
  await sleep(3000)
  const stale = await scale()
  const left = await ev(async () => {
    const c = (await import('/src/chart/registry.ts')).chartAt(0)
    return (await import('/src/stores/views.ts')).getView('binance:futures:ETHUSDT|' + c.tf.id)?.price ?? null
  })
  check(stale.last >= stale.from && stale.last <= stale.to && left === null, 'испорченный запомненный вид не применяется и забывается', JSON.stringify({ stale, left }))
  await ev(async () => {
    const { app } = await import('/src/stores/app.ts')
    app.view.coinView = false
    app.panes[0].scale = 'normal'
  })

  // ---------- свой светлый фон в тёмной теме ----------
  await ev(async () => {
    const { app } = await import('/src/stores/app.ts')
    app.themePref = 'dark'
    app.colors.dark.bg = '#ffffff'
    app.viewOpen = true
  })
  await sleep(600)
  const colors = await page.evaluate(() => {
    const f = document.querySelector('.vd .field')
    const cs = getComputedStyle(f)
    return { bg: cs.backgroundColor, fg: cs.color, chart: getComputedStyle(document.querySelector('.pane')).backgroundColor, legend: getComputedStyle(document.querySelector('.legend-atr')).color }
  })
  check(colors.bg !== 'rgb(255, 255, 255)' && colors.chart === 'rgb(255, 255, 255)', 'белый фон графика не красит поля ввода', JSON.stringify(colors))
  check(colors.legend === 'rgb(19, 23, 34)', 'легенда на белом фоне — тёмным текстом', colors.legend)
  await page.screenshot({ path: '/tmp/claude-0/s/237242993266/scratchpad/e2e-white.png' })

  // ---------- рисование пальцем: прицел, а не точка под пальцем ----------
  const tctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, hasTouch: true })
  await routeMarket(tctx)
  await tctx.addInitScript(fakeStreams)
  await tctx.addInitScript(() => {
    localStorage.setItem('tvx:onboarded', '1')
    localStorage.setItem('tvx:lang', 'ru')
  })
  const tp = await tctx.newPage()
  tp.on('pageerror', (e) => {
    console.log('pageerror (палец):', e.message)
    failed++
  })
  await tp.goto(site)
  await tp.waitForFunction(async () => (await import('/src/chart/registry.ts')).chartAt(0)?.bars.length > 0, null, { timeout: 30000 })
  await tp.evaluate(async () => {
    const { app, setLayout } = await import('/src/stores/app.ts')
    setLayout({ dir: 'cols', groups: [1] })
    app.panes[0].symbol = { exchange: 'binance', market: 'futures', symbol: 'ETHUSDT' }
  })
  await sleep(2500)
  const cdp = await tctx.newCDPSession(tp)
  const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const swipe = async (x1, y1, x2, y2) => {
    await touch('touchStart', x1, y1)
    for (let i = 1; i <= 12; i++) await touch('touchMove', x1 + ((x2 - x1) * i) / 12, y1 + ((y2 - y1) * i) / 12)
    await touch('touchEnd')
    await sleep(300)
  }
  const tb = await tp.locator('.pane').first().boundingBox()
  const tkey = 'binance:futures:ETHUSDT'
  const tlist = () => tp.evaluate(async (key) => JSON.parse(JSON.stringify((await import('/src/stores/drawings.ts')).drawings[key] ?? [])), tkey)
  // палец побывал на графике — терминал знает, что экран сенсорный
  await touch('touchStart', tb.x + 200, tb.y + 200)
  await touch('touchEnd')
  await tp.evaluate(async () => {
    ;(await import('/src/stores/app.ts')).app.tool = 'trend'
  })
  await sleep(300)
  const n1 = (await tlist()).length
  // положили палец и повели — пока ничего не нарисовано
  await touch('touchStart', tb.x + 150, tb.y + 300)
  for (let i = 1; i <= 6; i++) await touch('touchMove', tb.x + 150 + 10 * i, tb.y + 300 - 5 * i)
  await sleep(200)
  check((await tlist()).length === n1, 'палец на графике ещё ничего не рисует, а ведёт прицел')
  const aimShot = '/tmp/claude-0/s/237242993266/scratchpad/e2e-aim.png'
  await tp.screenshot({ path: aimShot })
  await touch('touchEnd')
  await sleep(300)
  // вторая точка — протяжкой в любом месте экрана
  await swipe(tb.x + 600, tb.y + 500, tb.x + 700, tb.y + 400)
  const tds = await tlist()
  const tr = tds.at(-1)
  const sx = (t) => tp.evaluate(async (t) => (await import('/src/chart/registry.ts')).chartAt(0).chart.timeScale().timeToCoordinate(t), t)
  const x0 = tr ? await sx(tr.pts[0].t) : null
  const x1 = tr ? await sx(tr.pts[1].t) : null
  // прицел начинался в середине графика и сдвинулся на +60, потом ещё на +100: точки — не под пальцем
  check(tds.length === n1 + 1 && tr.type === 'trend' && x0 != null && x1 > x0 + 60, 'линия поставлена прицелом: две протяжки, точки — где был прицел', JSON.stringify({ x0, x1, n: tds.length }))
  check(x0 != null && Math.abs(x0 - (tb.width - 60) / 2 - 60) < 80, 'первая точка — от середины графика, а не под пальцем', String(x0))
  // касание без протяжки ставит точку прямо под пальцем
  await tp.evaluate(async () => {
    ;(await import('/src/stores/app.ts')).app.tool = 'hline'
  })
  await sleep(200)
  await touch('touchStart', tb.x + 300, tb.y + 250)
  await touch('touchEnd')
  await sleep(300)
  const hl = (await tlist()).at(-1)
  const hy = await tp.evaluate(async (p) => (await import('/src/chart/registry.ts')).chartAt(0).main.priceToCoordinate(p), hl.pts[0].p)
  check(hl.type === 'hline' && Math.abs(hy - 250) < 30, 'касание без протяжки ставит линию под пальцем', String(hy))
  await tctx.close()
} catch (e) {
  console.log('✗', e.message)
  failed++
} finally {
  await browser?.close()
  vite.kill()
}
console.log(failed ? `\n${failed} ошибок` : '\nвсё в порядке')
process.exit(failed ? 1 : 0)
