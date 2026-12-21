import { describe, expect, it } from 'vitest'
process.env.NEXORA_DATA_DIR = '/tmp/nexora-priority-test'
delete process.env.COMPOSIO_API_KEY; delete process.env.DATABASE_URL
const { isIgReplyIntent, isApprovalPhrase, classifyMemory, redactText, sanitize, groundAnswer, toolsCountNote } = await import('../server/nexora-brain')

describe('priority fixes 2026-12-21 (6 agents)', () => {
  it('IG send exact screenshot phrase route hota hai', () => {
    expect(isIgReplyIntent('Isko mesg send kro "hello from nexora"', 'instagram last conversation')).toBe(true)
    expect(isIgReplyIntent('usko msg bhej do "hi"', 'last conversation')).toBe(true)
    expect(isIgReplyIntent('isko email send kro "hi"', 'instagram')).toBe(false)
    expect(isIgReplyIntent('last conversation batao', 'instagram')).toBe(false)
    expect(isApprovalPhrase('Isko mesg send kro "hello from nexora"')).toBe(false)
  })
  it('memory sawal/task pollution band, asal pasand/rule seekhta hai', () => {
    expect(classifyMemory('Mere Instagram likes kitne hain batao?')).toBeNull()
    expect(classifyMemory('meri file kahan hai?')).toBeNull()
    expect(classifyMemory('main pareshan hoon, error check karo')).toBeNull()
    expect(classifyMemory('mujhe biryani pasand hai')?.kind).toBe('like')
    expect(classifyMemory('yaad rakho mera naam Burhan hai')?.text).toContain('mera naam Burhan hai')
    expect(classifyMemory('biryani wali baat bhool jao')).toBeNull()
  })
  it('token sanitize depth + value + keys', () => {
    const deep:any={a:{b:{c:{d:{e:{f:{access_token:'FAKESECRET123'}}}}}}}
    expect(JSON.stringify(sanitize(deep))).not.toContain('FAKESECRET123')
    expect(JSON.stringify(sanitize({code:'AUTHCODE123', 'x-api-key':'KEY12345', private_key:'PK12345', status_code:200}))).not.toContain('AUTHCODE123')
    expect(sanitize({status_code:200}).status_code).toBe(200)
    expect(redactText('url https://x.test/?access_token=ABC123456&ok=1')).not.toContain('ABC123456')
    expect(redactText('Bearer abcdefgh12345678')).not.toContain('abcdefgh12345678')
  })
  it('grounding resolved naam rehta, note leak aur ID band', () => {
    const ev = 'participants ke naam tool data mein nahi aaye (sirf IDs: 111, 222) SAB SE LAST CONVERSATION KA NAAM exact yahi hai: @real_buyer DM messages kul 2'
    const out = groundAnswer('Last conversation @real_buyer se hui, conversation_id=aWdfZAG06abc123', ev, true)
    expect(out).toContain('@real_buyer')
    expect(out).not.toContain('aWdfZAG06abc123')
    expect(out).not.toContain('hata diya')
  })
  it('counts truncated exact kul jhoot band', () => {
    const note = toolsCountNote([{slug:'github',count:500,truncated:true},{slug:'instagram',count:16}])
    expect(note).toContain('500+')
    expect(note).toContain('kam az kam 516')
    expect(note).not.toContain('Kul connected tools: 516')
  })
})
