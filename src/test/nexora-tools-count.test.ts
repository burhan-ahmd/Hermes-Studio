import { describe, it, expect, beforeAll } from 'vitest'

// Ustad Ji 2026-12-20 14:05: "Nexora dont even know each connector has
// how many tools" — English "how many" trigger miss tha aur CONNECTED
// APPS note mein counts thay hi nahi.
process.env.NEXORA_DATA_DIR = '/tmp/nexora-tools-count-test'
let isToolsCountQuestion: (t: string) => boolean
let wantsAllConnectorsTools: (t: string) => boolean
let toolsCountNote: (r: any[]) => string
beforeAll(async () => {
  ;({ isToolsCountQuestion, wantsAllConnectorsTools, toolsCountNote } = await import('../server/nexora-brain'))
})

describe('isToolsCountQuestion', () => {
  it('English each connector how many tools pakarta hai', () => {
    expect(isToolsCountQuestion('how many tools does each connector have?')).toBe(true)
    expect(isToolsCountQuestion('The nexora dont even know that the each connector has how many tools?')).toBe(true)
    expect(isToolsCountQuestion('what tools does instagram have')).toBe(true)
  })
  it('Roman Urdu pakarta hai', () => {
    expect(isToolsCountQuestion('har connector ke kitne tools hain')).toBe(true)
    expect(isToolsCountQuestion('instagram ke paas kitne tools hain batao')).toBe(true)
    expect(isToolsCountQuestion('sab connectors ke tools list dikhao')).toBe(true)
  })
  it('aam baat par nahi chalta', () => {
    expect(isToolsCountQuestion('acha theek hai')).toBe(false)
    expect(isToolsCountQuestion('instagram followers kitne hain')).toBe(false)
  })
  it('each/every/har = saaray connected', () => {
    expect(wantsAllConnectorsTools('each connector tools')).toBe(true)
    expect(wantsAllConnectorsTools('har connector ke tools')).toBe(true)
    expect(wantsAllConnectorsTools('instagram tools kitne')).toBe(false)
  })
})

describe('toolsCountNote', () => {
  it('har connector exact count + kul total', () => {
    const note = toolsCountNote([
      { slug: 'instagram', count: 16 },
      { slug: 'facebook', count: 41 },
      { slug: 'tiktok', count: 9 },
    ])
    expect(note).toContain('instagram: 16 tools')
    expect(note).toContain('facebook: 41 tools')
    expect(note).toContain('Kul connected tools: 66')
  })
  it('fail wala invent band, exact limit', () => {
    const note = toolsCountNote([{ slug: 'github', error: 'Composio 500' }])
    expect(note).toContain('github: count confirm nahi hua')
    expect(note).toContain('invent mat karo')
    expect(note).not.toContain('Kul connected tools')
  })
})
