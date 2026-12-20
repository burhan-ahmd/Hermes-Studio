import { describe, it, expect, beforeAll } from 'vitest'

// Browser bugs round 2 (2026-12-20): dual-answer, $$$$, follow-up context.
process.env.NEXORA_DATA_DIR = '/tmp/nexora-browser-bugs2-test'
let brain: any, compat: any, sendStream: any
beforeAll(async () => {
  brain = await import('../server/nexora-brain')
  compat = await import('../server/openai-compat-api')
  sendStream = await import('../routes/api/send-stream')
})

describe('stripTrailingDuplicatePrompt (prompt do dafa band)', () => {
  it('retry: history ke aakhir mein wahi prompt hata deta hai', () => {
    const h = [
      { role: 'user', content: 'LIGHT-Q1 code mango-7' },
      { role: 'assistant', content: '3, code mango-7' },
      { role: 'user', content: 'add 4, code batao' },
    ]
    expect(sendStream.stripTrailingDuplicatePrompt(h, 'add 4, code batao')).toHaveLength(2)
  })
  it('alag follow-up history nahi kat-ti (context/code yaad rehta hai)', () => {
    const h = [
      { role: 'user', content: '6 tripled, minus 3, divided by 5, code mango-7' },
      { role: 'assistant', content: 'Jawab 3 hai. Code: mango-7' },
    ]
    const out = sendStream.stripTrailingDuplicatePrompt(h, 'ab is mein 4 add karo, code bhi batao')
    expect(out).toHaveLength(2)
    expect(out[1].content).toContain('mango-7')
  })
  it('assistant ki aakhri entry kabhi nahi kat-ti', () => {
    const h = [{ role: 'assistant', content: 'same text' }]
    expect(sendStream.stripTrailingDuplicatePrompt(h, 'same text')).toHaveLength(1)
  })
})

describe('needsBackgroundAgent (arithmetic/code follow-up direct, ek jawab)', () => {
  it('LIGHT-Q1/Q2 bg nahi — ack filler + doosra jawab band', () => {
    expect(brain.needsBackgroundAgent('6 tripled, minus 3, divided by 5 kitna hua? Code mango-7 yaad rakho')).toBe(false)
    expect(brain.needsBackgroundAgent('ab 4 add karo, code batao')).toBe(false)
  })
  it('platform kaam ab bhi bg hai', () => {
    expect(brain.needsBackgroundAgent('instagram followers kitne hain batao')).toBe(true)
    expect(brain.needsBackgroundAgent('gmail draft banao code ke baare mein')).toBe(true)
  })
})

describe('cleanModelText ($$$$ + dual paragraph band)', () => {
  it('stray $$$$ gir jata hai, asal math bachta hai', () => {
    expect(compat.cleanModelText('Jawab 7 hai $$$$')).not.toContain('$$$$')
    expect(compat.cleanModelText('$$ $$')).not.toContain('$$')
    expect(compat.cleanModelText('Formula $$x^2$$ hai')).toContain('$$x^2$$')
  })
  it('wahi paragraph lagataar do dafa = ek dafa', () => {
    const out = compat.cleanModelText('Jawab 7 hai, code mango-7.\n\nJawab 7 hai, code mango-7.')
    expect(out.match(/mango-7/g)).toHaveLength(1)
  })
  it('alag paragraphs nahi kat-te', () => {
    const out = compat.cleanModelText('Pehla point.\n\nDoosra point.')
    expect(out).toContain('Pehla')
    expect(out).toContain('Doosra')
  })
})
