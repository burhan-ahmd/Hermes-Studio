// Ek canonical message-time + chronology sort (SCREENING 3/5 sequence fix).
// Pehle teen alag sorts thay: seconds/ms mix, bina-time ts=0 top par,
// aur har jagah alag candidate order. Ab sab yahin se guzarta hai.

type MessageLike = Record<string, unknown> & { role?: unknown }

const MAX_DATE_MS = 8_640_000_000_000_000 // Date ki asal had; is se aage RangeError

/**
 * Kisi bhi timestamp value ko epoch-ms mein normalize karo.
 * Seconds / ms / µs / ns bands, numeric string, ISO string.
 * Invalid (NaN, <=0, Date range se bahar) => null, kabhi RangeError nahi.
 */
export function normalizeMessageTimestamp(value: unknown): number | null {
  let ms: number | null = null
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    if (value < 1e11) ms = value * 1000 // seconds
    else if (value < 1e14) ms = value // milliseconds
    else if (value < 1e17) ms = value / 1000 // microseconds
    else ms = value / 1e6 // nanoseconds
  } else if (typeof value === 'string' && value.trim().length > 0) {
    const trimmed = value.trim()
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return normalizeMessageTimestamp(Number(trimmed))
    }
    const parsed = Date.parse(trimmed)
    if (Number.isFinite(parsed) && parsed > 0) ms = parsed
  }
  if (ms === null || !Number.isFinite(ms) || ms <= 0 || ms > MAX_DATE_MS) {
    return null
  }
  return ms
}

/** RangeError-safe ISO string; invalid time par undefined. */
export function safeIsoTimestamp(value: unknown): string | undefined {
  const ms = normalizeMessageTimestamp(value)
  if (ms === null) return undefined
  try {
    return new Date(ms).toISOString()
  } catch {
    return undefined
  }
}

// Candidate order ek hi hai har jagah: createdAt pehle (server dono
// ek saath bhejta hai), phir timestamp, phir local/legacy fields.
// __receiveTime event-time nahi hai, wo sirf sort fallback hai.
const EVENT_TIME_KEYS = [
  'createdAt',
  'created_at',
  'timestamp',
  '__createdAt',
  'time',
  'ts',
] as const

export function getMessageTimestampOrNull(
  message: MessageLike | null | undefined,
): number | null {
  if (!message) return null
  for (const key of EVENT_TIME_KEYS) {
    const normalized = normalizeMessageTimestamp(message[key])
    if (normalized !== null) return normalized
  }
  return null
}

/** Purani compat: bina-time = 0 (clear-filter/display is par hain, sort nahi). */
export function getMessageTimestamp(
  message: MessageLike | null | undefined,
): number {
  return getMessageTimestampOrNull(message) ?? 0
}

function sortTimeOrNull(message: MessageLike): number | null {
  return (
    getMessageTimestampOrNull(message) ??
    normalizeMessageTimestamp(message.__receiveTime)
  )
}

function chronologyRank(message: MessageLike): number {
  const role =
    typeof message.role === 'string' ? message.role.toLowerCase() : ''
  const content = Array.isArray(message.content) ? message.content : []
  const hasToolCalls =
    content.some(
      (part) =>
        part !== null &&
        typeof part === 'object' &&
        (part as Record<string, unknown>).type === 'toolCall',
    ) ||
    (Array.isArray(message.streamToolCalls) &&
      message.streamToolCalls.length > 0) ||
    (Array.isArray(message.__streamToolCalls) &&
      message.__streamToolCalls.length > 0)
  if (role === 'user') return 0
  if (role === 'assistant' && hasToolCalls) return 1
  if (role === 'tool' || role === 'toolresult' || role === 'tool_result') {
    return 2
  }
  if (role === 'assistant') return 3
  return 4
}

function numericField(message: MessageLike, key: string): number | undefined {
  const value = message[key]
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined
}

/**
 * Do messages ka chronology compare. Bina-time wala timed ke BAAD aata
 * hai (top band); dono bina-time hon to caller ka index order rakhta hai.
 */
export function compareMessagesChronologically(
  left: MessageLike,
  right: MessageLike,
): number {
  const leftTime = sortTimeOrNull(left)
  const rightTime = sortTimeOrNull(right)
  if (leftTime !== null && rightTime !== null && leftTime !== rightTime) {
    return leftTime - rightTime
  }
  if (leftTime === null && rightTime !== null) return 1
  if (leftTime !== null && rightTime === null) return -1

  const rankDiff = chronologyRank(left) - chronologyRank(right)
  if (rankDiff !== 0) return rankDiff

  const leftHistory = numericField(left, '__historyIndex')
  const rightHistory = numericField(right, '__historyIndex')
  if (
    leftHistory !== undefined &&
    rightHistory !== undefined &&
    leftHistory !== rightHistory
  ) {
    return leftHistory - rightHistory
  }

  const leftSeq = numericField(left, '__realtimeSequence')
  const rightSeq = numericField(right, '__realtimeSequence')
  if (
    leftSeq !== undefined &&
    rightSeq !== undefined &&
    leftSeq !== rightSeq
  ) {
    return leftSeq - rightSeq
  }
  return 0
}

/**
 * Ek hi sort sab jagah. Bina-time message apni input position rakhta
 * hai: pehle wale timed message ka time inherit karta hai (streaming
 * placeholder end par hi rehta hai, top par nahi phenkta); shuru ke
 * bina-time pehle timed se just pehle rehte hain, jahan wo thay.
 */
export function sortMessagesChronologically<T extends MessageLike>(
  messages: Array<T>,
): Array<T> {
  const times = messages.map((message) => sortTimeOrNull(message))
  const firstTimed = times.find((time) => time !== null) ?? null
  const leadingCount =
    firstTimed === null ? times.length : times.indexOf(firstTimed)
  let prevTimed: number | null = null
  const effective = times.map((time, index) => {
    if (time !== null) {
      prevTimed = time
      return time
    }
    if (prevTimed !== null) return prevTimed + 0.001 * (index + 1)
    // Koi timed message hi nahi: input order hi chronology hai.
    if (firstTimed === null) return index
    return firstTimed - (leadingCount - index)
  })

  return messages
    .map((message, index) => ({ message, index }))
    .sort((left, right) => {
      const timeDiff = effective[left.index] - effective[right.index]
      if (timeDiff !== 0) return timeDiff
      // Effective time barabar (bina-time inherit) to input order jeet-ta
      // hai; asal barabar timestamps par rank/history/sequence tie-break.
      const bothTimed =
        times[left.index] !== null && times[right.index] !== null
      if (bothTimed) {
        const byCompare = compareMessagesChronologically(
          left.message,
          right.message,
        )
        if (byCompare !== 0) return byCompare
      }
      return left.index - right.index
    })
    .map(({ message }) => message)
}
