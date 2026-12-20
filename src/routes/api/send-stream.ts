import { randomUUID } from 'node:crypto'
import { inflateSync, inflateRawSync } from 'node:zlib'
import { logError, needsBackgroundAgent, registerBgTask, finishBgTask, stripAgentLeak, validateWorkerResult, raceWithAckGrace, deterministicAck } from '../../server/nexora-brain'
import { cleanModelText } from '../../server/openai-compat-api'
import { HERMES_API } from '../../server/gateway-capabilities'
import { createFileRoute } from '@tanstack/react-router'
import { resolveSessionKey } from '../../server/session-utils'
import { isAuthenticated } from '../../server/auth-middleware'
import { requireJsonContentType } from '../../server/rate-limit'
import { publishChatEvent } from '../../server/chat-event-bus'
import {
  registerActiveSendRun,
  unregisterActiveSendRun,
} from '../../server/send-run-tracker'
import { getChatMode } from '../../server/gateway-capabilities'
import {
  openaiChat
} from '../../server/openai-compat-api'
import {
  SESSIONS_API_UNAVAILABLE_MESSAGE,
  createSession,
  ensureGatewayProbed,
  getGatewayCapabilities,
  streamChat,
} from '../../server/hermes-api'
import {
  appendLocalMessage,
  ensureLocalSession,
} from '../../server/local-session-store'
import type {OpenAICompatContentPart, OpenAICompatMessage} from '../../server/openai-compat-api';
// Hermes agent runs can take 5+ minutes with complex tool chains
const SEND_STREAM_RUN_TIMEOUT_MS = 600_000
const SESSION_BOOTSTRAP_KEYS = new Set(['main', 'new'])
// Ek query = ek pipeline: session+idempotencyKey par final jawab ka
// promise; duplicate POST wahi await karta hai, doosra worker nahi.
const inflightFinals = new Map<string, Promise<{ id: string; text: string; ts: number }>>()
// Double-tap (nayi idempotency key, wahi text, 3s ke andar) = wahi ek
// pipeline. Asal repeat (der baad wahi text) naya jawab payega.
const recentContentFinals = new Map<string, { key: string; at: number }>()
// Retry par history mein wahi prompt pehle se hota hai aur message dobara
// judta tha — model ko prompt do dafa, jawab bhi do/contradictory.
// Aakhri history entry wahi user text ho to hatao (ek prompt, ek dafa).
export function stripTrailingDuplicatePrompt<T extends { role: string; content: unknown }>(history: Array<T>, message: string): Array<T> {
  const out = [...history]
  const norm = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ')
  while (out.length && out[out.length - 1].role === 'user' && norm(out[out.length - 1].content) === norm(message) && norm(message)) out.pop()
  return out
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function readNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return undefined
}

function stripDataUrlPrefix(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  const commaIndex = trimmed.indexOf(',')
  if (trimmed.toLowerCase().startsWith('data:') && commaIndex >= 0) {
    return trimmed.slice(commaIndex + 1).trim()
  }
  return trimmed
}

function normalizeAttachments(
  attachments: unknown,
): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(attachments) || attachments.length === 0) {
    return undefined
  }

  const normalized: Array<Record<string, unknown>> = []
  for (const attachment of attachments) {
    if (!attachment || typeof attachment !== 'object') continue
    const source = attachment as Record<string, unknown>

    const id = readString(source.id)
    const name = readString(source.name) || readString(source.fileName)
    const mimeType =
      readString(source.contentType) ||
      readString(source.mimeType) ||
      readString(source.mediaType)
    const size = readNumber(source.size)

    const base64Raw =
      readString(source.content) ||
      readString(source.data) ||
      readString(source.base64) ||
      readString(source.dataUrl)
    const content = stripDataUrlPrefix(base64Raw)
    if (!content) continue

    const type =
      readString(source.type) ||
      (mimeType.toLowerCase().startsWith('image/') ? 'image' : 'file')

    const dataUrl =
      readString(source.dataUrl) ||
      (mimeType ? `data:${mimeType};base64,${content}` : '')

    normalized.push({
      id: id || undefined,
      name: name || undefined,
      fileName: name || undefined,
      type,
      contentType: mimeType || undefined,
      mimeType: mimeType || undefined,
      mediaType: mimeType || undefined,
      content,
      data: content,
      base64: content,
      dataUrl: dataUrl || undefined,
      size,
    })
  }

  return normalized.length > 0 ? normalized : undefined
}

function getChatMessage(
  message: string,
  attachments?: Array<Record<string, unknown>>,
): string {
  if (message.trim().length > 0) return message
  if (attachments && attachments.length > 0) {
    return 'Please review the attached content.'
  }
  return message
}

/**
 * Build OpenAI-compatible multimodal content for portable mode.
 * If there are image attachments, returns an array of content parts;
 * otherwise returns a plain string.
 */

