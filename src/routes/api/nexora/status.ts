import { createFileRoute } from '@tanstack/react-router'
import { nexoraStatus, setPermission, addSchedule, composioConnectLink } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/status')({
  server: { handlers: {
    GET: async () => Response.json(await nexoraStatus()),
    POST: async ({ request }) => {
      const b: any = await request.json().catch(() => ({}))
      try {
        if (b.action === 'permission') return Response.json({ ok: true, permissions: setPermission(b.toolkit, b.permission, b.value) })
        if (b.action === 'schedule') return Response.json({ ok: true, schedule: addSchedule(String(b.text || '')) })
        if (b.action === 'connect') return Response.json({ ok: true, ...(await composioConnectLink(String(b.toolkit || ''), b.callback_url)) })
        return Response.json({ ok: false, error: 'unknown action' }, { status: 400 })
      } catch (e: any) { return Response.json({ ok: false, error: e.message }, { status: 503 }) }
    },
  } },
})
