import type { BridgeAccount } from '../../journal/src/core/protocol'
import type { AccountKind, ExchangeId } from '../../journal/src/core/types'
import { tx as dbTx } from './db'
import { importSecret, signerOf, type Ctx } from './exchanges/http'

/**
 * Хранилище ключей — в базе самого расширения (см. db.ts). Сайты и другие расширения к ней доступа
 * не имеют.
 *
 * Секрет ключа в исходном виде не хранится вовсе: при добавлении он превращается в не извлекаемый
 * ключ подписи (CryptoKey), и в базу кладётся только он. Таким ключом можно подписать запрос,
 * но прочитать секрет обратно нельзя — даже коду самого расширения.
 */
interface Stored extends BridgeAccount {
  /** открытая часть ключа — идёт в заголовок запроса */
  apiKey: string
  key: CryptoKey
}

const STORE = 'accounts'
const tx = <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) => dbTx<T>([STORE], mode, (t) => run(t.objectStore(STORE))) as Promise<T>

const publicView = ({ id, exchange, label, hint, addedAt, expiresAt, kind }: Stored): BridgeAccount => {
  const a: BridgeAccount = { id, exchange, label, hint, addedAt }
  if (kind && kind !== 'live') a.kind = kind
  if (expiresAt) a.expiresAt = expiresAt
  return a
}

/** Счета без ключей — то, что можно показать сайту */
export async function listAccounts(): Promise<BridgeAccount[]> {
  const all = await tx<Stored[]>('readonly', (s) => s.getAll())
  return all.sort((a, b) => a.addedAt - b.addedAt).map(publicView)
}

/** Всё для запросов от имени счёта; null — такого счёта нет */
export async function contextOf(id: string): Promise<{ exchange: ExchangeId; kind?: AccountKind; ctx: Ctx } | null> {
  const a = await tx<Stored | undefined>('readonly', (s) => s.get(id))
  return a ? { exchange: a.exchange, kind: a.kind, ctx: makeCtx(a.apiKey, a.key) } : null
}

export function makeCtx(apiKey: string, key: CryptoKey): Ctx {
  return {
    apiKey,
    sign: signerOf(key),
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  }
}

/** Такой ключ уже добавлен? */
export async function hasKey(exchange: ExchangeId, apiKey: string): Promise<boolean> {
  const all = await tx<Stored[]>('readonly', (s) => s.getAll())
  return all.some((a) => a.exchange === exchange && a.apiKey === apiKey)
}

/** kind — вид счёта: демо-счёт ходит на адреса демо-торговли биржи и в журнале виден отдельно, с пометкой */
export async function addAccount(exchange: ExchangeId, label: string, apiKey: string, key: CryptoKey, expiresAt?: number, kind: AccountKind = 'live'): Promise<BridgeAccount> {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
  const rec: Stored = { id, exchange, label, hint: apiKey.slice(-4), addedAt: Date.now(), apiKey, key }
  if (kind !== 'live') rec.kind = kind
  if (expiresAt) rec.expiresAt = expiresAt
  await tx('readwrite', (s) => s.put(rec))
  return publicView(rec)
}

export async function renameAccount(id: string, label: string) {
  const a = await tx<Stored | undefined>('readonly', (s) => s.get(id))
  if (a) await tx('readwrite', (s) => s.put({ ...a, label }))
}

export const removeAccount = (id: string) => tx('readwrite', (s) => s.delete(id))

export { importSecret }
