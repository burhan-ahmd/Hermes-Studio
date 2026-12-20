import { json } from '@tanstack/react-start'
import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '../../../server/auth-middleware'
import { PROVIDERS, getSelection, setSelection, isConnected } from '../../../server/model-selection'

// Har connected API key = ek card, neeche usi ke models. Active selection
// wahi jo asal brain chala raha hai (model-selection single source).
async function fetchModels(base: string, key: string) {
  const b = base.replace(/\/$/, '')
  const url = b + (b.endsWith('/v1') ? '/models' : '/v1/models')
  const r = await fetch(url, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(20000) })
  const d: any = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`Models fetch fail HTTP ${r.status}: ${String(d?.error?.message || d?.message || '').slice(0, 160)}`)
  const list = (d.data || d.models || []).map((m: any) => typeof m === 'string' ? m : m.id || m.name).filter(Boolean)
  return [...new Set(list)] as string[]
}
export const Route = createFileRoute('/api/nexora/providers')({
  server: { handlers: {
    GET: async ({ request }) => {
      if (!isAuthenticated(request)) return json({ ok: false, error: 'Unauthorized' }, { status: 401 })
      const active = await getSelection()
      const providers = PROVIDERS.map((p) => ({
        id: p.id, label: p.label, base_url: p.base, note: p.note,
        connected: isConnected(p), authenticated: isConnected(p),
        models: p.chatModels.map((id) => ({ id })),
        selected: active.provider === p.id,
      }))
      return json({ ok: true, providers, active })
    },
    POST: async ({ request }) => {
      if (!isAuthenticated(request)) return json({ ok: false, error: 'Unauthorized' }, { status: 401 })
      const b: any = await request.json().catch(() => ({}))
      // Model select: asal brain bhi yahi chalega
      if (b.action === 'select') {
        try { const active = await setSelection(b.provider, b.model); return json({ ok: true, active }) }
        catch (e: any) { return json({ ok: false, error: e.message }, { status: 400 }) }
      }
      // Manual provider: naam + base URL + API key -> models fetch (key store nahi)
      const name = String(b.name || 'Custom').trim(), base = String(b.base_url || '').trim(), key = String(b.api_key || '')
      if (!/^https?:\/\//.test(base)) return json({ ok: false, error: 'Base URL sahi likhein (https://...)' }, { status: 400 })
      try {
        const models = await fetchModels(base, key)
        return json({ ok: true, provider: { id: name.toLowerCase().replace(/\s+/g, '-'), label: name, connected: true }, models: models.map((id) => ({ id })) })
      } catch (e: any) { return json({ ok: false, error: e.message }, { status: 502 }) }
    },
  } },
})
