// Render Postgres persistence (Ustad Ji order: sirf Render, Upstash nahi).
// DATABASE_URL Render blueprint se aata hai (free Postgres, 30-day expiry).
// Ek KV table mein JSON blobs: nexora store + sessions.
let pool: any = null
let ready: Promise<boolean> | null = null
export const pgConfigured = () => Boolean(process.env.DATABASE_URL)
async function getPool(): Promise<any | null> {
  if (!pgConfigured()) return null
  if (!pool) {
    // @ts-ignore - pg types nahi, runtime dep hai
    const { Pool } = await import('pg')
    const url = process.env.DATABASE_URL!
    pool = new Pool({ connectionString: url, max: 3,
      ssl: /render\.com|sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined })
  }
  if (!ready) ready = pool.query(
    'CREATE TABLE IF NOT EXISTS nexora_kv (k text PRIMARY KEY, v jsonb NOT NULL, updated_at timestamptz DEFAULT now())')
    .then(() => true).catch(() => { ready = null; return false })
  return (await ready) ? pool : null
}
// DATABASE_URL ho aur pool na mile to khamoshi se null/void nahi — throw,
// warna caller "DB khaali hai / save ho gaya" samajh kar data ura deta hai.
export async function pgGet(key: string): Promise<any | null> {
  const p = await getPool()
  if (!p) { if (pgConfigured()) throw new Error('Postgres unavailable'); return null }
  const r = await p.query('SELECT v FROM nexora_kv WHERE k=$1', [key])
  return r.rows[0]?.v ?? null
}
export async function pgSet(key: string, v: any): Promise<void> {
  const p = await getPool()
  if (!p) { if (pgConfigured()) throw new Error('Postgres unavailable'); return }
  await p.query('INSERT INTO nexora_kv(k,v,updated_at) VALUES($1,$2::jsonb,now()) ON CONFLICT(k) DO UPDATE SET v=$2::jsonb, updated_at=now()',
    [key, JSON.stringify(v)])
}
