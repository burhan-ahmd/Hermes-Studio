import { createFileRoute } from '@tanstack/react-router'
import { nexoraStatus, setPermission, addSchedule, composioConnectLink, writeAllowSelfTest } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/status')({
  server: { handlers: {
    GET: async () => Response.json(await nexoraStatus()),
    POST: async ({ request }) => {
      const b: any = await request.json().catch(() => ({}))
      try {
        if (b.action === 'permission') return Response.json({ ok: true, permissions: setPermission(b.toolkit, b.permission, b.value) })
        if (b.action === 'write-allow-selftest') return Response.json(await writeAllowSelfTest())
        if (b.action === 'schedule') return Response.json({ ok: true, schedule: addSchedule(String(b.text || '')) })
        if (b.action === 'connect') return Response.json({ ok: true, ...(await composioConnectLink(String(b.toolkit || ''), b.callback_url)) })
        if (b.action === 'alibaba-test') {
          const key = process.env.DASHSCOPE_API_KEY
          if (!key) return Response.json({ ok: false, configured: false, error: 'DASHSCOPE_API_KEY env not set' }, { status: 503 })
          const base = 'https://ws-d1hk65amzjco2oo2.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1'
          const r = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model: 'qwen-flash', messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 }) })
          const j: any = await r.json().catch(() => ({}))
          if (r.ok) return Response.json({ ok: true, configured: true, http: r.status, model: j.model || 'qwen-flash', reply: String(j.choices?.[0]?.message?.content || '').slice(0, 50), usage: j.usage || null })
          return Response.json({ ok: false, configured: true, http: r.status, error_code: j.error?.code || j.code || null, error: String(j.error?.message || j.message || JSON.stringify(j)).slice(0, 300) }, { status: 200 })
        }
        if (b.action === 'modelscope-test') {
          const key = process.env.MODELSCOPE_API_KEY
          if (!key) return Response.json({ ok: false, configured: false, error: 'MODELSCOPE_API_KEY env not set' }, { status: 503 })
          const models = [String(b.model || 'Qwen/Qwen2.5-Coder-32B-Instruct'), 'Qwen/Qwen3-235B-A22B', 'deepseek-ai/DeepSeek-V3.1', 'Qwen/Qwen3-Coder-480B-A35B-Instruct', 'Qwen/Qwen2.5-72B-Instruct']
          let r: any, j: any = {}, model = models[0]
          for (model of models) {
            r = await fetch('https://api-inference.modelscope.ai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Say hello in one word.' }], max_tokens: 16 }) })
            j = await r.json().catch(() => ({}))
            if (r.ok) break
          }
          if (r.ok) return Response.json({ ok: true, configured: true, provider: 'modelscope', http: r.status, model: j.model || model, reply: String(j.choices?.[0]?.message?.content || '').slice(0, 100), usage: j.usage || null })
          return Response.json({ ok: false, configured: true, provider: 'modelscope', http: r.status, error_code: j.error?.code || j.code || null, error: String(j.error?.message || j.message || JSON.stringify(j)).slice(0, 300) }, { status: 200 })
        }
        return Response.json({ ok: false, error: 'unknown action' }, { status: 400 })
      } catch (e: any) { return Response.json({ ok: false, error: e.message }, { status: 503 }) }
    },
  } },
})
