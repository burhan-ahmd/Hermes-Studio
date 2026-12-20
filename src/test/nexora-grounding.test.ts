import { describe, it, expect, beforeAll } from 'vitest'

// Grounding check (screening 1/5 P0): connector/data jawab mein invent
// username/number/id/success-claim code se girna chahiye.
process.env.NEXORA_DATA_DIR = '/tmp/nexora-grounding-test'
let groundAnswer: (a: string, e: string, s: boolean) => string
beforeAll(async () => {
  ;({ groundAnswer } = await import('../server/nexora-brain'))
})

const EV = 'COMPOSIO INSTAGRAM_GET_USER_INFO (real data): {"username":"watchgearx","followers_count":1250}\ninstagram followers kitne hain'

describe('groundAnswer', () => {
  it('evidence wala username + count rehne deta hai', () => {
    const out = groundAnswer('Ustad Ji, @watchgearx ke 1250 followers hain.', EV, true)
    expect(out).toContain('@watchgearx')
    expect(out).toContain('1250')
  })
  it('invent username wali line gira deta hai', () => {
    const out = groundAnswer('Followers 1250 hain.\nFollowing mein @fake_person aur @another_fake hain.', EV, true)
    expect(out).toContain('1250')
    expect(out).not.toContain('fake_person')
  })
  it('invent number gira kar honest limit deta hai', () => {
    const out = groundAnswer('Aap ke 98765 followers hain.', EV, true)
    expect(out).not.toContain('98765')
    expect(out).toContain('invent nahi karunga')
  })
  it('tool fail par success ka dawa gira deta hai', () => {
    const ev = 'WRITE FAILED INSTAGRAM_CREATE_POST: permission denied\ninstagram par post karo'
    const out = groundAnswer('Ustad Ji, post kar di hai.', ev, true)
    expect(out).not.toContain('post kar di hai')
  })
  it('WRITE EXECUTED par success rehne deta hai', () => {
    const ev = 'WRITE EXECUTED GMAIL_CREATE_EMAIL_DRAFT: ids=r-abc123xyz\n draft banao'
    const out = groundAnswer('Draft bana diya hai, id r-abc123xyz.', ev, true)
    expect(out).toContain('r-abc123xyz')
  })
  it('invent draft id gira deta hai', () => {
    const ev = 'NO TOOL DATA (routing miss)\ndraft banao'
    const out = groundAnswer('Draft bana diya, id r-invented999 hai.', ev, true)
    expect(out).not.toContain('r-invented999')
  })
  it('scoped na ho to aam jawab nahi chhedta', () => {
    const out = groundAnswer('2 aur 2 mil kar 4, aur 100 bhi.', '', false)
    expect(out).toContain('100')
  })
  it('invent URL gira deta hai', () => {
    const out = groundAnswer('Link ye hai: https://fake-example-site.com/page', EV, true)
    expect(out).not.toContain('fake-example-site')
  })
})

describe('duplicate sorry band', () => {
  it('doosri sorry line gira deta hai', () => {
    const out = groundAnswer('Sorry Ustad Ji, list nahi mili.\nSorry, dobara sorry.\nCount 1250 hai.', EV, true)
    expect(out.match(/sorry/gi)?.length).toBe(1)
    expect(out).toContain('1250')
  })
})

describe('groundAnswer Round2 bypass band', () => {
  it('plain naam (bina @) invent gira deta hai', () => {
    const out = groundAnswer('Following mein Ahmed Raza aur Bilal Khan hain.', EV + '\nfollowing list naam batao', true)
    expect(out).not.toContain('Ahmed Raza')
  })
  it('substring handle pass nahi hota', () => {
    const out = groundAnswer('Following mein @gear hai.', EV, true)
    expect(out).not.toContain('@gear')
  })
  it('chhota count invent (7 followers) gira deta hai', () => {
    const out = groundAnswer('Aap ke 7 followers hain.', 'COMPOSIO INSTAGRAM_GET_USER_INFO: {"username":"watchgearx"}\nfollowers kitne', true)
    expect(out).not.toContain('7 followers')
  })
  it('spelled count invent gira deta hai', () => {
    const out = groundAnswer('Aap ke paanch followers hain.', 'COMPOSIO INSTAGRAM_GET_USER_INFO: {"username":"watchgearx"}\nfollowers kitne', true)
    expect(out).not.toContain('paanch')
  })
  it('sum whitelist nahi: derived number invent hai', () => {
    const out = groundAnswer('Kul 1300 followers hain.', EV, true)
    expect(out).not.toContain('1300')
  })
  it('model naam invent gira deta hai', () => {
    const ev = 'MODEL FACT: selected provider=modelscope model=deepseek-ai/DeepSeek-V4.1-Flash-1017\nkonsa model chal raha hai'
    const out = groundAnswer('Ustad Ji, GPT-4 chal raha hai.', ev, true)
    expect(out).not.toContain('GPT-4')
    const ok = groundAnswer('Selected provider modelscope hai, model deepseek-ai/DeepSeek-V4.1-Flash-1017 hai.', ev, true)
    expect(ok).toContain('modelscope')
  })
  it('list enumeration number nahi girata', () => {
    const out = groundAnswer('1. Username watchgearx hai\n2. Followers 1250 hain', EV, true)
    expect(out).toContain('1250')
  })
})
