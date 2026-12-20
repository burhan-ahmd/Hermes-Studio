import { createFileRoute } from '@tanstack/react-router'
import { nexoraStats } from '../../../server/nexora-brain'
import { isAuthenticated } from '../../../server/auth-middleware'
import {
  aggregateGatewaySessions,
  aggregateLocalSessions,
} from '../../../lib/dashboard-stats'
import type { DashboardAggregate } from '../../../lib/dashboard-stats'

// Dashboard ka ek hi counters payload: nexoraStats() ke bumpStat counters
// (tool executions waghera) + stored conversations se asal totals/activity.
// Pehle top tiles sessions-summary se sum hote thay jahan tokenCount
// hardcoded 0 tha — ab sab tiles yahin se aate hain, contradiction khatam.
async function dashboardAggregate(): Promise<DashboardAggregate> {
  const { ensureGatewayProbed, getCapabilities } = await import(
    '../../../server/gateway-capabilities'
  )
  const caps = await ensureGatewayProbed().catch(() => null)
  if (caps?.sessions ?? getCapabilities().sessions) {
    try {
      const { listSessions } = await import('../../../server/hermes-api')
      const response: any = await listSessions(200, 0)
      const list = Array.isArray(response) ? response : (response?.data ?? response?.items ?? [])
      return aggregateGatewaySessions(list)
    } catch {
      // Gateway list fail — local store par gir jao, fake zero nahi.
    }
  }
  const { listLocalSessions, getLocalMessages } = await import(
    '../../../server/local-session-store'
  )
  return aggregateLocalSessions(
    listLocalSessions().map((s) => ({ id: s.id, messages: getLocalMessages(s.id) })),
  )
}

export const Route = createFileRoute('/api/nexora/stats')({
  server: { handlers: { GET: async ({ request }) => {
    if (!isAuthenticated(request)) return Response.json({ ok:false, error:'Unauthorized' }, { status:401 })
    const [stats, aggregate] = await Promise.all([
      nexoraStats(),
      dashboardAggregate().catch(() => null),
    ])
    return Response.json({
      ...stats,
      // chat_messages (bumpStat) asal mein processed turns hain; stored
      // messages ka total aggregate se aata hai — dono alag naam, alag sach.
      chat_turns: stats.chat_messages,
      // api_calls sirf apni Nexora API key se aayi calls gin-ta hai,
      // model/provider calls nahi — UI label isi scope ko kehta hai.
      api_calls_scope: 'own-api-key',
      ...(aggregate ?? {}),
    })
  } } },
})
