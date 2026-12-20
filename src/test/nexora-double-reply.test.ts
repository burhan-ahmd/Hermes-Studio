import { describe, it, expect, beforeAll } from 'vitest'

// Double-reply race (2026-12-20 live): fast ack/guess + slow tool jawab
// dono post, contradictory. Fix: grace mein worker khatam = sirf ek
// verified jawab; ack sirf jab bg task asal mein chal raha ho, aur wo
// bhi deterministic (model guess nahi); nested sub-agent pipeline band.
process.env.NEXORA_DATA_DIR = '/tmp/nexora-double-reply-test'
let brain: any, compat: any
beforeAll(async () => {
  brain = await import('../server/nexora-brain')
  compat = await import('../server/openai-compat-api')
})

describe('raceWithAckGrace', () => {
  it('tez worker grace mein khatam = done, ack ki zaroorat nahi', async () => {
    const r = await brain.raceWithAckGrace(Promise.resolve('verified'), 1000)
    expect(r).toEqual({ done: true, value: 'verified' })
  })
  it('slow worker grace par done nahi, result baad mein wahi promise se', async () => {
    let release!: (v: string) => void
    const worker = new Promise<string>((res) => { release = res })
    const r = await brain.raceWithAckGrace(worker, 20)
    expect(r.done).toBe(false)
    release('late result')
    await expect(worker).resolves.toBe('late result')
  })
})

describe('deterministicAck', () => {
  it('koi factual dawa / number / count nahi, sirf kaam shuru', () => {
    for (const q of ['instagram followers kitne hain batao', 'gmail check karo', 'repo check karo']) {
      const ack = brain.deterministicAck(q)
      expect(ack).not.toMatch(/\d/)
      expect(ack.toLowerCase()).not.toContain('followers hain')
      expect(ack).toContain('Ustad Ji')
    }
  })
  it('english query par english ack, topic ke saath', () => {
    expect(brain.deterministicAck('please create the draft')).toContain('draft work started')
  })
  it('attachment ack mein file naam, result ka dawa nahi', () => {
    const ack = brain.deterministicAck('', ['photo.jpg'])
    expect(ack).toContain('photo.jpg')
    expect(ack).not.toMatch(/\d/)
  })
})

describe('shouldSpawnNestedSubAgents (duplicate pipeline band)', () => {
  it('bg worker ke andar nested spawn kabhi nahi, chahe text mange', () => {
    expect(compat.shouldSpawnNestedSubAgents('ek agent laga kar research karke batao', { __worker: true })).toBe(false)
    expect(compat.shouldSpawnNestedSubAgents('sub-agent banao', { __sub: true })).toBe(false)
  })
  it('direct path par explicit sub-agent request ab bhi spawn hota hai', () => {
    expect(compat.shouldSpawnNestedSubAgents('sub-agent banao', {})).toBe(true)
    expect(compat.shouldSpawnNestedSubAgents('instagram followers kitne hain', {})).toBe(false)
  })
})
