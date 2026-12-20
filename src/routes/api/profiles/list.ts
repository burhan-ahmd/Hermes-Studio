import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { isAuthenticated } from '../../../server/auth-middleware'
import {
  getActiveProfileName,
  listProfiles,
} from '../../../server/profiles-browser'
import { listLocalSessions } from '../../../server/local-session-store'

export const Route = createFileRoute('/api/profiles/list')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAuthenticated(request)) {
          return json({ error: 'Unauthorized' }, { status: 401 })
        }
        try {
          const localCount = listLocalSessions().length
          return json({
            // Portable mode: asal sessions local store mein hain, profile
            // folder mein nahi — count wahi dikhao jo asal hai.
            profiles: listProfiles().map((pr: any) =>
              pr.active
                ? { ...pr, sessionCount: Math.max(pr.sessionCount || 0, localCount), model: pr.model || process.env.HERMES_DEFAULT_MODEL || undefined }
                : pr,
            ),
            activeProfile: getActiveProfileName(),
          })
        } catch (error) {
          return json(
            {
              error:
                error instanceof Error
                  ? error.message
                  : 'Failed to list profiles',
              profiles: [],
            },
            { status: 500 },
          )
        }
      },
    },
  },
})
