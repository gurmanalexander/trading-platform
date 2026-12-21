import type { Bar } from '../types'
import type { Drawing, Pt } from '../stores/drawings'
import { i18n, locale } from '../lib/i18n'

const isPositionDrawing = (d: Drawing) => d.type === 'long' || d.type === 'short'

/** Соотношение прибыль/риск позиции: |цель − вход| / |вход − стоп| */
export function riskReward(d: Drawing): number {
  const risk = Math.abs(d.pts[0].p - d.pts[2].p)
  return risk ? Math.abs(d.pts[1].p - d.pts[0].p) / risk : 0
}

/** Начало свечи, в которую попадает момент t (секунды), для интервала sec. Недели и месяцы не выравниваются */
export function barStart(t: number, sec: number): number {
  return sec > 0 && sec <= 86_400 ? Math.floor(t / sec) * sec : t
}

/** Цена, округлённая до шага цены step (без «хвостов» от деления) */
export function roundToStep(v: number, step: number): number {
  const prec = Math.max(0, Math.round(-Math.log10(step)))
  return +(Math.round(v / step) * step).toFixed(prec)
}

/**
 * Цели и стоп при заданном R/R. fixed — какая цена задана и остаётся на месте: 'stop' — цель
 * ставится на rr рисков от входа; 'target' — стоп подтягивается так, чтобы цель была в rr рисках.
 */
export function applyRR(entry: number, stop: number, target: number, type: 'long' | 'short', rr: number, fixed: 'stop' | 'target', step: number) {
  const sign = type === 'long' ? 1 : -1
  if (fixed === 'stop') return { stop, target: roundToStep(entry + sign * Math.abs(entry - stop) * rr, step) }
  const risk = Math.max(Math.abs(target - entry) / rr, step)
  return { target, stop: roundToStep(entry - sign * risk, step) }
}

/**
 * Перемещение маркера позиции с сохранением порядка уровней: у длинной цель выше входа, стоп ниже,
 * у короткой наоборот. handle: 0 — вход, 1 — цель, 2 — стоп, 3 — правый край.
 * lockRR > 0 — привязка R/R: тянешь стоп или вход — цель следует за ним, тянешь цель — стоп подтягивается,
 * соотношение остаётся lockRR.
 */
export function movePositionHandle(d: Drawing, handle: number, pt: Pt, minGap: number, barSec: number, lockRR = 0) {
  const sign = d.type === 'long' ? 1 : -1
  const [entry, target, stop] = d.pts
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  const kind = d.type as 'long' | 'short'
  if (lockRR > 0 && handle <= 2) {
    if (handle === 0) {
      entry.p = sign > 0 ? Math.max(pt.p, stop.p + minGap) : Math.min(pt.p, stop.p - minGap)
      entry.t = Math.min(pt.t, target.t - barSec)
      stop.t = entry.t
      target.p = applyRR(entry.p, stop.p, target.p, kind, lockRR, 'stop', minGap).target
    } else if (handle === 1) {
      target.p = sign > 0 ? Math.max(pt.p, entry.p + minGap) : Math.min(pt.p, entry.p - minGap)
      stop.p = applyRR(entry.p, stop.p, target.p, kind, lockRR, 'target', minGap).stop
    } else {
      stop.p = sign > 0 ? Math.min(pt.p, entry.p - minGap) : Math.max(pt.p, entry.p + minGap)
      target.p = applyRR(entry.p, stop.p, target.p, kind, lockRR, 'stop', minGap).target
    }
    return
  }
  if (handle === 0) {
    const lo = Math.min(target.p, stop.p) + minGap
    const hi = Math.max(target.p, stop.p) - minGap
    entry.p = lo <= hi ? clamp(pt.p, lo, hi) : entry.p
    entry.t = Math.min(pt.t, target.t - barSec)
    stop.t = entry.t
  } else if (handle === 1) {
    target.p = sign > 0 ? Math.max(pt.p, entry.p + minGap) : Math.min(pt.p, entry.p - minGap)
  } else if (handle === 2) {
    stop.p = sign > 0 ? Math.min(pt.p, entry.p - minGap) : Math.max(pt.p, entry.p + minGap)
  } else {
    target.t = Math.max(pt.t, entry.t + barSec)
  }
}

/**
 * Задаёт цены позиции числами. Направление определяется расположением цели и стопа:
 * цель выше входа и стоп ниже — лонг, наоборот — шорт. false — цены несовместимы
 * (цель и стоп по одну сторону от входа), позиция не меняется.
 */
export function setPositionPrices(d: Drawing, entry: number, stop: number, target: number): boolean {
  if (!(entry > 0 && stop > 0 && target > 0)) return false
  if (target > entry && stop < entry) d.type = 'long'
  else if (target < entry && stop > entry) d.type = 'short'
  else return false
  d.pts[0].p = entry
  d.pts[1].p = target
  d.pts[2].p = stop
  return true
}

export interface PositionState {
  /**
   * pending — вход ещё не исполнен: время входа не наступило или цена после него ещё не доходила до уровня входа;
   * open — идёт; tp/sl — закрыта по цели или стопу; closed — правый край позиции пройден, а ни цель, ни стоп
   * не задеты: итог — по закрытию последней свечи позиции; missed — до правого края цена так и не дошла до входа
   */
  status: 'pending' | 'open' | 'tp' | 'sl' | 'closed' | 'missed'
  /** результат в R: сколько рисков прошла цена от входа (у закрытой — итог) */
  r: number
  /** свеча, на которой исполнился вход (у неисполненной — время входа позиции) */
  fillTime: number
  /** где сделка сейчас или где закрылась */
  exitTime: number
  exitPrice: number
}

