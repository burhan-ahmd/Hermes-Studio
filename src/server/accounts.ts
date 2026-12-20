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

function fileLoad(): Array<Account> {
  try { const d = JSON.parse(readFileSync(FILE, 'utf8')); return Array.isArray(d) ? d : [] } catch { return [] }
}
async function persist() {
  try { mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(FILE, JSON.stringify(cache, null, 2)) } catch {}
  if (process.env.DATABASE_URL) {
    try { const { pgSet } = await import('./pg-store'); await pgSet(KEY, cache) } catch {}
  }
}
export async function ensureAccountsLoaded(): Promise<Array<Account>> {
  if (!cache) cache = fileLoad()
  if (!hydrated) {
    hydrated = true
    if (process.env.DATABASE_URL) {
      try {
        const { pgGet } = await import('./pg-store')
        const remote = await pgGet(KEY)
        if (Array.isArray(remote) && remote.length) cache = remote
        else if (cache.length) await persist()
      } catch {}
    }
  }
  return cache
}
export const accountsCountSync = () => (cache ? cache.length : fileLoad().length)
const norm = (e: string) => String(e || '').trim().toLowerCase()
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(norm(e))
function hashPw(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString('hex')
}
export async function signup(email: string, password: string, name = '') {
  const accounts = await ensureAccountsLoaded()
  const em = norm(email)
  if (!validEmail(em)) return { ok: false as const, error: 'Sahi email likhein' }
  if (!password || password.length < 8) return { ok: false as const, error: 'Password kam az kam 8 characters ho' }
  if (accounts.some((a) => a.email === em)) return { ok: false as const, error: 'Ye email pehle se registered hai, login karein' }
  const salt = randomBytes(16).toString('hex')
  const account: Account = {
    id: randomBytes(8).toString('hex'), email: em,
    name: String(name || '').trim().slice(0, 60) || em.split('@')[0],
    role: accounts.length === 0 ? 'owner' : 'member',
    salt, hash: hashPw(password, salt), created: new Date().toISOString(),
  }
  accounts.push(account); cache = accounts; await persist()
  return { ok: true as const, account }
}
export async function login(email: string, password: string) {
  const accounts = await ensureAccountsLoaded()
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
