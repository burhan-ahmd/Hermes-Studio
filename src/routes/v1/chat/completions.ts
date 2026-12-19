import { createFileRoute } from '@tanstack/react-router'
import { openaiChat } from '../../../server/openai-compat-api'
import { verifyApiKey, apiKeyConfigured } from '../../../server/nexora-brain'

// Apni OpenAI-compatible API: kahin bhi sirf base URL + API key se use karo.
// POST /v1/chat/completions  Authorization: Bearer <NEXORA_API_KEY>
function authed(request: Request) {
  if (!apiKeyConfigured()) return { ok: false, status: 503, error: 'No API key yet — Settings > API Keys se generate karein' }
  if (!verifyApiKey(request.headers.get('authorization'))) return { ok: false, status: 401, error: 'Invalid API key' }
  return { ok: true as const }
}
export const Route = createFileRoute('/v1/chat/completions')({
  server: { handlers: {
    POST: async ({ request }) => {
      const a = authed(request)
      if (!a.ok) return Response.json({ error: { message: a.error, type: 'auth_error' } }, { status: a.status })
      const body: any = await request.json().catch(() => ({}))
      const messages = Array.isArray(body.messages) ? body.messages : []
      if (!messages.length) return Response.json({ error: { message: 'messages required' } }, { status: 400 })
      const model = body.model && body.model !== 'nexora' ? body.model : undefined
      try {
        if (body.stream) {
          const gen = await openaiChat(messages, { model, stream: true })
          const enc = new TextEncoder(); const id = 'chatcmpl-' + Date.now().toString(36)
          const stream = new ReadableStream({ async start(c) {
            try { for await (const ch of gen) { if (ch.type !== 'content') continue
              c.enqueue(enc.encode(`data: ${JSON.stringify({id,object:'chat.completion.chunk',created:Math.floor(Date.now()/1000),model:body.model||'nexora',choices:[{index:0,delta:{content:ch.text},finish_reason:null}]})}\n\n`)) } }
            catch {}
            c.enqueue(enc.encode('data: [DONE]\n\n')); c.close()
          }})
          return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } })
        }
        const reply = await openaiChat(messages, { model })
        return Response.json({ id: 'chatcmpl-' + Date.now().toString(36), object: 'chat.completion',
          created: Math.floor(Date.now()/1000), model: body.model || 'nexora',
          choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } })
      } catch (e: any) { return Response.json({ error: { message: e.message } }, { status: 502 }) }
    },
  } },
})