/**
 * Ход сделки по свечам от времени входа до правого края позиции, как у позиции в TradingView.
 * Сделка открывается не по времени, а на первой свече, которая коснулась цены входа (как лимитная заявка);
 * свечи правее края позиции не учитываются.
 * Внутри одной свечи порядок цен не восстановить, поэтому оценка осторожная: задетый стоп важнее цели,
 * а на свече входа цель засчитывается, только если свеча открылась по другую сторону входа — иначе
 * цена могла пройти цель ещё до входа.
 */
export function evaluatePosition(d: Drawing, bars: Bar[], lastPrice?: number): PositionState {
  const entry = d.pts[0].p
  const target = d.pts[1].p
  const stop = d.pts[2].p
  const t0 = d.pts[0].t
  const t1 = Math.max(d.pts[1].t, t0)
  const sign = d.type === 'long' ? 1 : -1
  const risk = Math.abs(entry - stop)
  const n = bars.length
  const waiting: PositionState = { status: 'pending', r: 0, fillTime: t0, exitTime: t0, exitPrice: entry }
  if (!n || !risk || bars[n - 1].time < t0) return waiting
  let lo = 0
  let hi = n
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (bars[mid].time < t0) lo = mid + 1
    else hi = mid
  }
  const rOf = (price: number) => (sign * (price - entry)) / risk
  let fill = -1
  let i = lo
  for (; i < n && bars[i].time <= t1; i++) {
    const b = bars[i]
    if (fill < 0) {
      if (b.low > entry || b.high < entry) continue
      fill = i
    }
    const hitStop = sign > 0 ? b.low <= stop : b.high >= stop
    // на свече входа цель могла быть пройдена ещё до него: верим ей, только если свеча открылась со стороны стопа
    const fromStopSide = sign > 0 ? b.open <= entry : b.open >= entry
    const hitTarget = (i > fill || fromStopSide) && (sign > 0 ? b.high >= target : b.low <= target)
    const fillTime = bars[fill].time
    if (hitStop) return { status: 'sl', r: -1, fillTime, exitTime: b.time, exitPrice: stop }
    if (hitTarget) return { status: 'tp', r: Math.abs(target - entry) / risk, fillTime, exitTime: b.time, exitPrice: target }
  }
  // за правым краем уже есть свечи — позиция закончилась по времени
  const over = i < n
  if (fill < 0) return over ? { ...waiting, status: 'missed' } : waiting
  const fillTime = bars[fill].time
  if (over) {
    const last = bars[i - 1]
    return { status: 'closed', r: rOf(last.close), fillTime, exitTime: last.time, exitPrice: last.close }
  }
  const price = lastPrice ?? bars[n - 1].close
  return { status: 'open', r: rOf(price), fillTime, exitTime: bars[n - 1].time, exitPrice: price }
}

/** Самая поздняя по времени входа позиция среди рисунков инструмента */
export function latestPosition(list: Drawing[] | undefined): Drawing | null {
  let best: Drawing | null = null
  if (list) for (const d of list) if (isPositionDrawing(d) && d.pts.length >= 3 && (!best || d.pts[0].t > best.pts[0].t)) best = d
  return best
}

export interface PositionSize {
  /** сколько монет купить или продать */
  qty: number
  /** объём позиции в валюте котировки (обычно $) */
  notional: number
  /** сколько теряется на стопе */
  risk: number
}

/** Депозит и риск: из настроек, у позиции может быть свой (как в окне позиции TradingView) */
export interface RiskInput {
  deposit: number
  /** риск, % депозита */
  pct: number
  /** риск суммой, $; больше нуля — важнее процента */
  usd?: number
}

/** Чем считается объём этой позиции: её собственные депозит и риск поверх общих из настроек */
export function riskOf(d: Drawing, base: RiskInput): RiskInput {
  const own = d.risk
  if (!own) return base
  return { deposit: own.deposit ?? base.deposit, pct: own.pct ?? base.pct, usd: own.usd !== undefined ? own.usd : base.usd }
}

/**
 * Объём позиции: при срабатывании стопа теряется ровно риск — pct% депозита или сумма usd.
 * null — риск не задан (нет ни депозита, ни суммы)
 */
export function positionSize(d: Drawing, base: RiskInput): PositionSize | null {
  const r = riskOf(d, base)
  const dist = Math.abs(d.pts[0].p - d.pts[2].p)
  const risk = r.usd && r.usd > 0 ? r.usd : r.deposit > 0 && r.pct > 0 ? (r.deposit * r.pct) / 100 : 0
  if (!(risk > 0 && dist > 0)) return null
  const qty = risk / dist
  return { qty, notional: qty * d.pts[0].p, risk }
}

/** Количество монет: «1 234», «12.5», «0.0123» */
export function fmtQty(v: number): string {
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M'
  if (v >= 1000) return Math.round(v).toLocaleString(locale())
  if (v >= 10) return String(+v.toFixed(1))
  return String(+v.toPrecision(3))
}

/** Сумма в долларах: «1 250 $», «12.5 $» (по-английски «$1,250», «$12.5») */
export function fmtUsd(v: number): string {
  const n = v >= 100 ? Math.round(v).toLocaleString(locale()) : String(+v.toFixed(2))
  return i18n.lang === 'en' ? '$' + n : n + ' $'
}

/** «+1.2R», «-0.5R», «0R» */
export function fmtR(r: number): string {
  if (!isFinite(r) || Math.abs(r) < 0.05) return '0R'
  return (r > 0 ? '+' : '') + r.toFixed(Math.abs(r) >= 10 ? 0 : 1) + 'R'
}
