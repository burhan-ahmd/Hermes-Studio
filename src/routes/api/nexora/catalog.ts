import { createFileRoute } from '@tanstack/react-router'
import { composioCatalog } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/catalog')({
  server: { handlers: {
    GET: async ({ request }) => {
      const url = new URL(request.url)
      try { return Response.json(await composioCatalog(url.searchParams.get('search') || '')) }
      catch (e: any) { return Response.json({ ok: false, error: e.message }, { status: 503 }) }
    },
  } },
})
