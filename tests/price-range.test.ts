import { describe, expect, it } from 'vitest'
import { logOffset, setPriceRange, toLogical } from '../src/chart/priceRange'

/** Шкала как в lightweight-charts 5: get отдаёт цены, set в лог-режиме ждёт логарифмы со сдвигом k */
function fakeScale(k: number) {
  let internal = { from: 0, to: 0 }
  const fromLog = (v: number) => 10 ** (v - k) - 10 ** -k
  return {
    setVisibleRange: (r: { from: number; to: number }) => (internal = r),
    getVisibleRange: () => ({ from: fromLog(internal.from), to: fromLog(internal.to) }),
  }
}

describe('setPriceRange в логарифмической шкале', () => {
  it('ставит диапазон в ценах, а не 10^цена', () => {
    const s = fakeScale(4)
    s.setVisibleRange({ from: toLogical(80, 4), to: toLogical(90, 4) })
    setPriceRange(s as never, true, { from: 85, to: 95 })
    const r = s.getVisibleRange()
    expect(r.from).toBeCloseTo(85, 3)
    expect(r.to).toBeCloseTo(95, 3)
  })
  it('мелкие цены: подбирает сдвиг библиотеки', () => {
    const k = logOffset(0.0301, 0.0309)
    expect(k).toBeGreaterThan(4)
    const s = fakeScale(k)
    s.setVisibleRange({ from: toLogical(0.0301, k), to: toLogical(0.0309, k) })
    setPriceRange(s as never, true, { from: 0.0302, to: 0.031 })
    expect(s.getVisibleRange().from).toBeCloseTo(0.0302, 5)
  })
  it('в обычной шкале — как есть', () => {
    const s = fakeScale(4)
    let got: unknown
    s.setVisibleRange = (r) => (got = r)
    setPriceRange(s as never, false, { from: 1, to: 2 })
    expect(got).toEqual({ from: 1, to: 2 })
  })
})
