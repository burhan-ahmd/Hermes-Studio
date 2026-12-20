import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { getSessionTokenFromCookie, getUserIdFromToken, isAuthenticated } from '../../server/auth-middleware'
import { accountById, ensureAccountsLoaded, publicAccount } from '../../server/accounts'

export const Route = createFileRoute('/api/auth-check')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const accounts = await ensureAccountsLoaded()
        const token = getSessionTokenFromCookie(request.headers.get('cookie'))
        const account = token ? await accountById(getUserIdFromToken(token)) : null
        return json({
          authenticated: isAuthenticated(request),
          authRequired: true,
          needsSetup: accounts.length === 0,
          user: account ? publicAccount(account) : null,
        })
      },
    },
  },
})
