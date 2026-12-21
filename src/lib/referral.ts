import type { ExchangeId } from '../types'

// Партнёрские ссылки бирж. Если открыть счёт по ним, биржа отдаёт автору tvx часть своей комиссии;
// пользователь не платит больше (по ссылке Binance — даже меньше: 10% спотовой комиссии возвращается ему).
// Ссылки помечаются как партнёрские прямо в интерфейсе, подробности — на странице раскрытия.
export const REFERRAL: Record<ExchangeId, string> = {
  binance: 'https://www.binance.com/register?ref=N534BE28',
  bybit: 'https://www.bybit.com/invite?ref=GVNYNJ',
}

/** Страница, где объяснено, что это за ссылки и что получает каждая сторона. */
export const disclosureUrl = (lang: string) => (lang === 'ru' ? 'https://tvxway.com/ru/partners/' : 'https://tvxway.com/partners/')
