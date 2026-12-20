import { json } from '@tanstack/react-start'
import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '../../../server/auth-middleware'

// Providers connected status + available models. Manual: base URL + API key
// bhej kar saaray models fetch (key store/log kabhi nahi hoti).
const KNOWN: Record<string, { label: string; base: string; envKey: string; models: string[] }> = {
  modelscope: { label: 'ModelScope (primary, halka)', base: 'https://api-inference.modelscope.ai/v1', envKey: 'MODELSCOPE_API_KEY',
    models: ['deepseek-ai/DeepSeek-V4.1-Flash-1017', 'Qwen/Qwen4-35B-A3B', 'Qwen/Qwen3.8-27B', 'deepseek-ai/DeepSeek-V4-Pro-0813'] },
  groq: { label: 'Groq (fallback)', base: 'https://api.groq.com/openai/v1', envKey: 'HERMES_API_TOKEN',
    models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile'] },
  alibaba: { label: 'Alibaba Model Studio (Singapore)', base: 'https://ws-d1hk65amzjco2oo2.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1', envKey: 'DASHSCOPE_API_KEY',
    models: ['qwen-audio-3.1-asr-flash', 'qwen-audio-3.1-tts-flash', 'qwen3.7-text-embedding'] },
}
async function fetchModels(base: string, key: string) {
  const url = base.replace(/\/$/, '') + (base.replace(/\/$/, '').endsWith('/v1') ? '/models' : '/v1/models')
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
      const provider = new URL(request.url).searchParams.get('provider') || ''
      const providers = Object.entries(KNOWN).map(([id, p]) => ({ id, label: p.label, authenticated: Boolean(process.env[p.envKey]), base_url: p.base }))
      const hit = KNOWN[provider.toLowerCase()] || KNOWN.modelscope
      let models = hit.models.map((id) => ({ id, description: '' }))
      // Live list try karo (key env se, bahir kabhi nahi)
      try { const live = await fetchModels(hit.base, process.env[hit.envKey] || ''); if (live.length) models = live.map((id) => ({ id, description: '' })) } catch {}
      return json({ ok: true, providers, models, active: 'modelscope' })
    },
    POST: async ({ request }) => {
      if (!isAuthenticated(request)) return json({ ok: false, error: 'Unauthorized' }, { status: 401 })
      const b: any = await request.json().catch(() => ({}))
      const name = String(b.name || 'Custom').trim(), base = String(b.base_url || '').trim(), key = String(b.api_key || '')
      if (!/^https?:\/\//.test(base)) return json({ ok: false, error: 'Base URL sahi likhein (https://...)' }, { status: 400 })
      try {
        const models = await fetchModels(base, key)
        return json({ ok: true, provider: { id: name.toLowerCase().replace(/\s+/g, '-'), label: name, authenticated: true }, models: models.map((id) => ({ id, description: '' })) })
      } catch (e: any) { return json({ ok: false, error: e.message }, { status: 502 }) }
    },
  } },
})
