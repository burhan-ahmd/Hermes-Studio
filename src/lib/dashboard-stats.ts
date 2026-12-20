// Dashboard counters ka ek hi asal source.
//
// Pehle top tiles /api/sessions se sum hote thay (local summary mein
// tokenCount hardcoded 0, tool_call_count tha hi nahi) jabke neeche wala
// card /api/nexora/stats ke bumpStat counter se — is liye Messages 153,
// Tokens 0, Tool Calls 0 aur "Tool Calls Used 37" ek saath dikhte thay.
// Ab server ek hi payload deta hai: stored messages se totals, har message
// ke asal timestamp se 14-day activity, aur tokens ya provider-reported
// (gateway) ya wazeh labelled estimate (local; provider usage record
// nahi hota, fake 0 kabhi nahi).

import { normalizeMessageTimestamp } from './message-time'

export const DASHBOARD_TIME_ZONE = 'Asia/Karachi'
export const ACTIVITY_DAYS = 14

export type ActivityDay = {
  /** YYYY-MM-DD (Asia/Karachi) */
  date: string
  /** Chart label, e.g. "Dec 20" */
  label: string
  messages: number
  /** Us din active distinct sessions */
  sessions: number
}

export type DashboardAggregate = {
  sessions_total: number
  messages_total: number
  /** Messages jinka timestamp parse nahi hua — total mein hain, chart mein nahi */
  undated_messages: number
  /** Provider-reported (gateway) ya chars/4 estimate (local) */
  tokens_total: number
  tokens_source: 'provider' | 'estimated'
  activity_14d: ActivityDay[]
}

const dayKeyFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: DASHBOARD_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const dayLabelFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: DASHBOARD_TIME_ZONE,
  month: 'short',
  day: 'numeric',
})

export function dayKey(ms: number): string {
  return dayKeyFmt.format(new Date(ms))
}

/** Aakhri 14 din (aaj samait), purane se naye — khaali din zero ke saath rehte hain. */
export function emptyActivity(nowMs: number): Array<ActivityDay> {
  const days: Array<ActivityDay> = []
  const seen = new Set<string>()
  // PKT mein DST nahi; phir bhi key-dedup se har calendar din ek hi dafa aata hai.
  for (let i = ACTIVITY_DAYS - 1; i >= 0; i--) {
    const ms = nowMs - i * 86_400_000
    const key = dayKey(ms)
    if (seen.has(key)) continue
    seen.add(key)
    days.push({ date: key, label: dayLabelFmt.format(new Date(ms)), messages: 0, sessions: 0 })
  }
  return days
}

/** chars/4 — context-usage route wala hi estimate, hamesha "estimated" label ke saath. */
export function estimateTokens(chars: number): number {
  return chars > 0 ? Math.ceil(chars / 4) : 0
}

type LocalMessageLike = { timestamp?: unknown; content?: unknown }
type LocalSessionLike = { id: string; messages: Array<LocalMessageLike> }

/**
 * Local (portable) mode: stored conversations hi sach hain.
 * Messages total = asal stored count; chart har message ke apne
 * timestamp par bucket hota hai (session updatedAt par nahi — wahi
 * purani diagonal-line wali ghalti thi).
 */
export function aggregateLocalSessions(
  sessions: Array<LocalSessionLike>,
  nowMs: number = Date.now(),
): DashboardAggregate {
  const activity = emptyActivity(nowMs)
  const byDay = new Map(activity.map((d) => [d.date, d]))
  const sessionsByDay = new Map<string, Set<string>>()
  let messagesTotal = 0
  let undated = 0
  let chars = 0

  for (const session of sessions) {
    for (const msg of session.messages ?? []) {
      messagesTotal += 1
      if (typeof msg?.content === 'string') chars += msg.content.length
      const ms = normalizeMessageTimestamp(msg?.timestamp)
      if (ms === null) {
        undated += 1
        continue
      }
      const day = byDay.get(dayKey(ms))
      if (!day) continue // 14 din se purana — total mein hai, chart window se bahar
      day.messages += 1
      let set = sessionsByDay.get(day.date)
      if (!set) sessionsByDay.set(day.date, (set = new Set()))
      set.add(session.id)
    }
  }
  for (const day of activity) day.sessions = sessionsByDay.get(day.date)?.size ?? 0

  return {
    sessions_total: sessions.length,
    messages_total: messagesTotal,
    undated_messages: undated,
    tokens_total: estimateTokens(chars),
    tokens_source: 'estimated',
    activity_14d: activity,
  }
}

type GatewaySessionLike = {
  message_count?: number | null
  input_tokens?: number | null
  output_tokens?: number | null
  /** epoch seconds */
  started_at?: number | null
}

/**
 * Gateway mode: provider ke asal message/token counts.
 * Gateway per-message timestamps nahi deta, is liye session ke messages
 * us ke start day par bucket hote hain (local mode jaisa exact nahi).
 */
export function aggregateGatewaySessions(
  sessions: Array<GatewaySessionLike>,
  nowMs: number = Date.now(),
): DashboardAggregate {
  const activity = emptyActivity(nowMs)
  const byDay = new Map(activity.map((d) => [d.date, d]))
  let messagesTotal = 0
  let tokensTotal = 0
  let undated = 0

  for (const s of sessions) {
    const msgs = s.message_count ?? 0
    messagesTotal += msgs
    tokensTotal += (s.input_tokens ?? 0) + (s.output_tokens ?? 0)
    const ms = normalizeMessageTimestamp(s.started_at)
    if (ms === null) {
      undated += msgs
      continue
    }
    const day = byDay.get(dayKey(ms))
    if (day) {
      day.messages += msgs
      day.sessions += 1
    }
  }

  return {
    sessions_total: sessions.length,
    messages_total: messagesTotal,
    undated_messages: undated,
    tokens_total: tokensTotal,
    tokens_source: 'provider',
    activity_14d: activity,
  }
}
