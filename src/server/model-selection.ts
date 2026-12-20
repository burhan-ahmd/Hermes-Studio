// Single source of truth: konsa provider/model asal mein chal raha hai.
// Settings cards, Dashboard, connection-status — sab yahin se parhte hain,
// taake select kuch aur, working kuch aur wala mismatch kabhi na ho.
// Sirf halka model (Ustad Ji order: flagship bilkul nahi).
import { pgGet, pgSet } from './pg-store'

export type ProviderDef = {
  id: string; label: string; base: string; envKey: string
  chatModels: string[]; note: string
}
export const PROVIDERS: ProviderDef[] = [
  { id: 'modelscope', label: 'ModelScope', base: 'https://api-inference.modelscope.ai/v1', envKey: 'MODELSCOPE_API_KEY',
    chatModels: ['deepseek-ai/DeepSeek-V4.1-Flash-1017'],
    note: 'Primary brain — halka model, 0.5 Magicube/call. Flagship band hai.' },
  { id: 'groq', label: 'Groq', base: 'https://api.groq.com/openai/v1', envKey: 'HERMES_API_TOKEN',
    chatModels: ['openai/gpt-oss-20b'],
    note: 'Fallback — ModelScope fail ho to ye chalta hai.' },
  { id: 'alibaba', label: 'Alibaba Model Studio (Singapore)', base: 'https://ws-d1hk65amzjco2oo2.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1', envKey: 'DASHSCOPE_API_KEY',
    chatModels: [],
    note: 'Key attached hai, lekin chat model quota abhi nahi aaya — sirf audio/embedding models mile hain. Chat ke liye select nahi ho sakta.' },
]
export const providerById = (id: string) => PROVIDERS.find((p) => p.id === String(id || '').toLowerCase())
export const isConnected = (p: ProviderDef) => Boolean(process.env[p.envKey])

// Primary = halka DeepSeek (ModelScope), fallback = asal configured Groq
// model. Hardcoded doosra Groq model (llama-3.1-8b-instant) is account par
// 404 model_not_found deta tha — fallback chain hamesha yahin se bane gi,
// taake select/config aur asal call kabhi alag na hon.
export const PRIMARY_SELECTION: Selection = { provider: 'modelscope', model: 'deepseek-ai/DeepSeek-V4.1-Flash-1017' }
export const GROQ_FALLBACK_MODEL = 'openai/gpt-oss-20b'
export function groqFallbackModels(selectedModel?: string): string[] {
  const configured = providerById('groq')?.chatModels ?? [GROQ_FALLBACK_MODEL]
  return [...new Set([selectedModel, ...configured].filter((m): m is string => Boolean(m && configured.includes(m))))]
}
export const isConfiguredChatModel = (provider: string, model: string) =>
  Boolean(providerById(provider)?.chatModels.includes(model))

export type Selection = { provider: string; model: string; label?: string; base_url?: string }
export type ActualModel = { provider: string; model: string; label?: string; at: string; fallback: boolean }
export const DEFAULT_SELECTION: Selection = PRIMARY_SELECTION

function valid(sel: any): sel is Selection {
  if (sel?.provider === 'manual') return Boolean(sel.model && /^https:\/\//.test(sel.base_url || ''))
  const p = sel && providerById(sel.provider)
  return Boolean(p && p.chatModels.includes(sel.model) && isConnected(p))
}
// Manual provider ki API key sirf server par (alag PG key), client ko kabhi nahi.
let manualKey = ''
export const getManualKey = () => manualKey
let cache: Selection | null = null
let actual: ActualModel | null = null
export async function getSelection(): Promise<Selection> {
  if (cache) return cache
  try { const saved = await pgGet('model-selection')
    if (valid(saved)) { cache = saved
      if (saved.provider === 'manual' && !manualKey) { const mk = await pgGet('model-selection-manual-key').catch(() => null); if (typeof mk === 'string') manualKey = mk }
      return cache } } catch {}
  if (valid(DEFAULT_SELECTION)) { cache = DEFAULT_SELECTION; return cache }
  // Primary key abhi nahi mili to Groq default CACHE mat karo — warna key
  // baad mein milne par bhi DeepSeek primary kabhi wapas nahi aata tha aur
  // har account-work Groq par girta tha. Har call par dobara check hoga.
  return { provider: 'groq', model: GROQ_FALLBACK_MODEL }
}
export async function setSelection(provider: string, model: string): Promise<Selection> {
  const sel = { provider: String(provider).toLowerCase(), model }
  if (!valid(sel)) throw new Error('Ye model is provider ke connected chat models mein nahi hai')
  await pgSet('model-selection', sel).catch(() => {})
  cache = sel; actual = null; void pgSet('model-actual', null).catch(() => {}) // purana actual ab sach nahi, pehli call par naya record hoga
  return sel
}
export async function setManualSelection(input: { name?: string; base_url: string; api_key?: string; model: string }): Promise<Selection> {
  const base = String(input.base_url || '').trim().replace(/\/$/, '')
  const model = String(input.model || '').trim()
  if (!/^https:\/\//.test(base)) throw new Error('Manual provider ke liye Base URL https:// se shuru hona chahiye')
  if (!model) throw new Error('Model select karein')
  const sel: Selection = { provider: 'manual', model, label: String(input.name || 'Custom').trim().slice(0, 60) || 'Custom', base_url: base }
  manualKey = String(input.api_key || '')
  await pgSet('model-selection', sel).catch(() => {})
  await pgSet('model-selection-manual-key', manualKey).catch(() => {})
  cache = sel; actual = null; void pgSet('model-actual', null).catch(() => {})
  return sel
}
// Asal chal raha model (badge sach): har kamyab brain call record hoti hai,
// fallback par bhi — selected badge kabhi jhoot nahi bolega.
export function recordActual(provider: string, model: string, label?: string) {
  const sel = cache
  actual = { provider, model, label, at: new Date().toISOString(),
    fallback: Boolean(sel && (sel.provider !== provider || sel.model !== model)) }
  void pgSet('model-actual', actual).catch(() => {})
}
export async function getActual(): Promise<ActualModel | null> {
  if (actual) return actual
  try { const saved = await pgGet('model-actual'); if (saved?.provider && saved?.model) actual = saved } catch {}
  return actual
}
