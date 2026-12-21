import { describe, it, expect, beforeAll } from 'vitest'

// Grounding check (screening 1/5 P0): connector/data jawab mein invent
// username/number/id/success-claim code se girna chahiye.
process.env.NEXORA_DATA_DIR = '/tmp/nexora-grounding-test'
let groundAnswer: (a: string, e: string, s: boolean) => string
let summarizeTool: (t: string, r: any) => string
let latestConversationId: (r: any) => string
beforeAll(async () => {
  ;({ groundAnswer, summarizeTool, latestConversationId } = await import('../server/nexora-brain'))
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

// Instagram DM bug 2026-12-20: last conversation par fake contacts
// invent hue, asal messages fetch nahi hue, pehle access-nahi phir ID/date.
describe('Instagram DM grounding', () => {
  const DM_EV = [
    'COMPOSIO INSTAGRAM_LIST_ALL_CONVERSATIONS (real data): Instagram DM conversations kul 2 fetch huin, sab se last pehle sorted:',
    '1. updated 20 Dec 2026, 10:30 PKT | participants ke naam tool data mein nahi aaye (sirf IDs: 17841400001) — naam invent sakht band | conversation_id=aWdfZAG06abc',
    'SAB SE LAST CONVERSATION (exact yahi hai): 20 Dec 2026, 10:30 PKT, participants ke naam tool data mein nahi aaye, conversation_id=aWdfZAG06abc.',
    'DM MESSAGES FETCH NAHI HUE: message text fetch nahi hua.',
    'instagram last conversation kis se hui, message kya tha',
  ].join('\n')

  it('akela fake naam (Ahmed se baat) gira deta hai', () => {
    const out = groundAnswer('Ustad Ji, last conversation Ahmed se hui thi.', DM_EV, true)
    expect(out).not.toContain('Ahmed')
  })
  it('bina @ fake username gira deta hai', () => {
    const out = groundAnswer('ahmed.khan se baat hui thi.', DM_EV, true)
    expect(out).not.toContain('ahmed.khan')
  })
  it('fake contacts list gira deta hai', () => {
    const out = groundAnswer('Contacts ye hain: Ahmed, Bilal, Sara.', DM_EV, true)
    expect(out).not.toContain('Bilal')
    expect(out).not.toContain('Sara')
  })
  it('ghara hua quoted message gira deta hai', () => {
    const out = groundAnswer('Us ne kaha: "kal subah milte hain bhai".', DM_EV, true)
    expect(out).not.toContain('kal subah')
  })
  it('bina quote ghara message gira deta hai', () => {
    const out = groundAnswer('Last message: price kam kar do warna nahi lunga', DM_EV, true)
    expect(out).not.toContain('price kam')
  })
  it('access-nahi contradiction gira kar asal ID/date rakhta hai', () => {
    const out = groundAnswer(
      'Ustad Ji, Instagram DM access nahi hai.\nLast conversation 20 Dec 2026 ko hui, conversation_id=aWdfZAG06abc hai, naam tool data mein nahi aaya.',
      DM_EV, true)
    expect(out).not.toContain('access nahi hai')
    expect(out).not.toContain('aWdfZAG06abc') // internal ID user ko band
  })
  it('asal naam + asal message evidence se rehne deta hai', () => {
    const ev = DM_EV + '\nInstagram DM messages kul 1 fetch hue:\n1. 20 Dec 2026, 10:30 PKT | sender: @real_buyer | "watch ki price kya hai"'
    const out = groundAnswer('Last conversation @real_buyer se hui, message tha: "watch ki price kya hai".', ev, true)
    expect(out).toContain('@real_buyer')
    expect(out).toContain('watch ki price kya hai')
  })
  it('honest ek-line limit nahi girata', () => {
    const out = groundAnswer('Ustad Ji, conversation list mili hai lekin participants ke naam aur message text tool data mein nahi aaya, is liye naam invent nahi karunga.', DM_EV, true)
    expect(out).toContain('naam invent nahi karunga')
  })
})

describe('Instagram DM summarizeTool (chain data)', () => {
  const convRes = { successful: true, data: { data: [
    { id: 'oldConv111', updated_time: '2026-12-18T10:00:00+0000', participants: { data: [{ id: '111', username: 'purana_buyer' }] } },
    { id: 'aWdfZAG06abc', updated_time: '2026-12-20T05:30:00+0000', participants: { data: [{ id: '17841400001' }, { id: '222', username: 'sample_user' }] } },
  ] } }
  it('sab se last conversation sort karke exact deta hai, sentinel naam hata kar', () => {
    const s = summarizeTool('INSTAGRAM_LIST_ALL_CONVERSATIONS', convRes)
    expect(s).toContain('SAB SE LAST CONVERSATION')
    expect(s.indexOf('aWdfZAG06abc')).toBeLessThan(s.indexOf('oldConv111'))
    expect(s).not.toContain('sample_user')
    expect(s).toContain('sample/sentinel')
    expect(latestConversationId(convRes)).toBe('aWdfZAG06abc')
  })
  it('khali list par ek-line limit, contact invent band', () => {
    const s = summarizeTool('INSTAGRAM_LIST_ALL_CONVERSATIONS', { successful: true, data: { data: [] } })
    expect(s).toContain('0 conversations')
    expect(s).toContain('invent mat karo')
    expect(latestConversationId({ data: { data: [] } })).toBe('')
  })
  it('sirf sentinel conversations hon to SAMPLE label, real nahi', () => {
    const s = summarizeTool('INSTAGRAM_LIST_ALL_CONVERSATIONS', { successful: true, data: { data: [
      { id: '12345', updated_time: '2026-12-20T05:30:00+0000', participants: { data: [{ id: '1', username: 'john_doe' }] } },
    ] } })
    expect(s.startsWith('SAMPLE/SENTINEL')).toBe(true)
    expect(s).not.toContain('john_doe')
  })
  it('messages: last pehle, asal sender+text, sentinel text hata kar', () => {
    const s = summarizeTool('INSTAGRAM_LIST_ALL_MESSAGES', { successful: true, data: { data: [
      { id: 'm1', created_time: '2026-12-20T05:00:00+0000', from: { id: '9', username: 'real_buyer' }, message: 'watch ki price kya hai' },
      { id: 'm2', created_time: '2026-12-20T05:30:00+0000', from: { id: '9', username: 'real_buyer' }, message: 'sample message' },
    ] } })
    expect(s).toContain('sender: @real_buyer')
    expect(s).toContain('watch ki price kya hai')
    expect(s).not.toContain('"sample message"')
    expect(s.indexOf('sample/sentinel tha')).toBeLessThan(s.indexOf('watch ki price'))
  })
  it('sample flag wala payload real label nahi leta', () => {
    const s = summarizeTool('INSTAGRAM_GET_USER_INFO', { successful: true, data: { sample: true, username: 'demo' } })
    expect(s.startsWith('SAMPLE/SENTINEL')).toBe(true)
  })
})
