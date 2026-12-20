import { HERMES_API } from './gateway-capabilities'
import { enrichMessages, wantsSubAgents, spawnBlankSubAgents, logError } from './nexora-brain'

/** Optional bearer token for authenticated OpenAI-compatible endpoints (e.g. Codex OAuth). */
const BEARER_TOKEN = process.env.HERMES_API_TOKEN || ''

/** Cached first available model from /v1/models — used as fallback when no model is specified. */
let _cachedDefaultModel: string | null = null

async function getDefaultModel(): Promise<string> {
  if (_cachedDefaultModel) return _cachedDefaultModel
  if (process.env.HERMES_DEFAULT_MODEL) {
    _cachedDefaultModel = process.env.HERMES_DEFAULT_MODEL
    return _cachedDefaultModel
  }
  try {
    const headers: Record<string, string> = {}
    if (BEARER_TOKEN) headers['Authorization'] = `Bearer ${BEARER_TOKEN}`
    const res = await fetch(`${HERMES_API}/v1/models`, {
      headers,
      signal: AbortSignal.timeout(3_000),
    })
    if (res.ok) {
      const data = (await res.json()) as { data?: Array<{ id: string }> }
      if (data.data && data.data.length > 0) {
        // Prefer a known-good chat model over the first alphabetical one
        const preferred = data.data.find((m) =>
          /qwen|llama|mistral|gemma/i.test(m.id),
        )
        _cachedDefaultModel = preferred?.id ?? data.data[0].id
        return _cachedDefaultModel
      }
    }
  } catch {
    /* ignore */
  }
  return 'default'
}

export type OpenAICompatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export type OpenAICompatMessage = {
  role: string
  content: string | Array<OpenAICompatContentPart>
}

export type OpenAIChatOptions = {
  model?: string
  stream?: boolean
  temperature?: number
  signal?: AbortSignal
  sessionId?: string
}

type OpenAIChatRequest = {
  model: string
  messages: Array<{
    role: string
    content: string | Array<OpenAICompatContentPart>
  }>
  stream: boolean
  temperature?: number
  max_tokens?: number
}

type OpenAIChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null
    }
  }>
}

export async function buildRequestBody(
  messages: Array<OpenAICompatMessage>,
  options: OpenAIChatOptions,
): Promise<OpenAIChatRequest> {
  const hasImage = messages.some((m) => Array.isArray(m.content) && m.content.some((c: any) => c?.type === 'image_url'))
  const model = hasImage
    ? (process.env.NEXORA_VISION_MODEL || 'qwen/qwen3.8-27b')
    : options.model && options.model !== 'default'
      ? options.model
      : await getDefaultModel()
  return {
    model,
    messages,
    stream: options.stream === true,
    temperature: options.temperature,
    ...(hasImage ? { max_tokens: 800 } : {}),
  }
}

export function cleanModelText(t:string){ return t
  .replace(/<tool_call>[\s\S]*?<\/tool_call>/g,'')
  .replace(/<tool_call>[\s\S]*$/g,'')
  .replace(/<function=[^>]*>[\s\S]*?<\/function>/g,'')
  .replace(/<\/?tool_call>/g,'') }
export type StreamChunkType = { type: 'content' | 'reasoning'; text: string }

export async function* parseOpenAIStream(
  response: Response,
): AsyncGenerator<StreamChunkType, void, void> {
  const reader = response.body?.getReader()
  if (!reader) {
    throw new Error('No response body')
  }

  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })

    let boundary = buffer.indexOf('\n\n')
    while (boundary >= 0) {
      const rawEvent = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)

      for (const line of rawEvent.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue

        const payload = trimmed.slice(5).trim()
        if (!payload || payload === '[DONE]') continue

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: {
                content?: string | null
                reasoning?: string | null
                reasoning_content?: string | null
              }
            }>
          }
          const d = parsed.choices?.[0]?.delta
          const content = d?.content || ''
          const reasoning = d?.reasoning || d?.reasoning_content || ''
          // Yield content when available; fall back to reasoning only if no content yet
          if (content) yield { type: 'content' as const, text: content }
          else if (reasoning)
            yield { type: 'reasoning' as const, text: reasoning }
        } catch {
          // Ignore malformed chunks.
        }
      }

      boundary = buffer.indexOf('\n\n')
    }
  }
}

