import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_DAYS,
  aggregateGatewaySessions,
  aggregateLocalSessions,
  estimateTokens,
} from '@/lib/dashboard-stats'

// 2026-12-20 13:54 PKT = 08:54 UTC
const NOW = Date.parse('2026-12-20T08:54:00Z')
const HOUR = 3_600_000
const DAY = 86_400_000

describe('aggregateLocalSessions', () => {
  it('totals stored messages across sessions, tokens estimated from chars', () => {
    const agg = aggregateLocalSessions(
      [
        {
          id: 'main',
          messages: [
            { timestamp: NOW - HOUR, content: 'abcd' },
            { timestamp: NOW - 2 * HOUR, content: 'abcdefgh' },
          ],
        },
        { id: 'side', messages: [{ timestamp: NOW - DAY, content: '' }] },
      ],
      NOW,
    )
    expect(agg.sessions_total).toBe(2)
    expect(agg.messages_total).toBe(3)
    expect(agg.tokens_total).toBe(3) // ceil(12/4)
    expect(agg.tokens_source).toBe('estimated')
    expect(agg.undated_messages).toBe(0)
  })

  it('activity is a full 14 days with zeros, bucketed by message timestamp (PKT)', () => {
    const agg = aggregateLocalSessions(
      [
        {
          id: 'main',
          messages: [
            { timestamp: NOW, content: 'a' },
            { timestamp: NOW - 3 * DAY, content: 'b' },
            { timestamp: NOW - 3 * DAY - HOUR, content: 'c' },
          ],
        },
        { id: 'side', messages: [{ timestamp: NOW - 3 * DAY, content: 'd' }] },
      ],
      NOW,
    )
    expect(agg.activity_14d).toHaveLength(ACTIVITY_DAYS)
    const today = agg.activity_14d[ACTIVITY_DAYS - 1]
    expect(today.date).toBe('2026-12-20')
    expect(today.messages).toBe(1)
    expect(today.sessions).toBe(1)
    const threeDaysAgo = agg.activity_14d[ACTIVITY_DAYS - 4]
    expect(threeDaysAgo.date).toBe('2026-12-17')
    expect(threeDaysAgo.messages).toBe(3)
    expect(threeDaysAgo.sessions).toBe(2) // distinct sessions that day
    // Leading empty days stay — no trimming into a fake diagonal.
    expect(agg.activity_14d[0].messages).toBe(0)
    expect(agg.activity_14d.reduce((n, d) => n + d.messages, 0)).toBe(4)
  })

  it('PKT midnight: 20:00 UTC is already next day in Karachi', () => {
    // 2026-12-19T20:30Z = 2026-12-20 01:30 PKT
    const agg = aggregateLocalSessions(
      [{ id: 'main', messages: [{ timestamp: Date.parse('2026-12-19T20:30:00Z'), content: 'x' }] }],
      NOW,
    )
    expect(agg.activity_14d[ACTIVITY_DAYS - 1].messages).toBe(1)
  })

  it('undated/old messages count in total but not in the 14-day chart', () => {
    const agg = aggregateLocalSessions(
      [
        {
          id: 'main',
          messages: [
            { timestamp: 'garbage', content: 'x' },
            { timestamp: NOW - 30 * DAY, content: 'y' },
            { timestamp: NOW, content: 'z' },
          ],
        },
      ],
      NOW,
    )
    expect(agg.messages_total).toBe(3)
    expect(agg.undated_messages).toBe(1)
    expect(agg.activity_14d.reduce((n, d) => n + d.messages, 0)).toBe(1)
  })

  it('seconds timestamps are normalized', () => {
    const agg = aggregateLocalSessions(
      [{ id: 'main', messages: [{ timestamp: Math.floor(NOW / 1000), content: 'x' }] }],
      NOW,
    )
    expect(agg.activity_14d[ACTIVITY_DAYS - 1].messages).toBe(1)
  })
})

describe('aggregateGatewaySessions', () => {
  it('uses provider message/token counts', () => {
    const agg = aggregateGatewaySessions(
      [
        { message_count: 10, input_tokens: 100, output_tokens: 50, started_at: NOW / 1000 },
        { message_count: 5, input_tokens: 20, output_tokens: 5, started_at: (NOW - DAY) / 1000 },
      ],
      NOW,
    )
    expect(agg.sessions_total).toBe(2)
    expect(agg.messages_total).toBe(15)
    expect(agg.tokens_total).toBe(175)
    expect(agg.tokens_source).toBe('provider')
    expect(agg.activity_14d[ACTIVITY_DAYS - 1].messages).toBe(10)
    expect(agg.activity_14d[ACTIVITY_DAYS - 2].messages).toBe(5)
  })
})

describe('estimateTokens', () => {
  it('chars/4 ceiling, zero stays zero', () => {
    expect(estimateTokens(0)).toBe(0)
    expect(estimateTokens(1)).toBe(1)
    expect(estimateTokens(9)).toBe(3)
  })
})
