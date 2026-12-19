import { createFileRoute } from '@tanstack/react-router'
import { composioTools } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/tools')({
  server: { handlers: { GET: async ({ request }) => {
    const tk = new URL(request.url).searchParams.get('toolkit') || ''
    try { return Response.json(await composioTools(tk)) }
    catch (e:any) { return Response.json({ ok:false, error:e.message, tools:[] }, { status:503 }) }
  } } },
})
