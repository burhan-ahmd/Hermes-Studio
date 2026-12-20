import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getRedisClient, getRedisClientSync } from './redis-client'

const DATA_DIR = join(process.cwd(), '.runtime')
const SESSIONS_FILE = join(DATA_DIR, 'local-sessions.json')
const MAX_MESSAGES_PER_SESSION = 500

// Redis key prefix
const REDIS_PREFIX = 'hermes:studio'

export type LocalSession = {
  id: string
  title: string | null
  model: string | null
  createdAt: number
  updatedAt: number
  messageCount: number
}

export type LocalMessage = {
  id: string
  role: string
  content: string
  timestamp: number
  toolCalls?: unknown
  toolCallId?: string
  toolName?: string
}

type StoreData = {
  sessions: Record<string, LocalSession>
  messages: Record<string, Array<LocalMessage>>
}

// ─── In-memory cache ────────────────────────────────────────────────────────

let store: StoreData = { sessions: {}, messages: {} }

// ─── File-based persistence ─────────────────────────────────────────────────

function loadFromDisk(): void {
  try {
    if (existsSync(SESSIONS_FILE)) {
      const raw = readFileSync(SESSIONS_FILE, 'utf-8')
      const parsed = JSON.parse(raw) as StoreData
      if (parsed.sessions && parsed.messages) {
        store = parsed
      }
    }
  } catch {
    // ignore corrupt local cache
  }
}

function saveToDisk(): void {
  try {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(SESSIONS_FILE, JSON.stringify(store, null, 2))
  } catch {
    // ignore cache write failures
  }
  if (process.env.DATABASE_URL) {
    const snapshot = store
    import('./pg-store').then(({ pgSet }) => pgSet('nexora:sessions:v1', snapshot)).catch(() => {})
  }
}

// ─── Redis backend (optional) ────────────────────────────────────────────────
// Activated when REDIS_URL env var is set. Falls back to file store silently.

async function loadFromRedis(client: import('ioredis').Redis): Promise<void> {
  try {
    const sessionKeys = await client.hkeys(`${REDIS_PREFIX}:sessions`)
    const sessions: Record<string, LocalSession> = {}
    const messages: Record<string, Array<LocalMessage>> = {}

    for (const sid of sessionKeys) {
      const raw = await client.hget(`${REDIS_PREFIX}:sessions`, sid)
      if (raw) {
        try {
          sessions[sid] = JSON.parse(raw) as LocalSession
        } catch {
          // skip corrupt entry
        }
      }
      const msgs = await client.lrange(`${REDIS_PREFIX}:messages:${sid}`, 0, -1)
      messages[sid] = msgs.flatMap((m) => {
        try {
          return [JSON.parse(m) as LocalMessage]
        } catch {
          return []
        }
      })
    }

    // Merge: prefer Redis data (more recent) over file data
    store = {
      sessions: { ...store.sessions, ...sessions },
      messages: { ...store.messages, ...messages },
    }
  } catch {
    // Redis load failed — stick with file data
  }
}

async function saveSessionToRedis(
  client: import('ioredis').Redis,
  session: LocalSession,
): Promise<void> {
  try {
    await client.hset(
      `${REDIS_PREFIX}:sessions`,
      session.id,
      JSON.stringify(session),
    )
    // 30-day TTL on the sessions hash key
    await client.expire(`${REDIS_PREFIX}:sessions`, 60 * 60 * 24 * 30)
  } catch {
    // ignore Redis write failures
  }
}

async function appendMessageToRedis(
  client: import('ioredis').Redis,
  sessionId: string,
  message: LocalMessage,
): Promise<void> {
  try {
    const key = `${REDIS_PREFIX}:messages:${sessionId}`
    await client.rpush(key, JSON.stringify(message))
    await client.ltrim(key, -MAX_MESSAGES_PER_SESSION, -1)
    await client.expire(key, 60 * 60 * 24 * 30)
  } catch {
    // ignore Redis write failures
  }
}