export function openaiChat(
  messages: Array<OpenAICompatMessage>,
  options: OpenAIChatOptions & { stream: true },
): Promise<AsyncGenerator<StreamChunkType, void, void>>
export function openaiChat(
  messages: Array<OpenAICompatMessage>,
  options?: OpenAIChatOptions & { stream?: false },
): Promise<string>
export async function openaiChat(
  messages: Array<OpenAICompatMessage>,
  options: OpenAIChatOptions = {},
): Promise<string | AsyncGenerator<StreamChunkType, void, void>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (BEARER_TOKEN) {
    headers['Authorization'] = `Bearer ${BEARER_TOKEN}`
  }
  if (options.sessionId) {
    headers['X-Hermes-Session-Id'] = options.sessionId
  }

  // Sub-agent calls par enrich skip: worker prompt mein task+search results
  // pehle se hain, dobara tools/search chalana slow + ghalat routing tha.
  let finalMessages: any = ((options as any).__sub || (typeof (messages as any)?.at?.(-1)?.content==='string' && wantsSubAgents((messages as any).at(-1).content))) ? messages : await enrichMessages(messages as any)
  const lastUserText = [...(messages as any)].reverse().find((m:any)=>m.role==='user')?.content
  if (typeof lastUserText==='string' && wantsSubAgents(lastUserText) && !(options as any).__sub) {
    try {
      const call = async (sys:string,user:string) => openaiChat(
        [{role:'system',content:sys},{role:'user',content:user}] as any,
        {...options, stream:false, __sub:true, maxTokens:700} as any) as Promise<string>
      const sub = await spawnBlankSubAgents(lastUserText, call)
      // Teesri supervisor call nahi — reviewer final seedha jawab hai (tez).
      const finalText = `🤖 Agent-1 (Research + main work) — done ✅ | 🤖 Agent-2 (Review) — done ✅\n\n${(sub.review || sub.work).trim()}`
      if (options.stream) {
        return (async function* () { yield { type: 'content', text: finalText } as any })()
      }
      return finalText
    } catch (e:any) { logError('subagent', e?.message || String(e)); finalMessages = [...finalMessages, {role:'system',content:'Sub-agent fail ho gaya hai. Honestly batao sub-agent fail hua, khud jawab de rahe ho. Jhoot kabhi nahi ke sub-agent ne kaam kiya.'}] }
  }
  const doFetch = async (msgs: any) => fetch(`${HERMES_API}/v1/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(await buildRequestBody(msgs, options)),
    signal: options.signal,
  })
  // Primary brain: ModelScope lighter model (0.5 Magicube/call, ~700 calls/day
  // on 350 Magicube) — deepseek-ai/DeepSeek-V4.1-Flash-1017, benchmark 130.7 tok/s.
  // Groq (HERMES_API) stays as fallback on any ModelScope failure/quota end.
  const hasImage = (finalMessages as any[]).some((m: any) => Array.isArray(m.content) && m.content.some((c: any) => c?.type === 'image_url'))
  const { getSelection } = await import('./model-selection')
  const selection = await getSelection().catch(() => null)
  if (process.env.MODELSCOPE_API_KEY && !hasImage && selection?.provider !== 'groq' && process.env.NEXORA_PRIMARY_PROVIDER !== 'groq') {
    try {
      const msModel = selection?.provider === 'modelscope' ? selection.model : 'deepseek-ai/DeepSeek-V4.1-Flash-1017'
      const msRes = await fetch('https://api-inference.modelscope.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.MODELSCOPE_API_KEY}` },
        body: JSON.stringify({ model: msModel, messages: finalMessages, stream: options.stream === true, temperature: options.temperature, max_tokens: (options as any).maxTokens || 1200 }),
        signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
      })
      if (msRes.ok) {
        if (options.stream) return parseOpenAIStream(msRes)
        const data = (await msRes.json()) as any
        const msg = data.choices?.[0]?.message
        const text = cleanModelText(msg?.content || '')
        if (text.trim()) return text.trim()
        logError('modelscope', 'empty content, Groq fallback')
      } else {
        const t = await msRes.text().catch(() => '')
        logError('modelscope', `${msRes.status} ${t.slice(0, 200)} — Groq fallback`)
      }
    } catch (e: any) {
      if (e?.name === 'AbortError') throw e
      logError('modelscope', `${e?.message || e} — Groq fallback`)
    }
  }
  let response = await doFetch(finalMessages)
  if (!response.ok) {
    const peek = await response.clone().text().catch(() => '')
    if (peek.includes('rate_limit_exceeded') || peek.includes('429')) {
      for (const fm of ['openai/gpt-oss-120b','qwen/qwen3.8-27b']) {
        response = await fetch(`${HERMES_API}/v1/chat/completions`, { method: 'POST', headers,
          body: JSON.stringify({ ...(await buildRequestBody(finalMessages, options)), model: fm, max_tokens: 1500 }), signal: options.signal })
        if (response.ok) break
      }
    }
    if (!response.ok && (peek.includes('model_not_found') || peek.includes('model_decommissioned'))) {
      for (const vm of (hasImage ? ['meta-llama/llama-4-scout-17b-16e-instruct','meta-llama/llama-4-maverick-17b-128e-instruct'] : ['qwen/qwen3.8-27b','openai/gpt-oss-120b'])) {
        response = await fetch(`${HERMES_API}/v1/chat/completions`, { method: 'POST', headers,
          body: JSON.stringify({ ...(await buildRequestBody(finalMessages, options)), model: vm }), signal: options.signal })
        if (response.ok) break
      }
    }
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    // Groq gpt-oss kabhi web.run tool call karne ki koshish karta hai jabke
    // tools diye hi nahi gaye -> 400 tool_use_failed. Ek dafa sakht hidayat
    // ke saath retry: sirf text jawab, diye gaye results se, invent nahi.
    if (text.includes('tool_use_failed') || text.includes('Tool choice is none')) {
      response = await doFetch([...finalMessages, { role: 'system', content:
        'IMPORTANT: Do NOT call any tool or function. No tools exist in this chat. Answer in plain text only, using only the COMPOSIO/WEB results already provided above. If no web results were provided, honestly say search results nahi mile — never invent news, facts or links.' }])
      if (!response.ok) {
        const t2 = await response.text().catch(() => '')
        logError('chat', `${response.status} ${t2}`); throw new Error(`OpenAI-compatible chat: ${response.status} ${t2}`)
      }
    } else {
      logError('chat', `${response.status} ${text}`); throw new Error(`OpenAI-compatible chat: ${response.status} ${text}`)
    }
  }

  if (options.stream) {
    return parseOpenAIStream(response)
  }

  const data = (await response.json()) as OpenAIChatCompletionResponse
  return cleanModelText(data.choices?.[0]?.message?.content ?? '').trim() || 'Maazrat Ustad Ji, jawab saaf nahi aaya — dobara poochh lein.'
}
