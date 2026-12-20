import { createFileRoute } from '@tanstack/react-router'
import { nexoraStatus, setPermission, addScheduleConfirmed, deleteScheduleConfirmed, forgetMemory, composioConnectLink, writeAllowSelfTest, runDueSchedules, composioSearchTools, skillUseCase } from '../../../server/nexora-brain'
import { isAuthenticated } from '../../../server/auth-middleware'
export const Route = createFileRoute('/api/nexora/status')({
  server: { handlers: {
    GET: async ({ request }) => isAuthenticated(request) ? Response.json(await nexoraStatus()) : Response.json({ ok:false, error:'Unauthorized' }, { status:401 }),
    POST: async ({ request }) => {
      if (!isAuthenticated(request)) return Response.json({ ok:false, error:'Unauthorized' }, { status:401 })
      const b: any = await request.json().catch(() => ({}))
      try {
        if (b.action === 'permission') { if(!b.toolkit||!['allow','ask','deny'].includes(b.value)) return Response.json({ok:false,error:'toolkit + value allow/ask/deny required'},{status:400}); return Response.json({ ok: true, permissions: setPermission(b.toolkit, b.permission||'write', b.value) }) }
        if (b.action === 'schedule-delete') { const r=await deleteScheduleConfirmed(String(b.id||b.match||'')); return Response.json({ ok: Boolean(r.deleted)&&r.persisted, deleted: r.deleted, persisted: r.persisted, mode: r.mode, error: r.error }) }
        if (b.action === 'memory-forget') return Response.json({ ok: true, removed: forgetMemory(String(b.match||'')) })
        if (b.action === 'write-allow-selftest') return Response.json(await writeAllowSelfTest())
        if (b.action === 'schedule') { const r=await addScheduleConfirmed(String(b.text || ''), { name: String(b.name||''), schedule_display: String(b.schedule||'') }); return Response.json({ ok: r.persisted, schedule: r.schedule, persisted: r.persisted, mode: r.mode, error: r.error }) }
        if (b.action === 'schedule-tick') return Response.json({ ok: true, ran: await runDueSchedules() })
        if (b.action === 'connect') return Response.json({ ok: true, ...(await composioConnectLink(String(b.toolkit || ''), b.callback_url)) })
        if (b.action === 'skill-test') { const plan = await composioSearchTools(skillUseCase(String(b.use_case || 'fetch latest emails from gmail inbox'), [])); return Response.json({ ok: true, skill_plan: plan, has_plan: plan.steps.length > 0, has_pitfalls: plan.pitfalls.length > 0 }) }
        if (b.action === 'alibaba-test') {
          // Hard rule (Ustad Ji): free quota + Stop-on-Exhaust confirm hue
          // baghair Alibaba call bilkul nahi — card bill ka risk hai.
          if (process.env.NEXORA_ALIBABA_QUOTA_CONFIRMED !== '1')
            return Response.json({ ok: false, blocked: true, error: 'Alibaba test band hai: free quota + Stop-on-Exhaust confirm nahi hua, call nahi ki gayi (card bill risk).' }, { status: 403 })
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
          const models = ['deepseek-ai/DeepSeek-V4.1-Flash-1017'] // sirf halka model, flagship bilkul nahi (Ustad Ji order)
          let r: any, j: any = {}, model = models[0]
          for (model of models) {
            r = await fetch('https://api-inference.modelscope.ai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Say hello in one word.' }], max_tokens: 256 }) })
            j = await r.json().catch(() => ({}))
            if (r.ok) break
          }
          if (r.ok) return Response.json({ ok: true, configured: true, provider: 'modelscope', http: r.status, model: j.model || model, reply: String(j.choices?.[0]?.message?.content || '').slice(0, 100), usage: j.usage || null })
          return Response.json({ ok: false, configured: true, provider: 'modelscope', http: r.status, error_code: j.error?.code || j.code || null, error: String(j.error?.message || j.message || JSON.stringify(j)).slice(0, 300) }, { status: 200 })
        }
        if (b.action === 'modelscope-models') {
          const key = process.env.MODELSCOPE_API_KEY
          if (!key) return Response.json({ ok: false, configured: false, error: 'MODELSCOPE_API_KEY env not set' }, { status: 503 })
          const r = await fetch('https://api-inference.modelscope.ai/v1/models', { headers: { Authorization: 'Bearer ' + key } })
          const j: any = await r.json().catch(() => ({}))
          const ids = (j.data || []).map((m: any) => m.id)
          return Response.json({ ok: r.ok, http: r.status, count: ids.length, models: ids, error: r.ok ? null : String(j.error?.message || j.message || '').slice(0, 300) })
        }
        if (b.action === 'modelscope-bench') {
          const key = process.env.MODELSCOPE_API_KEY
          if (!key) return Response.json({ ok: false, configured: false, error: 'MODELSCOPE_API_KEY env not set' }, { status: 503 })
          const model = 'deepseek-ai/DeepSeek-V4.1-Flash-1017' // flagship bench band
          const t0 = Date.now(); let ttft: number | null = null, chunks = 0, chars = 0, usage: any = null, text = ''
          const r = await fetch('https://api-inference.modelscope.ai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model, stream: true, stream_options: { include_usage: true }, messages: [{ role: 'user', content: 'Write a detailed paragraph of about 150 words explaining why the sky is blue, for a school student.' }], max_tokens: 220, temperature: 0.7 }) })
          if (!r.ok || !r.body) { const j: any = await r.json().catch(() => ({})); return Response.json({ ok: false, model, http: r.status, latency_ms: Date.now() - t0, error: String(j.error?.message || j.message || JSON.stringify(j)).slice(0, 250) }) }
          const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ''
          for (;;) { const { done, value } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true })
            const lines = buf.split('\n'); buf = lines.pop() || ''
            for (const line of lines) { const s = line.trim(); if (!s.startsWith('data:')) continue; const d = s.slice(5).trim(); if (d === '[DONE]') continue
              try { const j: any = JSON.parse(d); if (j.usage) usage = j.usage; const c = j.choices?.[0]?.delta?.content || j.choices?.[0]?.delta?.reasoning_content || ''; if (c) { if (ttft === null) ttft = Date.now() - t0; chunks++; chars += c.length; text += c } } catch {} } }
          const total = Date.now() - t0
          const outTok = usage?.completion_tokens ?? null
          const genMs = ttft !== null ? total - ttft : total
          return Response.json({ ok: true, model, http: 200, ttft_ms: ttft, total_ms: total, chunks, chars, usage, tokens_per_sec: outTok && genMs > 0 ? +(outTok / (genMs / 1000)).toFixed(1) : null, reply_start: text.slice(0, 80) })
        }
        return Response.json({ ok: false, error: 'unknown action' }, { status: 400 })
      } catch (e: any) { return Response.json({ ok: false, error: e.message }, { status: 503 }) }
    },
  } },
})
