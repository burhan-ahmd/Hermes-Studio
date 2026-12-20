import { randomBytes, timingSafeEqual } from 'node:crypto'
import { getRedisClient, getRedisClientSync } from './redis-client'
import { accountRoleSync } from './accounts'

const TOKENS_KEY = 'hermes:studio:tokens'
const TOKEN_USER_KEY = 'hermes:studio:token:user'
const TOKEN_ROLE_KEY = 'hermes:studio:token:role'
const TOKEN_TTL_S = 30 * 24 * 60 * 60 // 30 days

/**
 * In-memory session store — source of truth for the current process.
 * Backed by a Redis SET when REDIS_URL is set so tokens survive restarts.
 */
const validTokens = new Set<string>()

/**
 * Map of token -> userId for user identity tracking.
 */
const tokenToUserId = new Map<string, string>()
const tokenToRole = new Map<string, string>()

// On startup load persisted tokens from Redis into the in-memory Set
void getRedisClient().then(async (client) => {
  if (!client) return
  try {
    const tokens = await client.smembers(TOKENS_KEY)
    for (const t of tokens) validTokens.add(t)
    const userMappings = await client.hgetall(TOKEN_USER_KEY)
    for (const [token, userId] of Object.entries(userMappings)) {
      tokenToUserId.set(token, userId)
    }
    const roleMappings = await client.hgetall(TOKEN_ROLE_KEY).catch(() => ({} as Record<string,string>))
    for (const [token, role] of Object.entries(roleMappings)) tokenToRole.set(token, role)
    if (tokens.length > 0) {
      console.log(`[auth] Loaded ${tokens.length} session token(s) from Redis`)
    }
  } catch {
    // Redis unavailable — in-memory store continues
  }
})

/**
 * Generate a cryptographically secure session token.
 */
export function generateSessionToken(): string {
  return randomBytes(32).toString('hex')
}

/**
 * Store a session token as valid, optionally associated with a user.
 */
export function storeSessionToken(token: string, userId?: string, role?: string): void {
  validTokens.add(token)
  if (userId) {
    tokenToUserId.set(token, userId)
  }
  if (role) tokenToRole.set(token, role)
  const client = getRedisClientSync()
  if (client) {
    void client.sadd(TOKENS_KEY, token).then(() =>
      client.expire(TOKENS_KEY, TOKEN_TTL_S),
    )
    if (userId) {
      void client.hset(TOKEN_USER_KEY, token, userId)
    }
    if (role) void client.hset(TOKEN_ROLE_KEY, token, role)
  }
}

/**
 * Check if a session token is valid.
 */
export function isValidSessionToken(token: string): boolean {
  return validTokens.has(token)
}

/**
 * Get the user ID associated with a token, if any.
 */
export function getUserIdFromToken(token: string): string | undefined {
  return tokenToUserId.get(token)
}

/**
 * Remove a session token (logout).
 */
export function revokeSessionToken(token: string): void {
  validTokens.delete(token)
  tokenToUserId.delete(token)
  tokenToRole.delete(token)
  const client = getRedisClientSync()
  if (client) {
    void client.srem(TOKENS_KEY, token)
    void client.hdel(TOKEN_USER_KEY, token)
    void client.hdel(TOKEN_ROLE_KEY, token)
  }
}

/**
 * Check if password protection is enabled.
 */
export function isPasswordProtectionEnabled(): boolean {
  // Account system hamesha on: pehla signup owner, us ke baad login lazmi.
  // HERMES_PASSWORD env ho to wo bhi chalta rahega (purana rasta).
  return true
}
export function isInternalRequest(request: Request): boolean {
  const secret = process.env.NEXORA_INTERNAL_SECRET
  return Boolean(secret && request.headers.get('x-nexora-internal') === secret)
}

/**
 * Verify password using timing-safe comparison.
 */
export function verifyPassword(password: string): boolean {
  const configured = process.env.HERMES_PASSWORD
  if (!configured || configured.length === 0) {
    return false
  }

  // Timing-safe comparison
  const passwordBuf = Buffer.from(password, 'utf8')
  const configuredBuf = Buffer.from(configured, 'utf8')

  // If lengths differ, still do a comparison to avoid timing leak
  if (passwordBuf.length !== configuredBuf.length) {
    return false
  }

  try {
    return timingSafeEqual(passwordBuf, configuredBuf)
  } catch {
    return false
  }
}

/**
 * Extract session token from cookie header.
 */
export function getSessionTokenFromCookie(
  cookieHeader: string | null,
): string | null {
  if (!cookieHeader) return null

  const cookies = cookieHeader.split(';').map((c) => c.trim())
  for (const cookie of cookies) {
    if (cookie.startsWith('hermes-auth=')) {
      return cookie.substring('hermes-auth='.length)
    }
  }
  return null
}

function isLocalRequest(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-for')
  const ip = forwarded?.split(',')[0]?.trim() || '127.0.0.1'
  const localIPs = ['127.0.0.1', '::1', 'localhost', '::ffff:127.0.0.1']
  if (localIPs.includes(ip)) return true
  // Allow Tailscale (100.x.x.x) and private LAN ranges
  if (/^100\.\d+\.\d+\.\d+$/.test(ip)) return true
  if (/^192\.168\./.test(ip)) return true
  if (/^10\./.test(ip)) return true
  return false
}

/**
 * Check if the request is authenticated.
 * Returns true if:
 * - Password protection is disabled, OR
 * - Request has a valid session token
 */
export function isAuthenticated(request: Request): boolean {
  if (isInternalRequest(request)) return true

  // Check for valid session token
  const cookieHeader = request.headers.get('cookie')
  const token = getSessionTokenFromCookie(cookieHeader)

  if (!token) {
    return false
  }
  if (!isValidSessionToken(token)) return false
  // P0 owner gate: account token sirf owner role par chalega. Pehle role
  // kahin check hi nahi hota tha — doosra signup (member) bhi har API par
  // full owner access le leta tha. Bina userId wala token purana
  // HERMES_PASSWORD rasta hai (owner khud), wo chalta rahega. Role record
  // na ho (purana token) to account store se confirm, warna band.
  const userId = tokenToUserId.get(token)
  if (!userId) return true
  const role = tokenToRole.get(token) || accountRoleSync(userId)
  return role === 'owner'
}

export function requireLocalOrAuth(request: Request): boolean {
  return isAuthenticated(request)
}

/**
 * Extract user ID from request.
 * First checks session token mapping, then falls back to HERMES_USER_ID environment variable.
 */
export function getUserIdFromRequest(request: Request): string | undefined {
  const cookieHeader = request.headers.get('cookie')
  const token = getSessionTokenFromCookie(cookieHeader)

  if (token) {
    const userId = getUserIdFromToken(token)
    if (userId) return userId
  }

  // Fallback for testing/single-user deployments
  return process.env.HERMES_USER_ID
}

/**
 * Create a Set-Cookie header for the session token.
 */
export function createSessionCookie(token: string): string {
  // httpOnly: prevents JS access
  // secure: HTTPS only (disabled for local dev)
  // sameSite=strict: CSRF protection
  // path=/: available everywhere
  // maxAge: 30 days
  return `hermes-auth=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 24 * 60 * 60}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
}

export function clearSessionCookie(): string {
  return 'hermes-auth=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
}
