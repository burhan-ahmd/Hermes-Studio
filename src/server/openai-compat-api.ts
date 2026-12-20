import { HERMES_API } from './gateway-capabilities'
import { enrichWithGrounding, groundAnswer, wantsSubAgents, spawnBlankSubAgents, logError, stripAgentLeak, validateWorkerResult } from './nexora-brain'
import { GROQ_FALLBACK_MODEL, PRIMARY_SELECTION, getManualKey, getSelection, groqFallbackModels, isConfiguredChatModel, recordActual } from './model-selection'

/** Optional bearer token for authenticated OpenAI-compatible endpoints (e.g. Codex OAuth). */
const BEARER_TOKEN = process.env.HERMES_API_TOKEN || ''
// ModelScope 429/insufficient-balance par har call dobara try = quota/error
// spam + fallback contradiction. 30 min cooldown, phir DeepSeek asal try.
let _msCooldownUntil = 0
export const modelscopeCooldownActive = () => Date.now() < _msCooldownUntil

/** Cached first available model from /v1/models — used as fallback when no model is specified. */
let _cachedDefaultModel: string | null = null

async function getDefaultModel(): Promise<string> {
  if (_cachedDefaultModel) return _cachedDefaultModel
  // Sirf configured Groq chat model. Pehle /v1/models catalog se pehla
  // qwen/llama uth jata tha — llama-3.1-8b-instant is account par
  // 404 model_not_found hai, wahi account-work error ban raha tha.
  const envModel = process.env.HERMES_DEFAULT_MODEL
  _cachedDefaultModel = envModel && isConfiguredChatModel('groq', envModel)
    ? envModel
    : GROQ_FALLBACK_MODEL
  return _cachedDefaultModel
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
  // Client ka purana/stale model (body.model) asal routing nahi badlega:
  // sirf configured Groq chat model maana jayega, warna asal fallback.
  const model = hasImage
    ? (process.env.NEXORA_VISION_MODEL || 'qwen/qwen3.8-27b')
    : options.model && isConfiguredChatModel('groq', options.model)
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

// Har path (direct stream, worker, ack, fallback) yahin se guzarta hai —
// agent naam leak yahin rukta hai, sirf worker path par nahi.
// Stray '$$$$' band: model khaali math delimiters bhejta tha, KaTeX
// render na karke literal DOM mein reh jata tha. Asal math ($$x^2$$) bachta hai.
export function stripEmptyMathDelimiters(t:string){ return String(t||'')
  .replace(/\$\$\s*\$\$/g,'')
  .replace(/^\s*\$\$\s*$/gm,'')
  .replace(/\$\$\$\$+/g,'') }
// Ek prompt = ek jawab: wahi paragraph lagataar do dafa aaye to ek rakho.
export function collapseRepeatedParagraphs(t:string){
  const parts=String(t||'').split(/\n{2,}/); const out:Array<string>=[]
  for(const part of parts){ const norm=part.trim().toLowerCase().replace(/\s+/g,' ')
    if(norm && out.length && out[out.length-1].trim().toLowerCase().replace(/\s+/g,' ')===norm) continue
    out.push(part) }
  return out.join('\n\n') }
export function cleanModelText(t:string){ return collapseRepeatedParagraphs(stripEmptyMathDelimiters(stripAgentLeak(t
  .replace(/<tool_call>[\s\S]*?<\/tool_call>/g,'')
  .replace(/<tool_call>[\s\S]*$/g,'')
  .replace(/<function=[^>]*>[\s\S]*?<\/function>/g,'')
  .replace(/<\/?tool_call>/g,'')))) }
// Caller signal + sakht cap: timeout par asal fetch abort hota hai,
// peeche quota nahi kharch hota aur write baad mein execute nahi hota.
export function deadlineSignal(caller: AbortSignal | undefined, capMs: number): AbortSignal {
  const cap = AbortSignal.timeout(capMs)
  return caller ? AbortSignal.any([caller, cap]) : cap
}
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

// Connector/data (scoped) stream: chunks seedha client ko nahi — pehle
// poora jawab, grounding check, phir ek saaf chunk. Invent line client
// tak pohanchti hi nahi. Aam guftagu stream pehle jaisi tez rehti hai.
async function bufferGrounded(
  gen: AsyncGenerator<StreamChunkType, void, void>,
  grounding: { evidence: string; scoped: boolean },
): Promise<AsyncGenerator<StreamChunkType, void, void>> {
  let out = ''
  for await (const chunk of gen) if (chunk.type === 'content') out += chunk.text
  const finalText = groundAnswer(cleanModelText(out).trim(), grounding.evidence, grounding.scoped)
    || 'Maazrat Ustad Ji, jawab saaf nahi aaya — dobara poochh lein.'
  return (async function* () { yield { type: 'content', text: finalText } as StreamChunkType })()
}

// Duplicate pipeline band: bg worker (__worker) khud hi ek pipeline hai
// (enrich/tools + model). Us ke andar wantsSubAgents par dobara
// spawnBlankSubAgents (worker+reviewer+doosra enrich) chalana duplicate
// tha — ek query, do pipelines, takrate jawab. __sub (spawn ke andar ki
// calls) par bhi nested spawn kabhi nahi.
export function shouldSpawnNestedSubAgents(lastUserText: unknown, options: Record<string, unknown> = {}): boolean {
  return typeof lastUserText === 'string' && wantsSubAgents(lastUserText) && !options.__sub && !options.__worker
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
  const lastUserText = [...(messages as any)].reverse().find((m:any)=>m.role==='user')?.content
  let grounding = { evidence: '', scoped: false }
  let finalMessages: any = messages
  const nestedSub = shouldSpawnNestedSubAgents(lastUserText, options as any)
  // __worker par enrich LAZMI hai (tools wahi se aate hain), chahe text
  // mein sub-agent ka zikr ho — sirf nested spawn band hai, tools nahi.
  if (!(options as any).__sub && !nestedSub) {
    const en = await enrichWithGrounding(messages as any, options.signal)
    finalMessages = en.messages
    grounding = { evidence: en.evidence, scoped: en.scoped }
  }
  if (nestedSub) {
    try {
      const call = async (sys:string,user:string) => openaiChat(
        [{role:'system',content:sys},{role:'user',content:user}] as any,
        {...options, stream:false, __sub:true, maxTokens:700} as any) as Promise<string>
      const sub = await spawnBlankSubAgents(lastUserText, call)
      // Teesri supervisor call nahi — reviewer final seedha jawab hai (tez).
      let finalText = groundAnswer(cleanModelText(sub.review || sub.work), (sub as any).evidence || '', Boolean((sub as any).scoped)) // supervisor khud jawab deta hai, agent naam nahi; evidence se bahar invent gira diya
      // Promise/ack final reject: wada result ban kar bahar nahi jayega.
      if (!validateWorkerResult(finalText).ok)
        finalText = 'Ustad Ji, ye kaam mukammal result ke saath khatam nahi ho saka — wada karke taal nahi raha, saaf bata raha hoon. Dobara bol dein, fresh koshish kar dunga.'
      if (options.stream) {
        return (async function* () { yield { type: 'content', text: finalText } as any })()
      }
      return finalText
    } catch (e:any) { logError('subagent', e?.message || String(e))
      // Fallback par bhi asal tools + grounding, khaali prompt par invent nahi.
      try { const en = await enrichWithGrounding(messages as any, options.signal); finalMessages = en.messages; grounding = { evidence: en.evidence, scoped: en.scoped } } catch {}
      finalMessages = [...finalMessages, {role:'system',content:'Sub-agent fail ho gaya hai. Honestly batao sub-agent fail hua, khud jawab de rahe ho. Jhoot kabhi nahi ke sub-agent ne kaam kiya.'}] }
  }
  // Primary brain: ModelScope lighter model (0.5 Magicube/call, ~700 calls/day
  // on 350 Magicube) — deepseek-ai/DeepSeek-V4.1-Flash-1017, benchmark 130.7 tok/s.
  // Groq (HERMES_API) stays as fallback on any ModelScope failure/quota end.
  const hasImage = (finalMessages as any[]).some((m: any) => Array.isArray(m.content) && m.content.some((c: any) => c?.type === 'image_url'))
  const selection = await getSelection().catch(() => null)
  // Manual provider select = asal asar: wahi base_url + model chalega,
  // fail ho to Groq fallback (badge par actual sach dikhega).
  if (selection?.provider === 'manual' && selection.base_url && !hasImage) {
    try {
      const b = selection.base_url.replace(/\/$/, '')
      const mRes = await fetch(b + (b.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(getManualKey() ? { Authorization: `Bearer ${getManualKey()}` } : {}) },
        body: JSON.stringify({ model: selection.model, messages: finalMessages, stream: options.stream === true, temperature: options.temperature, max_tokens: (options as any).maxTokens || 1200 }),
        signal: deadlineSignal(options.signal, options.stream ? 90000 : 45000),
      })
      if (mRes.ok) {
        if (options.stream) { recordActual('manual', selection.model, selection.label); return grounding.scoped ? bufferGrounded(parseOpenAIStream(mRes), grounding) : parseOpenAIStream(mRes) }
        const data = (await mRes.json()) as any
        const text = cleanModelText(data.choices?.[0]?.message?.content || '')
        if (text.trim()) { recordActual('manual', data.model || selection.model, selection.label); return groundAnswer(text.trim(), grounding.evidence, grounding.scoped) }
        logError('manual-provider', 'empty content, Groq fallback')
      } else logError('manual-provider', `${mRes.status} — Groq fallback`)
    } catch (e: any) {
      if (options.signal?.aborted) throw e // caller abort = ruk jao; cap timeout = Groq fallback
      logError('manual-provider', `${e?.message || e} — Groq fallback`)
    }
  }
  if (process.env.MODELSCOPE_API_KEY && !hasImage && (selection?.provider === 'modelscope' || !selection) && process.env.NEXORA_PRIMARY_PROVIDER !== 'groq' && !modelscopeCooldownActive()) {
    try {
      const msModel = selection?.provider === 'modelscope' ? selection.model : PRIMARY_SELECTION.model // sirf halka Flash, flagship band (Ustad Ji order)
      const msRes = await fetch('https://api-inference.modelscope.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.MODELSCOPE_API_KEY}` },
        body: JSON.stringify({ model: msModel, messages: finalMessages, stream: options.stream === true, temperature: options.temperature, max_tokens: (options as any).maxTokens || 1200 }),
        signal: deadlineSignal(options.signal, options.stream ? 90000 : 45000),
      })
      if (msRes.ok) {
        if (options.stream) { recordActual('modelscope', msModel); return grounding.scoped ? bufferGrounded(parseOpenAIStream(msRes), grounding) : parseOpenAIStream(msRes) }
        const data = (await msRes.json()) as any
        const msg = data.choices?.[0]?.message
        const text = cleanModelText(msg?.content || '')
        if (text.trim()) { recordActual('modelscope', data.model || msModel); return groundAnswer(text.trim(), grounding.evidence, grounding.scoped) }
        logError('modelscope', 'empty content, Groq fallback')
      } else {
        const t = await msRes.text().catch(() => '')
        if (msRes.status === 429 || msRes.status === 402 || /insufficient|balance|quota/i.test(t)) _msCooldownUntil = Date.now() + 30 * 60_000
        logError('modelscope', `${msRes.status} ${t.slice(0, 200)} — Groq fallback${_msCooldownUntil > Date.now() ? ' (30m cooldown)' : ''}`)
      }
    } catch (e: any) {
      if (options.signal?.aborted) throw e // caller abort = ruk jao; cap timeout = Groq fallback
      logError('modelscope', `${e?.message || e} — Groq fallback`)
    }
  }
  // Groq select hai to asal call bhi usi model par (pehle default qwen/llama
  // chalta tha, badge Groq ka jhoot bolta tha).
  const visionModel = process.env.NEXORA_VISION_MODEL || 'qwen/qwen3.8-27b'
  const groqModel = hasImage ? visionModel
    : selection?.provider === 'groq' ? selection.model : GROQ_FALLBACK_MODEL
  let usedModel = groqModel
  // Fallback asal configured model hi hoga (model-selection single source).
  // Pehle chain mein llama-3.1-8b-instant tha jo is account par
  // 404 model_not_found deta tha aur asal error wahi ban jata tha.
  // Caller abort par koi fallback nahi (quota bachao), 400 par andha
  // retry nahi — sirf retryable error par agla configured model.
  const lightFallbacks = hasImage
    ? ['meta-llama/llama-4-scout-17b-16e-instruct'].filter((m) => m !== groqModel)
    : groqFallbackModels(groqModel).filter((m) => m !== groqModel)
  const doGroq = async (msgs: any, model?: string) => fetch(`${HERMES_API}/v1/chat/completions`, {
    method: 'POST', headers,
    body: JSON.stringify({ ...(await buildRequestBody(msgs, options)), ...(model ? { model } : {}), max_tokens: (options as any).maxTokens || 1500 }),
    signal: deadlineSignal(options.signal, options.stream ? 90000 : 45000),
  })
  const retryable = (status: number, body: string) =>
    status === 429 || status >= 500 ||
    /rate_limit|model_not_found|model_decommissioned|overloaded|temporarily/i.test(body)
  let response: Response | null = null
  let lastErr = ''
  const tried = [groqModel, ...lightFallbacks]
  for (let i = 0; i < tried.length; i++) {
    if (options.signal?.aborted) throw new Error('aborted')
    try {
      response = await doGroq(finalMessages, tried[i])
    } catch (e: any) {
      if (options.signal?.aborted) throw e
      lastErr = `${e?.name || 'fetch'}: ${e?.message || e}`
      logError('chat-fallback', `${tried[i] || 'default'} ${lastErr} — agla halka model`)
      response = null
      continue
    }
    if (response.ok) { usedModel = tried[i] || usedModel; break }
    const peek = await response.clone().text().catch(() => '')
    lastErr = `${response.status} ${peek.slice(0, 200)}`
    if (/tool_use_failed|Tool choice is none/.test(peek)) {
      // Groq gpt-oss kabhi tool call karne ki koshish karta hai jabke
      // tools diye hi nahi — sakht hidayat ke saath ek retry, phir fallback.
      try {
        response = await doGroq([...finalMessages, { role: 'system', content:
          'IMPORTANT: Do NOT call any tool or function. No tools exist in this chat. Answer in plain text only, using only the COMPOSIO/WEB results already provided above. If no web results were provided, honestly say search results nahi mile — never invent news, facts or links.' }], tried[i])
        if (response.ok) { usedModel = tried[i] || usedModel; break }
        lastErr = `${response.status} ${(await response.clone().text().catch(() => '')).slice(0, 200)}`
      } catch (e: any) { if (options.signal?.aborted) throw e; lastErr = String(e?.message || e); response = null; continue }
    }
    if (!retryable(response.status, peek)) break
    logError('chat-fallback', `${tried[i] || 'default'} ${lastErr} — agla halka model`)
  }
  if (!response?.ok) {
    logError('chat', lastErr)
    throw new Error(`OpenAI-compatible chat: ${lastErr || 'no response'}`)
  }

  if (options.stream) {
    recordActual('groq', usedModel)
    return grounding.scoped ? bufferGrounded(parseOpenAIStream(response), grounding) : parseOpenAIStream(response)
  }

  const data = (await response.json()) as OpenAIChatCompletionResponse
  recordActual('groq', (data as any).model || usedModel)
  let out = cleanModelText(data.choices?.[0]?.message?.content ?? '').trim()
  if (!out && !options.signal?.aborted) {
    // Empty jawab par ek retry asal model par hi (koi ghair-configured
    // model kabhi nahi), phir configured fallback agar koi aur ho.
    for (const fm of [...lightFallbacks, groqModel]) {
      try {
        const r2 = await doGroq(finalMessages, fm)
        if (!r2.ok) continue
        const d2 = (await r2.json()) as OpenAIChatCompletionResponse
        out = cleanModelText(d2.choices?.[0]?.message?.content ?? '').trim()
        if (out) { recordActual('groq', (d2 as any).model || fm); break }
      } catch { if (options.signal?.aborted) break }
    }
  }
  return (out && groundAnswer(out, grounding.evidence, grounding.scoped)) || 'Maazrat Ustad Ji, jawab saaf nahi aaya — dobara poochh lein.'
}
