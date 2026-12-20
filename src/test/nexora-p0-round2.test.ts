import { describe, it, expect, beforeAll, vi } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('@/server/redis-client', () => ({
  getRedisClient: () => Promise.resolve(null),
  getRedisClientSync: () => null,
}))

let accounts: any, auth: any, brain: any
beforeAll(async () => {
  process.env.NEXORA_DATA_DIR = mkdtempSync(join(tmpdir(), 'nexora-p0-test-'))
  delete process.env.DATABASE_URL
  delete process.env.REDIS_URL
  accounts = await import('@/server/accounts')
  auth = await import('@/server/auth-middleware')
  brain = await import('@/server/nexora-brain')
})

describe('signup owner access P0', () => {
  it('pehla signup owner, doosra signup band', async () => {
    const first = await accounts.signup('owner@example.com', 'password123', 'Owner')
    expect(first.ok).toBe(true)
    expect(first.account.role).toBe('owner')
    const second = await accounts.signup('doosra@example.com', 'password123', 'Doosra')
    expect(second.ok).toBe(false)
  })
  it('member token owner access nahi leta, owner token leta hai', async () => {
    const req = (t: string) => new Request('http://localhost/api/x', { headers: { cookie: `hermes-auth=${t}` } })
    const memberTok = auth.generateSessionToken()
    auth.storeSessionToken(memberTok, 'member-id', 'member')
    expect(auth.isAuthenticated(req(memberTok))).toBe(false)
    const owner = await accounts.login('owner@example.com', 'password123')
    expect(owner.ok).toBe(true)
    const ownerTok = auth.generateSessionToken()
    auth.storeSessionToken(ownerTok, owner.account.id, owner.account.role)
    expect(auth.isAuthenticated(req(ownerTok))).toBe(true)
  })
})

describe('write idempotency', () => {
  it('wahi key do dafa execute nahi hota', async () => {
    let calls = 0
    const key = brain.writeKey(['TEST_POST', { text: 'salaam' }, 'turn-1'])
    const a = await brain.executeWriteOnce(key, 'test', async () => { calls++; return { id: 'p1' } })
    const b = await brain.executeWriteOnce(key, 'test', async () => { calls++; return { id: 'p2' } })
    expect(calls).toBe(1)
    expect(a.duplicate).toBe(false)
    expect(b.duplicate).toBe(true)
    expect(b.cachedNote).toContain('p1')
  })
  it('failed write retry jaiz hai', async () => {
    let calls = 0
    const key = brain.writeKey(['TEST_POST', { text: 'fail' }, 'turn-2'])
    await expect(brain.executeWriteOnce(key, 'test', async () => { calls++; throw new Error('boom') })).rejects.toThrow('boom')
    const b = await brain.executeWriteOnce(key, 'test', async () => { calls++; return { id: 'ok' } })
    expect(calls).toBe(2)
    expect(b.duplicate).toBe(false)
  })
})

describe('scheduler parse guards', () => {
  it('har minute / 90 seconds baad / every 0m / 25 baje', () => {
    expect(brain.parseSchedule('har minute ping karo').interval_min).toBe(1)
    expect(brain.parseSchedule('90 seconds baad yaad dilao').next_run).toBeTruthy()
    expect(brain.parseSchedule('every 0m').next_run).toBeNull()
    expect(brain.parseSchedule('roz 25 baje report').next_run).toBeNull()
    expect(brain.parseSchedule('roz 9:99 baje report').next_run).toBeNull()
  })
})
