import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '../../../server/auth-middleware'
import { composioCatalog } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/catalog')({
  server: { handlers: {
    GET: async ({ request }) => {
      if (!isAuthenticated(request)) return Response.json({ ok:false, error:'Unauthorized' }, { status:401 })
      const url = new URL(request.url)
      try { return Response.json(await composioCatalog(url.searchParams.get('search') || '')) }
      catch (e: any) { return Response.json({ ok: false, error: e.message }, { status: 503 }) }
    },
  } },
})
