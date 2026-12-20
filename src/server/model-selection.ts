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

export type Selection = { provider: string; model: string }
export const DEFAULT_SELECTION: Selection = { provider: 'modelscope', model: 'deepseek-ai/DeepSeek-V4.1-Flash-1017' }

function valid(sel: any): sel is Selection {
  const p = sel && providerById(sel.provider)
  return Boolean(p && p.chatModels.includes(sel.model) && isConnected(p))
}
let cache: Selection | null = null
export async function getSelection(): Promise<Selection> {
  if (cache) return cache
  try { const saved = await pgGet('model-selection'); if (valid(saved)) { cache = saved; return cache } } catch {}
  cache = valid(DEFAULT_SELECTION) ? DEFAULT_SELECTION
    : { provider: 'groq', model: 'openai/gpt-oss-20b' }
  return cache
}
export async function setSelection(provider: string, model: string): Promise<Selection> {
  const sel = { provider: String(provider).toLowerCase(), model }
  if (!valid(sel)) throw new Error('Ye model is provider ke connected chat models mein nahi hai')
  await pgSet('model-selection', sel).catch(() => {})
  cache = sel
  return sel
}
