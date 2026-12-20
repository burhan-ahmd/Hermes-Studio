// Single source of truth for Clear / New Chat (portable mode).
// Ek click = user + agent + first message sab saaf, koi refresh nahi.
// clearedAt epoch har source (localStorage, query cache, realtime buffer,
// persisted pending, server history) par filter lagata hai taake purani
// message kahin se wapas na aaye. Supervisor memory server par mehfooz.
import { getMessageTimestamp } from './utils'
import type { ChatMessage } from './types'

export const CLEARED_AT_KEY = 'nexora_chat_cleared_at'
export const CHAT_CLEARED_EVENT = 'nexora:chat-cleared'

export function getClearedAt(session = 'main'): number {
  try {
    const per = Number(window.localStorage.getItem(`${CLEARED_AT_KEY}:${session}`) || 0) || 0
    return per || (session === 'main' ? Number(window.localStorage.getItem(CLEARED_AT_KEY) || 0) || 0 : 0)
  } catch { return 0 }
}

export function markChatCleared(session = 'main'): number {
  const now = Date.now()
  try {
    window.localStorage.setItem(`${CLEARED_AT_KEY}:${session}`, String(now)); if (session === 'main') window.localStorage.setItem(CLEARED_AT_KEY, String(now))
    if (session==='main') window.localStorage.removeItem('hermes_portable_chat_main')
    const doomed: Array<string> = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (!key?.startsWith('hermes_pending_msg_')) continue
      // Sirf isi chat ka pending — pehle side Clear doosri chats ke pending
      // bhi delete kar deta tha.
      if (key === `hermes_pending_msg_${session}`) { doomed.push(key); continue }
      try {
        const parsed = JSON.parse(window.localStorage.getItem(key) || '{}')
        if (parsed.friendlyId === session || parsed.sessionKey === session) doomed.push(key)
      } catch { /* doosri chat ka corrupt pending chhoro */ }
    }
    doomed.forEach((key) => window.localStorage.removeItem(key))
    window.dispatchEvent(new CustomEvent(CHAT_CLEARED_EVENT, { detail: { at: now, session } }))
  } catch {}
  return now
}

export function isAfterClear(message: ChatMessage, clearedAt = getClearedAt()): boolean {
  if (!clearedAt) return true
  if ((message as any).__streamingStatus === 'streaming') return true
  const ts = getMessageTimestamp(message)
  // Timestamp na ho to purani message samjho — clear ke baad ki har asal
  // message (optimistic/server) timestamp rakhti hai.
  return ts > clearedAt
}

export function filterAfterClear(messages: Array<ChatMessage>, session = 'main'): Array<ChatMessage> {
  const clearedAt = getClearedAt(session)
  if (!clearedAt) return messages
  return messages.filter((m) => isAfterClear(m, clearedAt))
}
