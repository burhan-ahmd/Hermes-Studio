import { describe, it, expect, beforeAll } from 'vitest'

// Model routing: primary halka DeepSeek, fallback asal configured Groq
// model — llama-3.1-8b-instant (404 model_not_found) kabhi nahi,
// flagship bilkul nahi.
let sel: any, compat: any
beforeAll(async () => {
  delete process.env.DATABASE_URL
  process.env.MODELSCOPE_API_KEY = 'test-key'
  process.env.HERMES_API_TOKEN = 'test-key'
  sel = await import('@/server/model-selection')
  compat = await import('@/server/openai-compat-api')
})

describe('model routing', () => {
  it('primary halka DeepSeek Flash hai', async () => {
    expect(sel.PRIMARY_SELECTION).toEqual({
      provider: 'modelscope',
      model: 'deepseek-ai/DeepSeek-V4.1-Flash-1017',
    })
    expect(await sel.getSelection()).toEqual(sel.PRIMARY_SELECTION)
  })
  it('Groq fallback sirf asal configured model, llama kabhi nahi', () => {
    expect(sel.groqFallbackModels()).toEqual(['openai/gpt-oss-20b'])
    expect(sel.groqFallbackModels('llama-3.1-8b-instant')).toEqual(['openai/gpt-oss-20b'])
    expect(sel.groqFallbackModels('openai/gpt-oss-20b')).toEqual(['openai/gpt-oss-20b'])
  })
  it('configured chat models mein flagship/llama nahi', () => {
    const all = sel.PROVIDERS.flatMap((p: any) => p.chatModels)
    expect(all).toEqual([
      'deepseek-ai/DeepSeek-V4.1-Flash-1017',
      'openai/gpt-oss-20b',
    ])
  })
  it('stale client model (llama) asal fallback se badal jata hai', async () => {
    const body = await compat.buildRequestBody(
      [{ role: 'user', content: 'hi' }],
      { model: 'llama-3.1-8b-instant' },
    )
    expect(body.model).toBe('openai/gpt-oss-20b')
    const ok = await compat.buildRequestBody(
      [{ role: 'user', content: 'hi' }],
      { model: 'openai/gpt-oss-20b' },
    )
    expect(ok.model).toBe('openai/gpt-oss-20b')
  })
})
