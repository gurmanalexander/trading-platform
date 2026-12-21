import type { AccountKind, ExchangeId } from '../../journal/src/core/types'
import { BINANCE_DEMO_HOST, BINANCE_HOSTS, binance, type BinanceHosts } from './exchanges/binance'
import { BYBIT_DEMO_HOSTS, BYBIT_HOSTS, bybit } from './exchanges/bybit'
import type { ExchangeClient } from './exchanges/types'

/**
 * Значения, которые подставляет сборка (scripts/build-extension.mjs):
 * __SITES__ — адреса сайта журнала, которым мост отвечает;
 * __MOCK__ — адрес учебной «биржи» для проверки без настоящих ключей (в обычной сборке пусто);
 * __VERSION__ — версия из манифеста;
 * __TICK_MIN__ — раз во сколько минут мост сам догружает историю.
 */
declare const __SITES__: string[]
declare const __MOCK__: string
declare const __VERSION__: string
declare const __TICK_MIN__: number

export const SITES: string[] = typeof __SITES__ !== 'undefined' ? __SITES__ : []
export const VERSION: string = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev'
export const TICK_MIN: number = typeof __TICK_MIN__ !== 'undefined' ? __TICK_MIN__ : 5
const mock = typeof __MOCK__ !== 'undefined' ? __MOCK__ : ''

/**
 * Адреса бирж по виду счёта. Демо-торговля — на своих адресах; у учебной биржи они те же, что у
 * основного счёта (как и на сервере сбора, server/alerts/journal_exch.go)
 */
export const HOSTS: { binance: BinanceHosts; bybit: string[]; binanceDemo: BinanceHosts; bybitDemo: string[] } = mock
  ? {
      binance: { futures: mock + '/binance-f', spot: mock + '/binance-s' },
      bybit: [mock + '/bybit'],
      binanceDemo: { futures: mock + '/binance-f', spot: '' },
      bybitDemo: [mock + '/bybit'],
    }
  : { binance: BINANCE_HOSTS, bybit: BYBIT_HOSTS, binanceDemo: { futures: BINANCE_DEMO_HOST, spot: '' }, bybitDemo: BYBIT_DEMO_HOSTS }

/** Виды счетов, которые можно добавить в мост: копитрейдинг — только на сервере сбора */
export type BridgeKind = Extract<AccountKind, 'live' | 'demo'>

/** Клиент биржи для счёта этого вида */
export function clientFor(exchange: ExchangeId, kind: AccountKind = 'live'): ExchangeClient {
  const demo = kind === 'demo'
  if (exchange === 'binance') return binance(demo ? HOSTS.binanceDemo : HOSTS.binance, { kind: demo ? 'demo' : 'live' })
  return bybit(demo ? HOSTS.bybitDemo : HOSTS.bybit, { kind: demo ? 'demo' : 'live' })
}

/** Страница журнала, с которой пришёл запрос, — из разрешённых? Адреса в SITES — начала допустимых адресов */
export function allowedSite(url: string | undefined): boolean {
  return !!url && SITES.some((site) => url.startsWith(site))
}
