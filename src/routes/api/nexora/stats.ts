import { createFileRoute } from '@tanstack/react-router'
import { nexoraStats } from '../../../server/nexora-brain'
import { isAuthenticated } from '../../../server/auth-middleware'
export const Route = createFileRoute('/api/nexora/stats')({
  server: { handlers: { GET: async ({ request }) => {
    if (!isAuthenticated(request)) return Response.json({ ok:false, error:'Unauthorized' }, { status:401 })
    return Response.json(await nexoraStats())
  } } },
})
