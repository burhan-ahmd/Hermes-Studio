import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { z } from 'zod'
import {
  clearSessionCookie,
  createSessionCookie,
  generateSessionToken,
  getSessionTokenFromCookie,
  revokeSessionToken,
  storeSessionToken,
  verifyPassword,
} from '../../server/auth-middleware'
import { accountById, ensureAccountsLoaded, login, publicAccount, signup } from '../../server/accounts'
import { getUserIdFromToken } from '../../server/auth-middleware'
import {
  getClientIp,
  rateLimit,
  rateLimitResponse,
  requireJsonContentType,
} from '../../server/rate-limit'

const AuthSchema = z.object({
  action: z.enum(['login', 'signup', 'logout', 'me']).default('login'),
  email: z.string().max(200).optional().default(''),
  name: z.string().max(80).optional().default(''),
  password: z.string().max(200).optional().default(''),
})

export const Route = createFileRoute('/api/auth')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const csrfCheck = requireJsonContentType(request)
        if (csrfCheck) return csrfCheck
        const ip = getClientIp(request)
        if (!rateLimit(`auth:${ip}`, 20, 60_000)) return rateLimitResponse()
        try {
          const raw = await request.json().catch(() => ({}))
          const parsed = AuthSchema.safeParse(raw)
          if (!parsed.success) return json({ ok: false, error: 'Invalid request' }, { status: 400 })
          const { action, email, name, password } = parsed.data

          if (action === 'logout') {
            const token = getSessionTokenFromCookie(request.headers.get('cookie'))
            if (token) revokeSessionToken(token)
            return json({ ok: true }, { headers: { 'Set-Cookie': clearSessionCookie() } })
          }
          if (action === 'me') {
            const token = getSessionTokenFromCookie(request.headers.get('cookie'))
            const account = token ? await accountById(getUserIdFromToken(token)) : null
            const accounts = await ensureAccountsLoaded()
            return json({ ok: true, user: account ? publicAccount(account) : null, needsSetup: accounts.length === 0 })
          }
          if (action === 'signup') {
            const result = await signup(email, password, name)
            if (!result.ok) return json({ ok: false, error: result.error }, { status: 400 })
            const token = generateSessionToken()
            storeSessionToken(token, result.account.id, result.account.role)
            return json(
              { ok: true, user: publicAccount(result.account) },
              { headers: { 'Set-Cookie': createSessionCookie(token) } },
            )
          }
          // login: email+password account, ya purana HERMES_PASSWORD (email khali)
          if (email) {
            const result = await login(email, password)
            if (!result.ok) {
              await new Promise((r) => setTimeout(r, 600))
              return json({ ok: false, error: result.error }, { status: 401 })
            }
            if (result.account.role !== 'owner')
              return json({ ok: false, error: 'Ye account owner nahi hai, access band hai' }, { status: 403 })
            const token = generateSessionToken()
            storeSessionToken(token, result.account.id, result.account.role)
            return json(
              { ok: true, user: publicAccount(result.account) },
              { headers: { 'Set-Cookie': createSessionCookie(token) } },
            )
          }
          if (!verifyPassword(password)) {
            await new Promise((r) => setTimeout(r, 600))
            return json({ ok: false, error: 'Email ya password ghalat hai' }, { status: 401 })
          }
          const token = generateSessionToken()
          storeSessionToken(token)
          return json({ ok: true }, { headers: { 'Set-Cookie': createSessionCookie(token) } })
        } catch (err) {
          if (import.meta.env.DEV) console.error('[/api/auth] Error:', err)
          return json({ ok: false, error: 'Authentication failed' }, { status: 500 })
        }
      },
    },
  },
})
