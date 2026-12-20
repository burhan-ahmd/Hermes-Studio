import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '../../../server/auth-middleware'
import { composioTools } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/tools')({
  server: { handlers: { GET: async ({ request }) => {
    if (!isAuthenticated(request)) return Response.json({ ok:false, error:'Unauthorized' }, { status:401 })
    const tk = new URL(request.url).searchParams.get('toolkit') || ''
    try { return Response.json(await composioTools(tk)) }
    catch (e:any) { return Response.json({ ok:false, error:e.message, tools:[] }, { status:503 }) }
  } } },
})
