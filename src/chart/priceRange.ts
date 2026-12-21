import type { IPriceScaleApi } from 'lightweight-charts'

/**
 * Диапазон цены, который понимает setVisibleRange.
 *
 * В lightweight-charts 5 getVisibleRange в логарифмической шкале отдаёт цены, а setVisibleRange ждёт
 * внутренние логарифмы (log10(цена + 10^-k) + k). Передать ему цены — значит поставить шкалу на 10^цена:
 * нажатие на график в режиме «лог» уносило цену 89 к 9·10^85 и график пустел.
 */
export function toLogical(p: number, k: number): number {
  const m = Math.abs(p)
  if (m < 1e-15) return 0
  const r = Math.log10(m + 10 ** -k) + k
  return p < 0 ? -r : r
}

/** Сдвиг k, который библиотека берёт для диапазона цен (как logFormulaForPriceRange) */
export function logOffset(from: number, to: number): number {
  const diff = Math.abs(to - from)
  if (diff >= 1 || diff < 1e-15) return 4
  return 4 + Math.ceil(Math.abs(Math.log10(diff)))
}

/** Ставит видимый диапазон цены в ценах — и в обычной, и в логарифмической шкале */
export function setPriceRange(scale: IPriceScaleApi, log: boolean, range: { from: number; to: number }) {
  if (!(range.to > range.from)) return
  if (!log) {
    scale.setVisibleRange(range)
    return
  }
  // в логарифмической шкале цены ≤ 0 не бывает: нижнюю границу поджимаем к верхней
  const from = range.from > 0 ? range.from : range.to / 10
  const to = range.to
  if (!(to > 0)) return
  // какой сдвиг сейчас у библиотеки, снаружи не видно: пробуем вероятные и оставляем тот, что дал нужный диапазон
  const cur = scale.getVisibleRange()
  const tries = [...new Set([cur ? logOffset(cur.from, cur.to) : 4, logOffset(from, to), 4])]
  const span = to - from
  for (const k of tries) {
    scale.setVisibleRange({ from: toLogical(from, k), to: toLogical(to, k) })
    const got = scale.getVisibleRange()
    if (got && Math.abs(got.from - from) < span * 0.02 && Math.abs(got.to - to) < span * 0.02) return
  }
}
