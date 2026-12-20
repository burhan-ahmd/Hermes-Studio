import { describe, expect, it } from 'vitest'
import {
  getMessageTimestampOrNull,
  normalizeMessageTimestamp,
  safeIsoTimestamp,
  sortMessagesChronologically,
} from '@/lib/message-time'

const T = 1_760_000_000_000

describe('normalizeMessageTimestamp', () => {
  it('seconds aur ms ek hi epoch-ms dete hain', () => {
    expect(normalizeMessageTimestamp(T / 1000)).toBe(T)
    expect(normalizeMessageTimestamp(T)).toBe(T)
    expect(normalizeMessageTimestamp(new Date(T).toISOString())).toBe(T)
    expect(normalizeMessageTimestamp(String(T))).toBe(T)
  })

  it('invalid/huge time null hai, RangeError nahi', () => {
    expect(normalizeMessageTimestamp(undefined)).toBeNull()
    expect(normalizeMessageTimestamp(0)).toBeNull()
    expect(normalizeMessageTimestamp(-5)).toBeNull()
    expect(normalizeMessageTimestamp(Number.NaN)).toBeNull()
    expect(normalizeMessageTimestamp(9e24)).toBeNull()
    expect(normalizeMessageTimestamp('garbage')).toBeNull()
    expect(safeIsoTimestamp(9e24)).toBeUndefined()
    expect(safeIsoTimestamp(T)).toBe(new Date(T).toISOString())
  })

  it('createdAt timestamp par jeet-ta hai, receive-time event nahi', () => {
    expect(
      getMessageTimestampOrNull({
        createdAt: new Date(T).toISOString(),
        timestamp: T + 5000,
      }),
    ).toBe(T)
    expect(getMessageTimestampOrNull({ __receiveTime: T })).toBeNull()
  })
})

describe('sortMessagesChronologically', () => {
  it('bina-time top par nahi phenkta, position rakhta hai', () => {
    const sorted = sortMessagesChronologically([
      { role: 'user', timestamp: T, id: 'a' },
      { role: 'assistant', id: 'streaming' },
      { role: 'assistant', timestamp: T + 60_000, id: 'b' },
    ])
    expect(sorted.map((m) => m.id)).toEqual(['a', 'streaming', 'b'])
  })

  it('streaming placeholder end par rehta hai', () => {
    const sorted = sortMessagesChronologically([
      { role: 'user', timestamp: T, id: 'a' },
      { role: 'assistant', timestamp: T + 1000, id: 'ack' },
      { role: 'assistant', __streamingStatus: 'streaming', id: 'ph' },
    ])
    expect(sorted.map((m) => m.id)).toEqual(['a', 'ack', 'ph'])
  })

  it('seconds wala message ms walon ke beech sahi jagah par hai', () => {
    const sorted = sortMessagesChronologically([
      { role: 'assistant', timestamp: T + 2000, id: 'c' },
      { role: 'user', timestamp: (T + 1000) / 1000, id: 'b' },
      { role: 'user', timestamp: T, id: 'a' },
    ])
    expect(sorted.map((m) => m.id)).toEqual(['a', 'b', 'c'])
  })

  it('asal repeat (alag id, ek text) dono rehte hain, order waqt se', () => {
    const sorted = sortMessagesChronologically([
      { role: 'user', timestamp: T + 5000, id: 'u2' },
      { role: 'assistant', timestamp: T + 1000, id: 'r1' },
      { role: 'user', timestamp: T, id: 'u1' },
      { role: 'assistant', timestamp: T + 6000, id: 'r2' },
    ])
    expect(sorted.map((m) => m.id)).toEqual(['u1', 'r1', 'u2', 'r2'])
  })

  it('koi timed na ho to input order hi chronology hai', () => {
    const sorted = sortMessagesChronologically([
      { role: 'assistant', id: 'x' },
      { role: 'user', id: 'y' },
    ])
    expect(sorted.map((m) => m.id)).toEqual(['x', 'y'])
  })
})