async function deleteSessionFromRedis(
  client: import('ioredis').Redis,
  sessionId: string,
): Promise<void> {
  try {
    await client.hdel(`${REDIS_PREFIX}:sessions`, sessionId)
    await client.del(`${REDIS_PREFIX}:messages:${sessionId}`)
  } catch {
    // ignore
  }
}

// Bootstrap: load from file immediately, then connect shared Redis client.
// If REDIS_URL is set but Redis isn't ready yet (common in Docker during
// container startup), retry with exponential backoff before giving up.
loadFromDisk()
void (async () => {
  if (process.env.DATABASE_URL) {
    try { const { pgGet } = await import('./pg-store'); const remote = await pgGet('nexora:sessions:v1')
      if (remote?.sessions) { store = { sessions: { ...store.sessions, ...remote.sessions }, messages: { ...store.messages, ...remote.messages } }; console.log('[session-store] Render Postgres backend active') }
    } catch {}
  }
  if (!process.env.REDIS_URL) return // no Redis configured — skip entirely

  const delays = [2_000, 4_000, 8_000, 16_000] // max ~30s total
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const client = await getRedisClient()
    if (client) {
      await loadFromRedis(client)
      console.log('[session-store] Redis backend active')
      return
    }
    if (attempt < delays.length) {
      const wait = delays[attempt]
      console.log(`[session-store] Redis not ready — retrying in ${wait / 1000}s (attempt ${attempt + 1}/${delays.length})`)
      await new Promise((r) => setTimeout(r, wait))
    }
  }
  console.log('[session-store] Redis unavailable after retries — using file store')
})()

// ─── Deferred write scheduler ───────────────────────────────────────────────

let saveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleSave(): void {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    saveToDisk()
  }, 2000)
}

// ─── Public API ─────────────────────────────────────────────────────────────

export function listLocalSessions(): Array<LocalSession> {
  ensureLocalSession('main'); return Object.values(store.sessions).sort((a, b) => (a.id==='main'?-1:b.id==='main'?1:b.updatedAt-a.updatedAt))
}

export function getLocalSession(sessionId: string): LocalSession | null {
  return store.sessions[sessionId] ?? null
}

export function ensureLocalSession(
  sessionId: string,
  model?: string,
): LocalSession {
  if (!store.sessions[sessionId]) {
    store.sessions[sessionId] = {
      id: sessionId,
      title: null,
      model: model ?? null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messageCount: 0,
    }
    store.messages[sessionId] = []
    saveToDisk()
    if (getRedisClientSync()) void saveSessionToRedis(getRedisClientSync()!, store.sessions[sessionId])
  }
  return store.sessions[sessionId]
}

export function updateLocalSessionTitle(
  sessionId: string,
  title: string,
): void {
  const session = store.sessions[sessionId]
  if (session) {
    session.title = title
    session.updatedAt = Date.now()
    saveToDisk()
    if (getRedisClientSync()) void saveSessionToRedis(getRedisClientSync()!, session)
  }
}

export function touchLocalSession(sessionId: string): void {
  const session = store.sessions[sessionId]
  if (session) session.updatedAt = Date.now()
}

export function deleteLocalSession(sessionId: string): void {
  if (sessionId === 'main') return // Main chat permanent, delete kabhi nahi
  delete store.sessions[sessionId]
  delete store.messages[sessionId]
  saveToDisk()
  if (getRedisClientSync()) void deleteSessionFromRedis(getRedisClientSync()!, sessionId)
}

export function archiveMainSession(): string | null {
  const main = store.sessions['main']; const msgs = store.messages['main'] || []
  if (!main || !msgs.length) return null
  const id = `archived-${Date.now().toString(36)}`
  const firstUser = msgs.find((m) => m.role === 'user')
  store.sessions[id] = { ...main, id, title: (firstUser?.content || 'Previous chat').slice(0, 60), updatedAt: Date.now() }
  store.messages[id] = msgs
  store.sessions['main'] = { id: 'main', title: null, model: main.model, createdAt: Date.now(), updatedAt: Date.now(), messageCount: 0 }
  store.messages['main'] = []
  saveToDisk(); return id
}
export function clearLocalMessages(sessionId: string): void {
  store.messages[sessionId] = []
  const session = store.sessions[sessionId]
  if (session) { session.messageCount = 0; session.title = null; session.updatedAt = Date.now() }
  saveToDisk()
}

