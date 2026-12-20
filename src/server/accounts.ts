// Nexora accounts: email + password, pehla signup = owner.
// Password scrypt hash + salt, plain kabhi store nahi.
// Store: Render Postgres nexora_kv (DATABASE_URL) warna local file.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type Account = { id: string; email: string; name: string; role: 'owner' | 'member'; salt: string; hash: string; created: string }
const DATA_DIR = process.env.NEXORA_DATA_DIR || join(process.cwd(), '.runtime')
const FILE = join(DATA_DIR, 'nexora-accounts.json')
const KEY = 'nexora:accounts:v1'
let cache: Array<Account> | null = null
let hydrated = false
let hydratePromise: Promise<Array<Account>> | null = null

function fileLoad(): Array<Account> {
  try { const d = JSON.parse(readFileSync(FILE, 'utf8')); return Array.isArray(d) ? d : [] } catch { return [] }
}
// Persist confirm lazmi: DB fail par signup ok bolna = restart par owner
// gayab, agla signup owner ban jata (P0 takeover). Fail = throw, rollback.
async function persist() {
  try { mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(FILE, JSON.stringify(cache, null, 2)) } catch {}
  if (process.env.DATABASE_URL) {
    const { pgSet } = await import('./pg-store'); await pgSet(KEY, cache)
  }
}
// Single-flight hydrate: pehle hydrated=true await se pehle lag jata tha,
// concurrent signup khaali cache dekh kar doosra owner ban sakta tha aur
// DB ke asal accounts overwrite ho sakte thay. DB load fail = throw
// (fail-closed), khaali list samajh kar owner kabhi nahi banta.
export function ensureAccountsLoaded(): Promise<Array<Account>> {
  if (hydrated && cache) return Promise.resolve(cache)
  if (hydratePromise) return hydratePromise
  hydratePromise = (async () => {
    if (!cache) cache = fileLoad()
    if (process.env.DATABASE_URL) {
      const { pgGet } = await import('./pg-store')
      const remote = await pgGet(KEY)
      if (Array.isArray(remote) && remote.length) cache = remote
      else if (cache.length) await persist()
    }
    hydrated = true
    return cache
  })().catch((e) => { hydratePromise = null; throw e })
  return hydratePromise
}
export const accountsCountSync = () => (cache ? cache.length : fileLoad().length)
const norm = (e: string) => String(e || '').trim().toLowerCase()
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(norm(e))
function hashPw(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString('hex')
}
export async function signup(email: string, password: string, name = '') {
  let accounts: Array<Account>
  try { accounts = await ensureAccountsLoaded() }
  catch { return { ok: false as const, error: 'Account store load nahi hua, signup band hai — thodi dair baad try karein' } }
  // P0: pehla signup hi owner hai. Owner mojood ho to signup band —
  // doosra account owner access kabhi nahi le sakta (role check pehle
  // kahin enforce hi nahi hota tha, member token = full owner access).
  if (accounts.length > 0)
    return { ok: false as const, error: 'Signup band hai — owner account pehle se bana hua hai, login karein' }
  const em = norm(email)
  if (!validEmail(em)) return { ok: false as const, error: 'Sahi email likhein' }
  if (!password || password.length < 8) return { ok: false as const, error: 'Password kam az kam 8 characters ho' }
  if (accounts.some((a) => a.email === em)) return { ok: false as const, error: 'Ye email pehle se registered hai, login karein' }
  const salt = randomBytes(16).toString('hex')
  const account: Account = {
    id: randomBytes(8).toString('hex'), email: em,
    name: String(name || '').trim().slice(0, 60) || em.split('@')[0],
    role: 'owner',
    salt, hash: hashPw(password, salt), created: new Date().toISOString(),
  }
  accounts.push(account); cache = accounts
  try { await persist() }
  catch { cache = accounts.filter((a) => a.id !== account.id)
    return { ok: false as const, error: 'Account save confirm nahi hua, signup nahi hua — dobara try karein' } }
  return { ok: true as const, account }
}
export async function login(email: string, password: string) {
  let accounts: Array<Account>
  try { accounts = await ensureAccountsLoaded() }
  catch { return { ok: false as const, error: 'Account store load nahi hua, thodi dair baad try karein' } }
  const account = accounts.find((a) => a.email === norm(email))
  if (!account) return { ok: false as const, error: 'Email ya password ghalat hai' }
  const candidate = Buffer.from(hashPw(String(password || ''), account.salt), 'hex')
  const stored = Buffer.from(account.hash, 'hex')
  if (candidate.length !== stored.length || !timingSafeEqual(candidate, stored))
    return { ok: false as const, error: 'Email ya password ghalat hai' }
  return { ok: true as const, account }
}
export const publicAccount = (a: Account) => ({ id: a.id, email: a.email, name: a.name, role: a.role })
export async function accountById(id?: string) {
  if (!id) return null
  const accounts = await ensureAccountsLoaded()
  return accounts.find((a) => a.id === id) || null
}

// Sync role check (auth-middleware har API par sync hai). Cache hydrate
// na hua ho to file fallback; na mile to null = owner nahi mana jayega.
export function accountRoleSync(id?: string): string | null {
  if (!id) return null
  const list = cache ?? fileLoad()
  return list.find((a) => a.id === id)?.role ?? null
}
