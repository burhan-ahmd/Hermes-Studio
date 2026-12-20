import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { requireLocalOrAuth } from '../../server/auth-middleware'
import { addMemory, deleteMemory, importMemory, listMemory, updateMemory } from '../../server/nexora-brain'
const unauth = () => json({ ok: false, error: 'Unauthorized' }, { status: 401 })
export const Route = createFileRoute('/api/memory')({
  server: { handlers: {
    GET: async ({ request }) => {
      if (!requireLocalOrAuth(request)) return unauth()
      const memory = listMemory()
      return json({ ok: true, memory, total: memory.length })
    },
    POST: async ({ request }) => {
      if (!requireLocalOrAuth(request)) return unauth()
      const body: any = await request.json().catch(() => ({}))
      if (body.action === 'import') return json({ ok: true, ...importMemory(body.entries || []) })
      const entry = addMemory(body.text, body.kind)
      if (!entry) return json({ ok: false, error: 'Memory text required' }, { status: 400 })
      return json({ ok: true, entry, total: listMemory().length })
    },
    PATCH: async ({ request }) => {
      if (!requireLocalOrAuth(request)) return unauth()
      const body: any = await request.json().catch(() => ({}))
      const entry = updateMemory(String(body.id || ''), body)
      if (!entry) return json({ ok: false, error: 'Memory not found' }, { status: 404 })
      return json({ ok: true, entry })
    },
    DELETE: async ({ request }) => {
      if (!requireLocalOrAuth(request)) return unauth()
      const body: any = await request.json().catch(() => ({}))
      const id = String(body.id || new URL(request.url).searchParams.get('id') || '')
      const removed = deleteMemory(id)
      if (!removed) return json({ ok: false, error: 'Memory not found' }, { status: 404 })
      return json({ ok: true, removed, total: listMemory().length })
    },
  } },
})