export function getLocalMessages(sessionId: string): Array<LocalMessage> {
  return store.messages[sessionId] ?? []
}

export function appendLocalMessage(
  sessionId: string,
  message: LocalMessage,
): void {
  ensureLocalSession(sessionId)
  if (!store.messages[sessionId]) store.messages[sessionId] = []
  // Result ek dafa: same id dobara append nahi (SSE + poll duplicate band).
  if (message.id && store.messages[sessionId].some((m) => m.id === message.id)) return
  // Duplicate band: same user message 15s ke andar dobara append nahi
  // (double POST / retry se 'Acha' do dafa show hota tha).
  if (message.role === 'user' && store.messages[sessionId].some((m) => m.role === 'user' && m.content === message.content && Math.abs((m.timestamp||0) - (message.timestamp||0)) < 15000)) return
  store.messages[sessionId].push(message)
  if (store.messages[sessionId].length > MAX_MESSAGES_PER_SESSION) {
    store.messages[sessionId] = store.messages[sessionId].slice(
      -MAX_MESSAGES_PER_SESSION,
    )
  }
  const session = store.sessions[sessionId]
  if (session) {
    session.messageCount = store.messages[sessionId].length
    session.updatedAt = Date.now()
    // Side chat auto-rename pehle message se; Main chat ka naam hamesha Main chat.
    if (sessionId === 'main') session.title = 'Main chat'
    else if (!session.title && message.role === 'user' && message.content?.trim()) {
      session.title = message.content.trim().replace(/\s+/g, ' ').slice(0, 60)
    }
  }
  saveToDisk()
  if (getRedisClientSync()) void appendMessageToRedis(getRedisClientSync()!, sessionId, message)
}

// ─── Client-format adapters ──────────────────────────────────────────────────

/** Convert a LocalSession → the session summary format the frontend expects */
export function toLocalSessionSummary(
  session: LocalSession,
): Record<string, unknown> {
  const msgs = store.messages[session.id] || []
  const firstUser = msgs.find((m) => m.role === 'user')?.content?.trim().replace(/\s+/g, ' ')
  const lastMsg = [...msgs].reverse().find((m) => m.content?.trim())?.content?.trim().replace(/\s+/g, ' ')
  const title = session.id === 'main' ? 'Main chat' : (session.title || (firstUser ? firstUser.slice(0, 60) : 'Side chat'))
  return {
    key: session.id,
    friendlyId: session.id,
    kind: 'chat',
    status: 'idle',
    model: session.model || '',
    label: title,
    title,
    derivedTitle: title,
    preview: lastMsg ? lastMsg.slice(0, 90) : '',
    tokenCount: 0,
    totalTokens: 0,
    message_count: msgs.length,
    messageCount: msgs.length,
    createdAt: new Date(session.createdAt).toISOString(),
    updatedAt: new Date(session.updatedAt).toISOString(),
    source: 'local',
  }
}

/** Convert a LocalMessage → the ChatMessage format the frontend expects */
export function toLocalChatMessage(
  msg: LocalMessage,
  index: number,
): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = []

  if (msg.role === 'tool') {
    content.push({
      type: 'tool_result',
      toolCallId: msg.toolCallId,
      toolName: msg.toolName,
      text: msg.content || '',
    })
  } else {
    if (msg.content) {
      content.push({ type: 'text', text: msg.content })
    }
  }

  return {
    id: msg.id,
    role: msg.role,
    content,
    text: msg.content || '',
    timestamp: msg.timestamp,
    createdAt: new Date(msg.timestamp).toISOString(),
    __historyIndex: index,
    source: 'local',
  }
}