// ---- Attachment extraction: audio whisper, PDF, DOCX/XLSX (server-side) ----
async function transcribeAudio(b64: string, mime: string, name: string): Promise<string> {
  const token = process.env.HERMES_API_TOKEN || ''
  if (!token) return ''
  const ext = mime.includes('mp4')||mime.includes('m4a') ? 'm4a' : mime.includes('ogg') ? 'ogg' : mime.includes('mpeg')||mime.includes('mp3') ? 'mp3' : mime.includes('wav') ? 'wav' : 'webm'
  const form = new FormData()
  form.append('file', new Blob([Buffer.from(b64,'base64')], { type: mime || 'audio/webm' }), name || `voice.${ext}`)
  form.append('model', process.env.NEXORA_WHISPER_MODEL || 'whisper-large-v3-turbo')
  const r = await fetch(`${HERMES_API}/v1/audio/transcriptions`, { method:'POST', headers:{ Authorization:`Bearer ${token}` }, body: form, signal: AbortSignal.timeout(60_000) })
  if (!r.ok) { const t = await r.text().catch(()=> ''); logError('audio', `whisper ${r.status} ${t.slice(0,200)}`); return '' }
  const d:any = await r.json().catch(()=>({}))
  return String(d.text || '').trim()
}
function extractPdfText(buf: Buffer): string {
  const out: string[] = []
  const raw = buf.toString('latin1')
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw)) && out.join(' ').length < 12000) {
    let content = m[1]
    try { content = inflateSync(Buffer.from(m[1],'latin1')).toString('latin1') } catch { try { content = inflateRawSync(Buffer.from(m[1],'latin1')).toString('latin1') } catch {} }
    const tj = /\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")/g; let t: RegExpExecArray | null
    while ((t = tj.exec(content))) out.push(t[0].slice(1, t[0].lastIndexOf(')')).replace(/\\([()\\])/g,'$1'))
    const tjArr = /\[((?:\((?:\\.|[^\\()])*\)|[^\]])*)\]\s*TJ/g
    while ((t = tjArr.exec(content))) { const parts = [...t[1].matchAll(/\((?:\\.|[^\\()])*\)/g)].map(x=>x[0].slice(1,-1).replace(/\\([()\\])/g,'$1')); if(parts.length) out.push(parts.join('')) }
  }
  return out.join(' ').replace(/\s+/g,' ').trim().slice(0,12000)
}
function unzipEntry(buf: Buffer, wanted: string): string {
  let off = 0
  while (off + 30 < buf.length) {
    if (buf.readUInt32LE(off) !== 0x04034b50) break
    const method = buf.readUInt16LE(off+8)
    const compSize = buf.readUInt32LE(off+18)
    const nameLen = buf.readUInt16LE(off+26)
    const extraLen = buf.readUInt16LE(off+28)
    const name = buf.toString('utf8', off+30, off+30+nameLen)
    const dataStart = off+30+nameLen+extraLen
    const data = buf.subarray(dataStart, dataStart+compSize)
    if (name === wanted) {
      try { return (method === 8 ? inflateRawSync(data) : data).toString('utf8') } catch { return '' }
    }
    off = dataStart + compSize
  }
  return ''
}
function extractDocxText(buf: Buffer): string {
  const xml = unzipEntry(buf, 'word/document.xml') || unzipEntry(buf, 'xl/sharedStrings.xml')
  if (!xml) return ''
  return xml.replace(/<\/w:p>/g,'\n').replace(/<\/si>/g,'\n').replace(/<[^>]+>/g,'')
    .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
    .replace(/[ \t]+/g,' ').trim().slice(0,12000)
}

