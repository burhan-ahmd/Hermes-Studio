import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { requireLocalOrAuth } from '../../server/auth-middleware'
import {
  HERMES_API,
  ensureGatewayProbed,
  getCapabilities,
} from '../../server/gateway-capabilities'
import { getMemory } from '../../server/hermes-api'
import { nexoraStore } from '../../server/nexora-brain'

export const Route = createFileRoute('/api/memory')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!requireLocalOrAuth(request) && process.env.HERMES_EXTERNAL_PROVIDER !== '1') {
          return json({ ok: false, error: 'Unauthorized' }, { status: 401 })
        }

        await ensureGatewayProbed()
        if (!getCapabilities().memory) {
          const s = nexoraStore()
          return json({ ok: true, portable: true, memory: s.memory, entries: s.memory.map((m:any)=>({ content: `[${m.kind}] ${m.text}`, created_at: m.at })), total: s.memory.length })
        }

        try {
          return json(await getMemory())
        } catch (err) {
          return json(
            { error: err instanceof Error ? err.message : String(err) },
            { status: 500 },
          )
        }
      },
    },
  },
})
