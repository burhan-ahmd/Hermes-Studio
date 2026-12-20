import { json } from '@tanstack/react-start'
import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '../../server/auth-middleware'
import { PROVIDERS, getSelection, isConnected } from '../../server/model-selection'

// EK hi model system (model-selection): dropdowns mein sirf configured
// chat models — primary halka DeepSeek + asal Groq fallback. Pehle ye
// Groq /v1/models ka raw catalog deta tha (llama-3.1-8b-instant samait,
// jo is account par 404 hai) aur auth-store ke flagship models bhi —
// duplicate/be-asar dropdown entries wahi se aati theen.
export const Route = createFileRoute('/api/models')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAuthenticated(request)) {
          return json({ ok: false, error: 'Unauthorized' }, { status: 401 })
        }
        const active = await getSelection().catch(() => null)
        const seen = new Set<string>()
        const models: Array<{ id: string; name: string; provider: string }> = []
        // Active provider pehle, taake dropdown ka pehla item asal model ho.
        const ordered = [...PROVIDERS].sort((a, b) =>
          (b.id === active?.provider ? 1 : 0) - (a.id === active?.provider ? 1 : 0))
        for (const p of ordered) {
          if (!isConnected(p)) continue
          for (const id of p.chatModels) {
            const key = `${p.id}/${id}`
            if (seen.has(key)) continue
            seen.add(key)
            models.push({ id, name: id, provider: p.id })
          }
        }
        if (active?.provider === 'manual' && !seen.has(`manual/${active.model}`)) {
          models.unshift({ id: active.model, name: active.model, provider: 'manual' })
        }
        return json({
          ok: true,
          object: 'list',
          data: models,
          models,
          configuredProviders: [...new Set(models.map((m) => m.provider))],
          active,
          source: 'model-selection',
        })
      },
    },
  },
})