async function buildMultimodalContent(
  message: string,
  attachments?: Array<Record<string, unknown>>,
): Promise<string | Array<OpenAICompatContentPart>> {
  const imageParts: Array<OpenAICompatContentPart> = []

  if (attachments && attachments.length > 0) {
    for (const att of attachments) {
      const mime = (att.contentType ||
        att.mimeType ||
        att.mediaType ||
        '') as string
      if (!mime.toLowerCase().startsWith('image/')) continue

      let b64 = (att.base64 || att.content || att.data || '') as string
      if (!b64) {
        const dataUrl = (att.dataUrl || '') as string
        if (dataUrl.startsWith('data:') && dataUrl.includes(',')) {
          b64 = dataUrl.split(',')[1]
        }
      }
      if (!b64) continue

      imageParts.push({
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${b64}` },
      })
    }
  }

  const textFiles: Array<string> = []
  if (attachments) for (const att of attachments) {
    const mime = String(att.contentType || att.mimeType || '').toLowerCase()
    const name = String(att.name || 'file')
    if (mime.startsWith('image/')) continue
    const b64 = String(att.base64 || att.content || '')
    if (!b64) continue
    try {
      const buf = Buffer.from(b64, 'base64')
      if (mime.startsWith('audio/') || /\.(webm|mp3|m4a|ogg|wav)$/i.test(name)) {
        const transcript = await transcribeAudio(b64, mime, name)
        textFiles.push(transcript ? `\n\n[Voice note transcript: ${name}]\n${transcript}` : `\n\n[Voice note ${name}: transcription nahi ho saki, honestly batao ke dobara bhejein]`)
      } else if (mime === 'application/pdf' || /\.pdf$/i.test(name)) {
        const txt = extractPdfText(buf)
        textFiles.push(txt ? `\n\n[Attached PDF: ${name}]\n${txt}` : `\n\n[PDF ${name}: text extract nahi hua (scan/image PDF ho sakta hai), honestly batao]`)
      } else if (/wordprocessingml|spreadsheetml/.test(mime) || /\.(docx|xlsx)$/i.test(name)) {
        const txt = extractDocxText(buf)
        textFiles.push(txt ? `\n\n[Attached file: ${name}]\n${txt}` : `\n\n[File ${name}: text extract nahi hua, honestly batao]`)
      } else if (mime.startsWith('text/') || /json|csv|markdown|javascript|typescript|python/.test(mime) || /\.(txt|md|json|csv|ts|tsx|js|py|log|xml|html|css)$/i.test(name)) {
        const txt = buf.toString('utf8')
        if (txt && !txt.includes('\u0000')) textFiles.push(`\n\n[Attached file: ${name}]\n${txt.slice(0, 12000)}`)
      } else {
        textFiles.push(`\n\n[File ${name} (${mime || 'unknown'}): ye format parha nahi ja sakta, honestly batao konsay formats chalte hain: image, PDF, DOCX, XLSX, text, audio]`)
      }
    } catch (e:any) { logError('file', `${name}: ${e?.message || e}`) }
  }
  if (imageParts.length === 0) {
    return getChatMessage(message, attachments) + textFiles.join('')
  }

  const parts: Array<OpenAICompatContentPart> = []
  const text = message.trim() || 'Please review the attached content.'
  parts.push({ type: 'text', text: text + textFiles.join('') })
  parts.push(...imageParts)
  return parts
}

type PortableHistoryMessage = {
  role: string
  content: string
}

function normalizePortableHistory(
  value: unknown,
): Array<PortableHistoryMessage> {
  if (!Array.isArray(value) || value.length === 0) return []

  const normalized: Array<PortableHistoryMessage> = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const role = readString(record.role)
    const content = readString(record.content)
    if (!role || !content) continue
    if (role !== 'user' && role !== 'assistant' && role !== 'system') continue
    normalized.push({ role, content })
  }

  return normalized
}

function normalizeHermesErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const message = raw.trim()
  if (!message) return 'Hermes request failed'
  return message.replace(/\bserver\b/gi, 'Hermes')
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined
}

function getToolName(data: Record<string, unknown>): string {
  const toolCall = readRecord(data.tool_call)
  const tool = readRecord(data.tool)
  const toolFunction = readRecord(toolCall?.function)
  return (
    readString(toolCall?.tool_name) ||
    readString(toolCall?.name) ||
    readString(toolFunction?.name) ||
    readString(tool?.name) ||
    readString(data.tool_name) ||
    readString(data.name) ||
    'tool'
  )
}

function getToolCallId(
  data: Record<string, unknown>,
  runId: string | undefined,
  toolName: string,
): string {
  const toolCall = readRecord(data.tool_call)
  const tool = readRecord(data.tool)
  return (
    readString(toolCall?.id) ||
    readString(tool?.id) ||
    readString(data.tool_call_id) ||
    readString(data.call_id) ||
    readString(data.id) ||
    `${runId || 'run'}:${toolName}`
  )
}

function parseJsonIfPossible(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if (!trimmed) return value
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed)
    } catch {
      return value
    }
  }
  return value
}

function getToolArgs(data: Record<string, unknown>): unknown {
  const toolCall = readRecord(data.tool_call)
  const toolFunction = readRecord(toolCall?.function)
  return parseJsonIfPossible(
    toolCall?.arguments ?? toolFunction?.arguments ?? data.args,
  )
}

function getToolResultPreview(data: Record<string, unknown>): string {
  const raw = data.result_preview ?? data.result ?? data.output ?? data.message
  if (typeof raw === 'string') return raw
  if (raw === undefined || raw === null) return ''
  try {
    return JSON.stringify(raw, null, 2)
  } catch {
    return String(raw)
  }
}

export const Route = createFileRoute('/api/send-stream')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Auth check
        if (!isAuthenticated(request)) {
          return new Response(
            JSON.stringify({ ok: false, error: 'Unauthorized' }),
            { status: 401, headers: { 'Content-Type': 'application/json' } },
          )
        }
        const csrfCheck = requireJsonContentType(request)
        if (csrfCheck) return csrfCheck
        await ensureGatewayProbed()

        // Read body manually to handle large payloads (image attachments
        // can push the JSON body above the default ~1MB parse limit).
        let body: Record<string, unknown> = {}
        try {
          const rawBody = await request.text()
          body = JSON.parse(rawBody) as Record<string, unknown>
        } catch {
          // Fall through — body stays empty, will hit 'message required' below
        }

        const rawSessionKey =
          typeof body.sessionKey === 'string' ? body.sessionKey.trim() : ''
        const requestedFriendlyId =
          typeof body.friendlyId === 'string' ? body.friendlyId.trim() : ''
        const message = String(body.message ?? '')
        const thinking =
          typeof body.thinking === 'string' ? body.thinking : undefined
        const attachments = normalizeAttachments(body.attachments)
        const history = stripTrailingDuplicatePrompt(normalizePortableHistory(body.history), message)
        if (!message.trim() && (!attachments || attachments.length === 0)) {
          return new Response(
            JSON.stringify({ ok: false, error: 'message required' }),
            {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            },
          )
        }

        // Resolve session key
        let sessionKey: string
        let resolvedFriendlyId: string
        try {
          const resolved = await resolveSessionKey({
            rawSessionKey,
            friendlyId: requestedFriendlyId,
            defaultKey: 'main',
          })
          sessionKey = resolved.sessionKey
          resolvedFriendlyId = resolved.sessionKey
        } catch (err) {
          const errorMsg = normalizeHermesErrorMessage(err)
          if (errorMsg === 'session not found') {
            return new Response(
              JSON.stringify({ ok: false, error: 'session not found' }),
              {
                status: 404,
                headers: { 'Content-Type': 'application/json' },
              },
            )
          }
          return new Response(JSON.stringify({ ok: false, error: errorMsg }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          })
        }

        const chatMode = getChatMode()
        if (chatMode === 'portable' && sessionKey === 'new') {
          sessionKey = crypto.randomUUID()
          resolvedFriendlyId = sessionKey
        }

        // Create streaming response using the SHARED server connection
        const encoder = new TextEncoder()
        let streamClosed = false
        let activeRunId: string | null = null
        let unregisterTimer: ReturnType<typeof setTimeout> | null = null
        const abortController = new AbortController()
        let closeStream = () => {
          streamClosed = true
        }

        const stream = new ReadableStream({
          // Client disconnect / parallel dusra send: sirf stream band,
          // generation abort nahi — final jawab SSE/history se aayega.
          cancel() { streamClosed = true },
          async start(controller) {
            const sendEvent = (event: string, data: unknown) => {
              if (streamClosed) return
              const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
              try { controller.enqueue(encoder.encode(payload)) }
              catch { streamClosed = true } // client gaya, kaam peeche jari
            }

            closeStream = () => {
              if (streamClosed) return
              streamClosed = true
              if (unregisterTimer) {
                clearTimeout(unregisterTimer)
                unregisterTimer = null
              }
              if (activeRunId) {
                unregisterActiveSendRun(activeRunId)
                activeRunId = null
              }
              abortController.abort()
              try {
                controller.close()
              } catch {
                // ignore
              }
            }

            try {
              if (chatMode === 'portable') {
                const runId = crypto.randomUUID()
                const portableSessionKey = sessionKey
                const portableFriendlyId =
                  resolvedFriendlyId ||
                  requestedFriendlyId ||
                  rawSessionKey ||
                  portableSessionKey
                let accumulated = ''

                activeRunId = runId
                registerActiveSendRun(runId)
                unregisterTimer = setTimeout(() => {
                  if (activeRunId) {
                    unregisterActiveSendRun(activeRunId)
                    activeRunId = null
                  }
                }, SEND_STREAM_RUN_TIMEOUT_MS)

                sendEvent('started', {
                  runId,
                  sessionKey: portableSessionKey,
                  friendlyId: portableFriendlyId,
                })

                // Persist user message to local store (portable mode).
                // Id = client idempotency key: double POST/retry same id
                // se rukta hai, asal repeat (nayi key) show hota hai.
                ensureLocalSession(portableSessionKey)
                const idempotencyKey =
                  typeof body.idempotencyKey === 'string' &&
                  /^[A-Za-z0-9_-]{8,128}$/.test(body.idempotencyKey)
                    ? body.idempotencyKey
                    : randomUUID()
                appendLocalMessage(portableSessionKey, {
                  id: idempotencyKey,
                  role: 'user',
                  content: message,
                  timestamp: Date.now(),
                })

                // Duplicate pipeline band: same session + idempotency key
                // dobara aaye (double POST / retry) to doosra worker/model
                // bilkul nahi chalta — wahi ek final jawab, wahi id,
                // dobara milta hai. Completed jawab 10 min yaad rehta hai.
                const dedupKey = `${portableSessionKey}:${idempotencyKey}`
                const existingFinal = inflightFinals.get(dedupKey)
                if (existingFinal) {
                  const r = await existingFinal
                  sendEvent('chunk', { text: r.text, fullReplace: true, sessionKey: portableSessionKey, runId })
                  sendEvent('done', { state: 'complete', sessionKey: portableSessionKey, runId, message: { id: r.id, role: 'assistant', timestamp: r.ts, createdAt: new Date(r.ts).toISOString(), content: [{ type: 'text', text: r.text }] } })
                  closeStream()
                  return
                }
                const contentKey = `${portableSessionKey}:${message.trim().replace(/\s+/g, ' ').toLowerCase()}`
                const recent = recentContentFinals.get(contentKey)
                if (recent && Date.now() - recent.at < 3000 && inflightFinals.has(recent.key)) {
                  const r = await inflightFinals.get(recent.key)!
                  sendEvent('chunk', { text: r.text, fullReplace: true, sessionKey: portableSessionKey, runId })
                  sendEvent('done', { state: 'complete', sessionKey: portableSessionKey, runId, message: { id: r.id, role: 'assistant', timestamp: r.ts, createdAt: new Date(r.ts).toISOString(), content: [{ type: 'text', text: r.text }] } })
                  closeStream()
                  return
                }
                recentContentFinals.set(contentKey, { key: dedupKey, at: Date.now() })
                let resolveFinal!: (r: { id: string; text: string; ts: number }) => void
                const finalPromise = new Promise<{ id: string; text: string; ts: number }>((r) => { resolveFinal = r })
                inflightFinals.set(dedupKey, finalPromise)
                void finalPromise.then(() => {
                  const t = setTimeout(() => { if (inflightFinals.get(dedupKey) === finalPromise) inflightFinals.delete(dedupKey) }, 600_000)
                  ;(t as any).unref?.()
                })

                try {
                  // EK verified jawab (double-reply race fix): worker pehle
                  // chalta hai, ack model call khatam (guess takrata tha).
                  // Grace mein worker khatam = sirf final jawab post hota
                  // hai, ack bilkul nahi. Grace ke baad bhi bg task asal
                  // mein chal raha ho tab hi deterministic ack (koi factual
                  // dawa nahi), supervisor free, result ack ke BAAD aata hai.
                  const hasAttachment = Boolean(attachments?.length)
                  if (needsBackgroundAgent(message, hasAttachment)) {
                    const bg = registerBgTask(message, portableSessionKey)
                    const workerPromise = (async (): Promise<{ text: string; ok: boolean }> => {
                      // Asal AbortController timeout: 120s par fetch/tool
                      // chain abort, peeche quota/write nahi chalta.
                      const workerAbort = new AbortController()
                      const workerTimer = setTimeout(() => workerAbort.abort(new Error('worker timeout 120s')), 120000)
                      try {
                        const userContent = await buildMultimodalContent(message, attachments)
                        // __worker: enrich/tools chalein, lekin is pipeline
                        // ke andar nested sub-agent pipeline dobara nahi.
                        const callWorker = (extra: string) => openaiChat(
                          [...history, { role: 'user', content: extra ? `${typeof userContent === 'string' ? userContent : message}\n${extra}` : userContent }] as any,
                          { model: typeof body.model === 'string' ? body.model : undefined, stream: false, sessionId: portableSessionKey, signal: workerAbort.signal, __worker: true } as any) as unknown as Promise<string>
                        let finalText = stripAgentLeak(String(await callWorker('') || ''))
                        // Validation: ack/promise result reject, ek sakht
                        // retry, phir bhi promise ho to honest fail —
                        // wada kabhi final result nahi banta.
                        if (!validateWorkerResult(finalText).ok && !workerAbort.signal.aborted) {
                          finalText = stripAgentLeak(String(await callWorker('STRICT: pichla jawab wada/ack tha, reject ho gaya. Ab asal mukammal result isi jawab mein do. Wada bilkul nahi, agent ka naam bilkul nahi. Na ho sake to exact wajah isi jawab mein.') || ''))
                        }
                        if (!validateWorkerResult(finalText).ok)
                          finalText = 'Ustad Ji, ye kaam mukammal result ke saath khatam nahi ho saka — wada karke taal nahi raha, saaf bata raha hoon. Dobara bol dein, fresh koshish kar dunga.'
                        return { text: finalText, ok: true }
                      } catch (e:any) {
                        const timedOut = workerAbort.signal.aborted
                        const fail = timedOut
                          ? 'Ustad Ji, ye kaam waqt par mukammal nahi hua aur rok diya gaya hai — peeche kuch execute nahi hoga. Dobara bol dein, phir kar dunga.'
                          : `Ustad Ji, ye kaam fail ho gaya: ${e?.message || e}. Dobara bol dein, phir kar dunga.`
                        return { text: fail, ok: false }
                      } finally { clearTimeout(workerTimer) }
                    })()
                    // Final sirf ek dafa, ek id se post hota hai.
                    const publishFinal = (text: string, ok: boolean, viaStream: boolean, afterTs = 0) => {
                      const ts = Math.max(Date.now(), afterTs + 1)
                      appendLocalMessage(portableSessionKey, { id: bg.id, role: 'assistant', content: text, timestamp: ts })
                      finishBgTask(bg.id, ok)
                      if (viaStream && !streamClosed) {
                        sendEvent('chunk', { text, fullReplace: true, sessionKey: portableSessionKey, runId })
                        sendEvent('done', { state: 'complete', sessionKey: portableSessionKey, runId, message: { id: bg.id, role: 'assistant', timestamp: ts, createdAt: new Date(ts).toISOString(), content: [{ type: 'text', text }] } })
                      } else {
                        publishChatEvent('message', { message: { id: bg.id, role: 'assistant', timestamp: ts, createdAt: new Date(ts).toISOString(), content: [{ type: 'text', text }] }, sessionKey: portableSessionKey, source: 'nexora-supervisor' })
                      }
                      resolveFinal({ id: bg.id, text, ts })
                    }
                    const raced = await raceWithAckGrace(workerPromise)
                    if (raced.done) {
                      // Tez worker: sirf ek verified jawab, ack post hi nahi hua.
                      publishFinal(raced.value.text, raced.value.ok, true)
                      closeStream()
                      return
                    }
                    // Bg task asal mein abhi chal raha hai — tab hi ack.
                    // Koi await nahi is hisse mein: ack history mein result
                    // se pehle lazmi jata hai (sequence guard).
                    const ack = deterministicAck(message, (attachments || []).map((a: any) => String(a?.name || a?.fileName || '')))
                    const ackId = randomUUID()
                    const ackTs = Date.now()
                    appendLocalMessage(portableSessionKey, { id: ackId, role: 'assistant', content: ack, timestamp: ackTs })
                    if (streamClosed) publishChatEvent('message', { message: { id: ackId, role: 'assistant', timestamp: ackTs, createdAt: new Date(ackTs).toISOString(), content: [{ type: 'text', text: ack }] }, sessionKey: portableSessionKey, source: 'nexora-supervisor' })
                    sendEvent('chunk', { text: ack, fullReplace: true, sessionKey: portableSessionKey, runId })
                    sendEvent('done', { state: 'complete', sessionKey: portableSessionKey, runId, message: { id: ackId, role: 'assistant', timestamp: ackTs, createdAt: new Date(ackTs).toISOString(), content: [{ type: 'text', text: ack }] } })
                    closeStream()
                    void workerPromise.then((r) => publishFinal(r.text, r.ok, false, ackTs))
                    return
                  }
                  const userContent = await buildMultimodalContent(message, attachments)
                  const portableMessages: Array<OpenAICompatMessage> = [
                    ...history,
                    {
                      role: 'user',
                      content: userContent,
                    },
                  ]
                  const stream = await openaiChat(portableMessages, {
                    model:
                      typeof body.model === 'string' ? body.model : undefined,
                    temperature:
                      typeof body.temperature === 'number'
                        ? body.temperature
                        : undefined,
                    signal: abortController.signal,
                    stream: true,
                    sessionId: portableSessionKey,
                  })

                  let thinkingSent = false
                  for await (const chunk of stream) {
                    if (chunk.type === 'reasoning') {
                      // Round4: raw reasoning kabhi client ko nahi (thinking leak band).
                      if (!thinkingSent) { thinkingSent = true
                        sendEvent('thinking', { text: 'Soch raha hoon…', sessionKey: portableSessionKey, runId }) }
                    } else {
                      accumulated = cleanModelText(accumulated + chunk.text)
                      sendEvent('chunk', {
                        text: accumulated,
                        fullReplace: true,
                        sessionKey: portableSessionKey,
                        runId,
                      })
                    }
                  }

                  // Persist assistant response to local store (portable mode)
                  const replyId = randomUUID()
                  const replyTs = Date.now()
                  if (accumulated) {
                    appendLocalMessage(portableSessionKey, {
                      id: replyId,
                      role: 'assistant',
                      content: accumulated,
                      timestamp: replyTs,
                    })
                    // Parallel send ne ye stream abort kar diya tha to
                    // final jawab SSE se pohanchta hai, gum nahi hota.
                    if (streamClosed) publishChatEvent('message', { message: { id: replyId, role: 'assistant', timestamp: replyTs, createdAt: new Date(replyTs).toISOString(), content: [{ type: 'text', text: accumulated }] }, sessionKey: portableSessionKey, source: 'nexora-supervisor' })
                  }

                  // Done bina id/timestamp nahi: wahi identity jo history
                  // mein hai, taake dedup/sort asal repeat na khaye.
                  sendEvent('done', {
                    state: 'complete',
                    sessionKey: portableSessionKey,
                    runId,
                    message: {
                      id: replyId,
                      role: 'assistant',
                      timestamp: replyTs,
                      createdAt: new Date(replyTs).toISOString(),
                      content: [{ type: 'text', text: accumulated }],
                    },
                  })
                  resolveFinal({ id: replyId, text: accumulated, ts: replyTs })
                  closeStream()
                } catch (err) {
                  // Duplicate POST is promise par atka na rahe; lekin error
                  // cache na ho — manual retry asal mein dobara chale.
                  inflightFinals.delete(dedupKey)
                  recentContentFinals.delete(contentKey)
                  resolveFinal({ id: randomUUID(), text: 'Maazrat Ustad Ji, jawab nahi aa saka. Dobara try karein — error Activity mein save ho gaya hai.', ts: Date.now() })
                  logError('chat-stream', err instanceof Error ? err.message : String(err))
                  if (!streamClosed) {
                    sendEvent('error', {
                      message: 'Maazrat Ustad Ji, jawab nahi aa saka. Dobara try karein — error Activity mein save ho gaya hai.',
                      sessionKey: portableSessionKey,
                      runId,
                    })
                    closeStream()
                  }
                }
                return
              }

              if (!getGatewayCapabilities().sessions) {
                throw new Error(SESSIONS_API_UNAVAILABLE_MESSAGE)
              }

              if (SESSION_BOOTSTRAP_KEYS.has(sessionKey)) {
                const session = await createSession()
                sessionKey = session.id
                resolvedFriendlyId = session.id
              }

              let startedSent = false
              // In enhanced mode, the HTTP stream response delivers all events
              // directly to useStreamingMessage. Skip publishChatEvent to prevent
              // useRealtimeChatHistory from creating duplicate message bubbles.
              const skipPublish = true
              await streamChat(
                sessionKey,
                {
                  message: getChatMessage(message, attachments),
                  model:
                    typeof body.model === 'string' ? body.model : undefined,
                  system_message: thinking,
                  attachments: attachments || undefined,
                },
                {
                  signal: abortController.signal,
                  onEvent({ event, data }) {
                    const sessionKeyFromEvent =
                      typeof data.session_id === 'string' &&
                      data.session_id.trim()
                        ? data.session_id
                        : sessionKey
                    const runId =
                      typeof data.run_id === 'string' && data.run_id.trim()
                        ? data.run_id
                        : (activeRunId ?? undefined)

                    if (runId && !activeRunId) {
                      activeRunId = runId
                      registerActiveSendRun(runId)
                      unregisterTimer = setTimeout(() => {
                        if (activeRunId) {
                          unregisterActiveSendRun(activeRunId)
                          activeRunId = null
                        }
                      }, SEND_STREAM_RUN_TIMEOUT_MS)
                    }

                    if (!startedSent && runId) {
                      startedSent = true
                      sendEvent('started', {
                        runId,
                        sessionKey: sessionKeyFromEvent,
                        friendlyId: sessionKeyFromEvent,
                      })
                    }

                    if (event === 'run.started') {
                      const userMessage =
                        data.user_message &&
                        typeof data.user_message === 'object'
                          ? (data.user_message as Record<string, unknown>)
                          : null
                      if (userMessage) {
                        skipPublish ||
                          publishChatEvent('user_message', {
                            message: {
                              id: userMessage.id,
                              role: userMessage.role ?? 'user',
                              content: [
                                {
                                  type: 'text',
                                  text:
                                    typeof userMessage.content === 'string'
                                      ? userMessage.content
                                      : '',
                                },
                              ],
                            },
                            sessionKey: sessionKeyFromEvent,
                            source: 'hermes',
                            runId,
                          })
                      }
                      return
                    }

                    if (event === 'message.started') {
                      const message =
                        data.message && typeof data.message === 'object'
                          ? (data.message as Record<string, unknown>)
                          : {}
                      const translated = {
                        message: {
                          id: message.id,
                          role: 'assistant',
                          content: [],
                        },
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('message', translated)
                      skipPublish || publishChatEvent('message', translated)
                      return
                    }

                    if (event === 'assistant.completed') {
                      // Send full content as a chunk — covers cases where
                      // deltas were missed or response was too short for streaming
                      const content =
                        typeof data.content === 'string' ? data.content : ''
                      if (content) {
                        const translated = {
                          text: content,
                          fullReplace: true,
                          sessionKey: sessionKeyFromEvent,
                          runId,
                        }
                        sendEvent('chunk', translated)
                        skipPublish || publishChatEvent('chunk', translated)
                      }
                      return
                    }

                    if (event === 'assistant.delta') {
                      const delta =
                        typeof data.delta === 'string' ? data.delta : ''
                      if (!delta) return
                      const translated = {
                        text: delta,
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('chunk', translated)
                      skipPublish || publishChatEvent('chunk', translated)
                      return
                    }

                    if (
                      event === 'tool.pending' ||
                      event === 'tool.started' ||
                      event === 'tool.calling' ||
                      event === 'tool.running'
                    ) {
                      const toolName = getToolName(data)
                      const preview =
                        typeof data.preview === 'string'
                          ? data.preview
                          : undefined
                      const translated = {
                        phase:
                          event === 'tool.pending' || event === 'tool.started'
                            ? 'start'
                            : 'calling',
                        name: toolName,
                        toolCallId: getToolCallId(data, runId, toolName),
                        args: getToolArgs(data),
                        preview,
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('tool', translated)
                      skipPublish || publishChatEvent('tool', translated)
                      return
                    }

                    if (event === 'tool.progress') {
                      const delta = readString(data.delta)
                      const toolName = getToolName(data)
                      if (toolName === '_thinking' || toolName === 'tool') {
                        if (!delta) return
                        const translated = {
                          text: 'Soch raha hoon…',
                          sessionKey: sessionKeyFromEvent,
                          runId,
                        }
                        sendEvent('thinking', translated)
                        skipPublish || publishChatEvent('thinking', translated)
                        return
                      }
                      const translated = {
                        phase: 'calling',
                        name: toolName,
                        toolCallId: getToolCallId(data, runId, toolName),
                        args: getToolArgs(data),
                        result: delta || undefined,
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('tool', translated)
                      skipPublish || publishChatEvent('tool', translated)
                      return
                    }

                    if (event === 'tool.completed') {
                      const toolName = getToolName(data)
                      const resultPreview = getToolResultPreview(data)
                      const translated = {
                        phase: 'complete',
                        name: toolName,
                        toolCallId: getToolCallId(data, runId, toolName),
                        args: getToolArgs(data),
                        result: resultPreview.slice(0, 4000),
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('tool', translated)
                      skipPublish || publishChatEvent('tool', translated)
                      return
                    }

                    if (event === 'artifact.created') {
                      const artifact =
                        data.artifact && typeof data.artifact === 'object'
                          ? (data.artifact as Record<string, unknown>)
                          : {}
                      const translated = {
                        phase: 'complete',
                        name: readString(data.tool_name) || 'artifact',
                        toolCallId: readString(data.tool_call_id) || undefined,
                        result:
                          readString(artifact.title) ||
                          readString(artifact.path) ||
                          readString(data.path) ||
                          'Artifact created',
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('tool', translated)
                      skipPublish || publishChatEvent('tool', translated)
                      return
                    }

                    if (event === 'memory.updated') {
                      const translated = {
                        phase: 'complete',
                        name: 'memory',
                        toolCallId: readString(data.tool_call_id) || undefined,
                        result:
                          readString(data.message) ||
                          `Updated ${readString(data.target) || 'memory'}`,
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('tool', translated)
                      skipPublish || publishChatEvent('tool', translated)
                      return
                    }

                    if (event === 'skill.loaded') {
                      const skill =
                        data.skill && typeof data.skill === 'object'
                          ? (data.skill as Record<string, unknown>)
                          : {}
                      const translated = {
                        phase: 'complete',
                        name: 'skill',
                        toolCallId: readString(data.tool_call_id) || undefined,
                        result:
                          readString(skill.name) ||
                          readString(data.skill_name) ||
                          'Skill loaded',
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('tool', translated)
                      skipPublish || publishChatEvent('tool', translated)
                      return
                    }

                    if (event === 'tool.failed') {
                      const errorMessage =
                        readString(
                          (data.error as Record<string, unknown> | undefined)
                            ?.message,
                        ) || readString(data.message)
                      const toolName = getToolName(data)
                      const translated = {
                        phase: 'error',
                        name: toolName,
                        toolCallId: getToolCallId(data, runId, toolName),
                        result: errorMessage,
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('tool', translated)
                      skipPublish || publishChatEvent('tool', translated)
                      return
                    }

                    // Dangerous-command approval request from the gateway.
                    // The agent thread is BLOCKED until the user responds.
                    // Forward the event to the client so the approval UI can render.
                    if (
                      event === 'approval.required' ||
                      event === 'tool.approval' ||
                      event === 'exec.approval'
                    ) {
                      const approvalId =
                        readString(data.approval_id) ||
                        readString(data.approvalId) ||
                        readString(data.id)
                      const translated = {
                        approvalId: approvalId || undefined,
                        id: approvalId || undefined,
                        action:
                          readString(data.command) ||
                          readString(data.action) ||
                          readString(data.tool) ||
                          'Dangerous command requires approval',
                        context:
                          readString(data.description) ||
                          readString(data.context) ||
                          readString(data.input) ||
                          '',
                        agentName: readString(data.agent_name) || 'Agent',
                        agentId:
                          readString(data.agent_id) ||
                          sessionKeyFromEvent ||
                          'hermes',
                        sessionKey: sessionKeyFromEvent,
                        source: 'hermes',
                        runId,
                      }
                      sendEvent('approval', translated)
                      skipPublish ||
                        publishChatEvent('approval', translated)
                      return
                    }

                    if (event === 'error') {
                      const errorMessage =
                        readString(
                          (data.error as Record<string, unknown> | undefined)
                            ?.message,
                        ) ||
                        readString(data.message) ||
                        'Hermes stream error'
                      sendEvent('error', {
                        message: errorMessage,
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      })
                      closeStream()
                      return
                    }

                    if (event === 'run.completed') {
                      const translated = {
                        state: 'complete',
                        sessionKey: sessionKeyFromEvent,
                        runId,
                      }
                      sendEvent('done', translated)
                      skipPublish || publishChatEvent('done', translated)
                      closeStream()
                    }
                  },
                },
              )

              // Set a timeout to close the stream if no completion event
              setTimeout(() => {
                if (!streamClosed) {
                  sendEvent('error', { message: 'Stream timeout' })
                  closeStream()
                }
              }, SEND_STREAM_RUN_TIMEOUT_MS)
            } catch (err) {
              // Only send error if stream hasn't already completed successfully
              if (!streamClosed) {
                const errorMsg = normalizeHermesErrorMessage(err)
                sendEvent('error', {
                  message: errorMsg,
                  sessionKey,
                })
                closeStream()
              }
            }
          },
          // cancel sirf ek (oopar wala): duplicate key ki wajah se doosra
          // cancel jeet-ta tha aur client disconnect par generation abort
          // ho jati thi — error/filler ke baad retry par doosra jawab.
        })

        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
            'X-Hermes-Session-Key': sessionKey,
            'X-Hermes-Friendly-Id': resolvedFriendlyId,
          },
        })
      },
    },
  },
})
