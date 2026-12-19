import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { isAuthenticated } from '../../server/auth-middleware'
import {
  SESSIONS_API_UNAVAILABLE_MESSAGE,
  ensureGatewayProbed,
  getGatewayCapabilities,
} from '../../server/hermes-api'
import { openaiChat } from '../../server/openai-compat-api'
import { requireJsonContentType } from '../../server/rate-limit'

export const Route = createFileRoute('/api/send')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isAuthenticated(request)) {
          return json({ ok: false, error: 'Unauthorized' }, { status: 401 })
        }
        const csrfCheck = requireJsonContentType(request)
        if (csrfCheck) return csrfCheck
        await ensureGatewayProbed()
        const caps = getGatewayCapabilities()
        // Portable mode (hosted OpenAI-compatible provider, e.g. Groq):
        // no Hermes sessions API, chat goes to /v1/chat/completions.
        if (!caps.sessions && caps.chatCompletions) {
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
          const messages = Array.isArray(body.messages)
            ? (body.messages as Array<{ role: string; content: string }>)
            : typeof body.message === 'string'
              ? [{ role: 'user', content: body.message }]
              : []
          if (messages.length === 0)
            return json({ ok: false, error: 'message or messages required' }, { status: 400 })
          try {
            const reply = await openaiChat(messages, {
              model: typeof body.model === 'string' ? body.model : undefined,
            })
            return json({ ok: true, reply, source: 'portable' })
          } catch (err) {
            return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 502 })
          }
        }
        if (!caps.sessions) {
          return json(
            { ok: false, error: SESSIONS_API_UNAVAILABLE_MESSAGE },
            { status: 503 },
          )
        }
        return json(
          {
            ok: false,
            error: 'Legacy send is not available in Hermes Studio.',
          },
          { status: 501 },
        )
      },
    },
  },
})
