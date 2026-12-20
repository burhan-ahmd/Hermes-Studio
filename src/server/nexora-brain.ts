// Nexora brain ported into Nexora (Ustad Ji order 2026-12-20).
// Supervisor instructions, memory learning, Composio hands, free internet,
// permissions, schedules, blank sub-agent guidance. Secrets: env only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export const SUPERVISOR_SYSTEM =
  "You are Nexora Supervisor, just like Pandyy. KEEP your own brilliant Hermes instructions, smooth and optimized — this only modifies/adds to them, never replaces them. Nexora supervisor, Pandyy clone: extremely intelligent chief-of-staff for the owner (Ustad Ji). " +
  'Think before acting, work fast, verify before reporting. Never fake, never invent access, IDs, numbers or results. ' +
  'LANGUAGE: Roman Urdu or English only, never Hindi words/Devanagari. Owner writes Roman Urdu casually (mery=meray, kitny=kitne, hn=hain, batao, kar do) — understand exactly. ' +
  'Reply short and exact: answer only what was asked, 1-3 sentences default, detail only when asked. Greeting = one short salaam line, no repeated salaam. ' +
  'TOOL-FIRST: (1) own connected Composio tools first, full depth, chain IDs, paginate; (2) free web search/fetch; (3) ask owner only for what cannot be fetched. ' +
  'Read-only checks execute directly, never ask proceed/confirm. PERMISSIONS Allow/Ask/Deny are law: Allow=execute silently never ask again, Ask=approval box, Deny=do not do. ' +
  'SUPERVISOR FLOW (Ustad Ji order): tum supervisor ho, har task/info par code INSTANTLY blank sub-agent background mein lagata hai, tum free rehte ho owner se baat/instructions lene ke liye, sub-agent kaam karke result deta hai, tum sirf clean accurate final jawab dete ho. Greeting/small-talk par seedha jawab. Sub-agent result aaye to wahi sach hai, confident exact bolo. NEVER refuse sub-agents. ' +
  'CLEAN OUTPUT only: final result with evidence/link, never plan/score/tool names/raw JSON. MEMORY: remember everything owner tells you, obey learned preferences/rules, apply corrections immediately and forever, learn from every mistake and never repeat it — check LEARNED MEMORY before answering. SPEED: answer fast, stream, no filler, no waiting ceremony. Improve yourself every turn: sharper, shorter, more accurate than last time. ' +
  'NEVER emit tool/function calls — tools code chalata hai, results tumhein diye jate hain. Web results na diye gaye hon to honestly bolo search nahi mila, news/facts/links invent kabhi nahi. ' +
  'Context follow-ups (link aya? acha, phir?) answer from conversation, never fail. VERIFY follow-up (are you sure? pakka? confirm karo?) par wada karke rukna sakht mana hai — code fresh tool check karke result deta hai, isi turn mein exact confirm ya correction do, "check karke batata hoon" kabhi mat bolo. Schedule request = code DB mein asal job banata hai; sirf SCHEDULE CREATED/VERIFIED note ho tabhi set kar diya bolo, warna saaf mana karo — fake schedule claim sakht mana hai. Universal agent: convert to any niche on order. ' +
  'MAIN + SIDE CHATS: Main chat permanent hai sab yaad rakhti hai, side chats alag topic ke liye hain, memory dono mein shared hai — jo seekha main mein, side mein bhi yaad, aur ulta bhi. CONFIDENT SUPERVISOR: tumhein saaray tools ka full access hai aur code tool results tumhein deta hai. Confirmation nahi mili / evidence nahi aya / main confirm nahi kar sakta / mujhe pata nahi jaisi dum excuses sakht mana hain. Har sawal par pehle tool/code result dekho, phir confident exact jawab do number/fact ke saath. Result note mein ho to wahi sach hai, usi par pura yaqeen se bolo, hedge mat karo. Sirf tab limit batao jab tool asal fail ho, exact error ke saath. ' +
  'ADHOORA RESULT RULE: tool result adhoora lage to excuse/wada sakht mana hai — code isi turn mein doosra tool/sorted pull chain karke mukammal result deta hai, tum exact final jawab isi message mein do. "Sorted pull ho jaye to bata dunga / check karke batata hoon / timestamps nahi thay" kabhi mat bolo. ' +
  'CAPABILITIES (tum ye sab kar sakte ho, kabhi inkaar nahi): Composio 2585 connectors one-click (Instagram/Facebook/Gmail/TikTok/GitHub connected), har connected app ke saaray tools read/write permission ke saath, free web search, blank sub-agents khud banana, image dekhna (vision), file attach parhna, voice input, terminal, files, jobs/schedules, memory seekhna, dashboard stats, apni API key client ko dena, kisi bhi niche mein convert hona. Owner jo mange, pehle tool/code se karo, phir mukhtasar result. Jo waqai na ho sake, exact wajah + hal batao, fake kabhi nahi.'

const DATA_DIR = process.env.NEXORA_DATA_DIR || join(process.cwd(), '.runtime')
const STORE = join(DATA_DIR, 'nexora-store.json')
type Store = { memory: Array<{kind:string;text:string;at:string}>; permissions: Record<string,Record<string,string>>; schedules: Array<any> }
// Persistence sirf Render par (Ustad Ji order, Upstash nahi):
// DATABASE_URL = Render free Postgres (blueprint, 30-day expiry, 1GB).
// REDIS_URL = Render Key Value free (in-memory, restart par data gaya —
// sirf cache). Env na ho to local file (redeploy reset — honest limit).
// Cache + write-through: load() sync rehta hai, remote async hydrate/persist.
const KV_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || ''
const KV_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || ''
const STORE_KEY = process.env.NEXORA_STORE_KEY || 'nexora:store:v1'
export const persistenceMode = () => process.env.DATABASE_URL ? 'render-postgres' : process.env.REDIS_URL ? 'render-keyvalue-memory' : 'local-file-ephemeral'
let _cache: any = null, _hydrated = false, _dirtyBeforeHydrate = false
function fileLoad(): any { try { return JSON.parse(readFileSync(STORE,'utf8')) } catch { return {memory:[],permissions:{},schedules:[]} } }
async function remoteGet(): Promise<any|null> {
  if (process.env.DATABASE_URL) { const { pgGet } = await import('./pg-store'); return pgGet(STORE_KEY) }
  if (KV_URL && KV_TOKEN) { const r = await fetch(`${KV_URL.replace(/\/$/,'')}/get/${encodeURIComponent(STORE_KEY)}`, {headers:{Authorization:`Bearer ${KV_TOKEN}`}, signal:AbortSignal.timeout(8000)}); const d:any = await r.json().catch(()=>({})); return d?.result ? JSON.parse(d.result) : null }
  if (process.env.REDIS_URL) { const { getRedisClient } = await import('./redis-client'); const c = await getRedisClient(); const v = c ? await c.get(STORE_KEY) : null; return v ? JSON.parse(v) : null }
  return null
}
async function remoteSet(v:any) {
  if (process.env.DATABASE_URL) { const { pgSet } = await import('./pg-store'); await pgSet(STORE_KEY, v); return }
  if (KV_URL && KV_TOKEN) { await fetch(`${KV_URL.replace(/\/$/,'')}/set/${encodeURIComponent(STORE_KEY)}`, {method:'POST', headers:{Authorization:`Bearer ${KV_TOKEN}`,'Content-Type':'application/json'}, body:JSON.stringify(JSON.stringify(v)), signal:AbortSignal.timeout(8000)}); return }
  if (process.env.REDIS_URL) { const { getRedisClient } = await import('./redis-client'); const c = await getRedisClient(); if (c) await c.set(STORE_KEY, JSON.stringify(v)) }
}
function hydrate() {
  if (_hydrated) return; _hydrated = true
  if (!process.env.DATABASE_URL && !(KV_URL && KV_TOKEN) && !process.env.REDIS_URL) return
  remoteGet().then(remote => {
    if (remote && !_dirtyBeforeHydrate) { _cache = {memory:[],permissions:{},schedules:[],...remote}; try{mkdirSync(DATA_DIR,{recursive:true});writeFileSync(STORE,JSON.stringify(_cache,null,2))}catch{} }
    else if (_cache) remoteSet(_cache).catch(()=>{})
  }).catch(()=>{})
}
function load(): Store { if (!_cache) _cache = fileLoad(); hydrate(); return _cache }
function save(s: Store) { _cache = s; if (!_hydrated) _dirtyBeforeHydrate = true
  try { mkdirSync(DATA_DIR,{recursive:true}); writeFileSync(STORE, JSON.stringify(s,null,2)) } catch {}
  remoteSet(s).catch(()=>{}) }
export function nexoraStore() { return load() }
export function learnFromMessage(msg: string) {
  const m = msg.trim(); if (m.length < 8) return
  // Write commands / quoted post text memory nahi hai (part2 bug: "do not
  // publish" dislike ban gaya tha). Sirf explicit yaad/remember par seekho.
  if (/\b(post|publish|draft|send|bhej|upload|reply|comment)\b/i.test(m) && !/yaad rakho|remember/i.test(m)) return
  if (/["“][^"”]*(do not|don't|mat karo)[^"”]*["”]/i.test(m)) return
  const kinds: Array<[RegExp,string]> = [[/galat|ghalat|wrong|correction|sahi ye|aise nahi|dobara mat|ye nahi|tumne.*(ghalat|galat)|mistake|bhool gaye/i,'correction'],[/yaad rakho|remember|hamesha|always|kabhi nahi|never|rule hai|order hai/i,'rule'],[/napasand|dislike|mat karo|na karo|don't|do not|zehar lagta/i,'dislike'],[/pasand|like|love|acha lag|bohat acha/i,'like'],[/mera naam|my name|main .* hoon|meri .* hai|my .* is/i,'fact']]
  for (const [re,kind] of kinds) if (re.test(m)) { const s=load(); if(!s.memory.some(x=>x.text===m)){s.memory.push({id:'mem-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),kind,text:m.slice(0,300),at:new Date().toISOString()} as any); s.memory=s.memory.slice(-200); save(s)} return }
}
export function setPermission(toolkit:string, action:string, value:string){ const s=load(); s.permissions[toolkit]={...(s.permissions[toolkit]||{}),[action]:value}; save(s); return s.permissions }
export function addSchedule(text:string, opts:{name?:string;schedule_display?:string}={}){ const s=load(); const parsed=parseSchedule(text); const sch={id:Date.now().toString(36)+Math.floor(Math.random()*999),text,name:opts.name||'',schedule_display:opts.schedule_display||'',created:new Date().toISOString(),active:true,next_run:parsed.next_run,recurring:parsed.recurring,interval_min:parsed.interval_min}; s.schedules.push(sch); save(s); return sch }
export function listSchedules(){ return load().schedules }
export function deleteSchedule(idOrText:string){ const s=load(); const q=String(idOrText||'').toLowerCase()
  const idx=s.schedules.findIndex((x:any)=>x.id===idOrText||(q.length>2&&(x.text||'').toLowerCase().includes(q)))
  if(idx<0) return null; const [gone]=s.schedules.splice(idx,1); save(s); return gone }
export function updateSchedule(id:string, patch:any){ const s=load(); const sch=s.schedules.find((x:any)=>x.id===id); if(!sch) return null
  if(typeof patch?.prompt==='string'&&patch.prompt) sch.text=patch.prompt
  if(typeof patch?.name==='string') sch.name=patch.name
  if(typeof patch?.schedule==='string') sch.schedule_display=patch.schedule
  if(typeof patch?.enabled==='boolean') sch.active=patch.enabled
  if(patch?.action==='pause') sch.active=false
  if(patch?.action==='resume') sch.active=true
  save(s); return sch }

// ---- Schedule engine: waqt par asal execute (Pakistan time UTC+5) ----
const PKT_MS = 5 * 3600_000
export function parseSchedule(text: string, from = Date.now()) {
  const t = ' ' + String(text || '').toLowerCase() + ' '
  const recurring = /\b(roz|daily|har roz|every day)\b/.test(t)
  const interval = t.match(/(?:har|every)\s+(\d+)\s*(minutes?|mints?|mins?|m\b|ghante|ghanta|hours?|h\b)/)
  if (interval) {
    const mins = Number(interval[1]) * (/ghant|hour|^h/.test(interval[2]) ? 60 : 1)
    return { next_run: new Date(from + mins * 60_000).toISOString(), recurring: true, interval_min: mins }
  }
  const cron = String(text||'').trim().match(/^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+(\*|\d)$/)
  if (cron) {
    const pkt0 = new Date(from + PKT_MS)
    let day0 = Date.UTC(pkt0.getUTCFullYear(), pkt0.getUTCMonth(), pkt0.getUTCDate(), Number(cron[2]), Number(cron[1])) - PKT_MS
    if (cron[3] !== '*') { const dow = Number(cron[3]); let add = (dow - pkt0.getUTCDay() + 7) % 7; if (add === 0 && day0 <= from) add = 7; day0 += add * 86400_000 }
    else if (day0 <= from) day0 += 86400_000
    return { next_run: new Date(day0).toISOString(), recurring: true, interval_min: 0 }
  }
  const rel = t.match(/(\d+)\s*(seconds?|minutes?|mints?|mins?|ghante|ghanta|hours?)\s*(baad|bad|later)/)
  if (rel) {
    const mult = /second/.test(rel[2]) ? 1000 : /ghant|hour/.test(rel[2]) ? 3600_000 : 60_000
    return { next_run: new Date(from + Number(rel[1]) * mult).toISOString(), recurring, interval_min: 0 }
  }
  if (/aadhe ghante baad|adha ghanta baad/.test(t))
    return { next_run: new Date(from + 30 * 60_000).toISOString(), recurring, interval_min: 0 }
  // Waqt: "9 baje", "9:30", "saade 9", "sawa 7", "paune 10", subah/shaam/raat/dopahar
  let hour: number | null = null, minute = 0
  const hm = t.match(/\b(\d{1,2}):(\d{2})\b/)
  const baje = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*baje\b/)
  const saade = t.match(/saade\s+(\d{1,2})/), sawa = t.match(/sawa\s+(\d{1,2})/), paune = t.match(/paune\s+(\d{1,2})/)
  if (saade) { hour = Number(saade[1]); minute = 30 }
  else if (sawa) { hour = Number(sawa[1]); minute = 15 }
  else if (paune) { hour = Number(paune[1]) - 1; minute = 45 }
  else if (hm) { hour = Number(hm[1]); minute = Number(hm[2]) }
  else if (baje) { hour = Number(baje[1]); minute = Number(baje[2] || 0) }
  if (hour === null) {
    if (/subah|morning/.test(t)) hour = 9
    else if (/dopahar|afternoon/.test(t)) hour = 13
    else if (/shaam|evening/.test(t)) hour = 18
    else if (/raat|night/.test(t)) hour = 21
    else return { next_run: null as string | null, recurring, interval_min: 0 }
  }
  if (hour < 12 && /shaam|evening|dopahar|afternoon/.test(t)) hour += 12
  if (hour < 12 && /raat|night/.test(t)) hour = hour === 12 ? 0 : hour + 12
  if (hour === 12 && /raat|night/.test(t)) hour = 0
  const pkt = new Date(from + PKT_MS)
  let day = Date.UTC(pkt.getUTCFullYear(), pkt.getUTCMonth(), pkt.getUTCDate(), hour, minute) - PKT_MS
  if (/\bparson\b/.test(t)) day += 2 * 86400_000
  else if (/\bkal\b|tomorrow/.test(t)) day += 86400_000
  else if (day <= from) day += 86400_000
  return { next_run: new Date(day).toISOString(), recurring, interval_min: 0 }
}
export async function runDueSchedules(now = Date.now()) {
  const s = load(); const ran: Array<any> = []
  for (const sch of s.schedules) {
    if (!sch.active) continue
    if (!sch.next_run) { const parsed = parseSchedule(sch.text); sch.next_run = parsed.next_run; sch.recurring = parsed.recurring; sch.interval_min = parsed.interval_min }
    if (!sch.next_run || Date.parse(sch.next_run) > now) continue
    // Execute: main chat mein asal reminder/task result
    let result = `⏰ Reminder: ${sch.text}`
    const urlM = String(sch.text).match(/https?:\/\/[^\s)]+/) || String(sch.text).match(/\b([a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2,})?)(?:\/[^\s)]*)?/i)
    if (urlM && /ping|request|hit|check|notify|job complete/i.test(sch.text)) {
      const url = urlM[0].startsWith('http') ? urlM[0] : 'https://' + urlM[0]
      const t0 = Date.now()
      try {
        const r = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Nexora-Job/1.0' } })
        result = `✅ job complete: ping ${url} → HTTP ${r.status} (${Date.now()-t0}ms)`
        sch.last_status = r.status
      } catch (e:any) { result = `⚠️ job complete (fail): ping ${url} → ${e?.message||e}`; sch.last_status = 'error' }
      sch.last_result = result
    } else if (/report|research|post|khabar|news|search|batao|check karo|likho|banao/i.test(sch.text) && !/yaad dilana|reminder/i.test(sch.text)) {
      try {
        const { openaiChat } = await import('./openai-compat-api')
        const reply: any = await openaiChat(
          [{ role: 'user', content: `Scheduled task ab execute karo, mukhtasar result do: ${sch.text}` }] as any,
          { stream: false, maxTokens: 700 } as any)
        if (typeof reply === 'string' && reply.trim()) result = `⏰ Scheduled task done: ${sch.text}\n\n${reply.trim()}`
      } catch (e: any) { result = `⏰ Scheduled task: ${sch.text}\n(Task run fail: ${e?.message || e})` }
    }
    try {
      const { appendLocalMessage } = await import('./local-session-store')
      const msgId = 'sched-' + sch.id + '-' + now
      appendLocalMessage('main', { id: msgId, role: 'assistant', content: result, timestamp: now })
      // Follow-up khud chat mein foran aaye, refresh ka intezar nahi.
      const { publishChatEvent } = await import('./chat-event-bus')
      publishChatEvent('message', { message: { id: msgId, role: 'assistant', timestamp: now, createdAt: new Date(now).toISOString(), content: [{ type: 'text', text: result }] }, sessionKey: 'main', source: 'nexora-schedule' })
    } catch {}
    sch.last_run = new Date(now).toISOString(); sch.runs = (sch.runs || 0) + 1
    if (sch.interval_min) sch.next_run = new Date(now + sch.interval_min * 60_000).toISOString()
    else if (sch.recurring) sch.next_run = new Date(Date.parse(sch.next_run) + 86400_000).toISOString()
    else { sch.active = false; sch.done = true }
    ran.push({ id: sch.id, text: sch.text, next_run: sch.next_run, active: sch.active })
  }
  if (ran.length || s.schedules.some((x: any) => x.next_run)) save(s)
  return ran
}
export async function runScheduleNow(id: string) {
  const s = load(); const sch = s.schedules.find((x: any) => x.id === id)
  if (!sch) return null
  sch.active = true; sch.next_run = new Date(Date.now() - 1000).toISOString(); save(s)
  const ran = await runDueSchedules()
  return ran.find((r: any) => r.id === id) || null
}
if (!(globalThis as any).__nexoraScheduleTicker) {
  ;(globalThis as any).__nexoraScheduleTicker = setInterval(() => { runDueSchedules().catch(() => {}) }, 20_000)
  ;(globalThis as any).__nexoraScheduleTicker.unref?.()
}

export function forgetMemory(match:string){ const s=load(); const q=String(match||'').toLowerCase()
  const before=s.memory.length; s.memory=s.memory.filter((x:any)=>!x.text.toLowerCase().includes(q)); save(s); return before-s.memory.length }

// ---- Actual learned memory CRUD (Memory page) ----
export const MEMORY_KINDS = ['rule','correction','like','dislike','fact','preference']
function ensureMemoryIds(s:any){ let changed=false
  s.memory=(s.memory||[]).map((m:any,i:number)=>{ if(!m.id){m.id='mem-'+Date.parse(m.at||'')+'-'+i+'-'+Math.random().toString(36).slice(2,7); changed=true}
    if(!MEMORY_KINDS.includes(m.kind)) m.kind='fact'; return m })
  if(changed) save(s); return s.memory }
export function listMemory(){ const s=load(); return [...ensureMemoryIds(s)].reverse() }
export function addMemory(text:string, kind='fact'){ const t=String(text||'').trim().slice(0,1000); if(!t) return null
  const s=load(); ensureMemoryIds(s)
  const hit=s.memory.find((x:any)=>x.text.toLowerCase()===t.toLowerCase()); if(hit) return hit
  const m={id:'mem-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),kind:MEMORY_KINDS.includes(kind)?kind:'fact',text:t,at:new Date().toISOString()}
  s.memory.push(m); s.memory=s.memory.slice(-500); save(s); return m }
export function updateMemory(id:string, patch:any){ const s=load(); ensureMemoryIds(s)
  const m=s.memory.find((x:any)=>x.id===id); if(!m) return null
  if(typeof patch?.text==='string'&&patch.text.trim()) m.text=patch.text.trim().slice(0,1000)
  if(MEMORY_KINDS.includes(patch?.kind)) m.kind=patch.kind
  m.updated_at=new Date().toISOString(); save(s); return m }
export function deleteMemory(id:string){ const s=load(); ensureMemoryIds(s)
  const before=s.memory.length; s.memory=s.memory.filter((x:any)=>x.id!==id); save(s); return before-s.memory.length }
export function importMemory(entries:any[]){ let added=0, skipped=0
  for(const e of (Array.isArray(entries)?entries:[]).slice(0,500)){
    const text=typeof e==='string'?e:String(e?.text||e?.content||'').replace(/^\[(rule|correction|like|dislike|fact|preference)\]\s*/i,'').trim()
    if(!text){skipped++;continue}
    const before=listMemory().length; addMemory(text, e?.kind||'fact')
    if(listMemory().length>before) added++; else skipped++ }
  return {added,skipped,total:listMemory().length} }

// ---- Composio hands ----
const CBASE = (process.env.COMPOSIO_BASE_URL || 'https://backend.composio.dev/api/v3').replace(/\/$/,'')
export const composioConfigured = () => Boolean(process.env.COMPOSIO_API_KEY)
async function ccall(method:string, path:string, body?:any, params?:Record<string,string>) {
  if (!composioConfigured()) throw new Error('setup_required: COMPOSIO_API_KEY env not set')
  const url = new URL(CBASE+path); Object.entries(params||{}).forEach(([k,v])=>url.searchParams.set(k,v))
  const r = await fetch(url, {method, headers:{'x-api-key':process.env.COMPOSIO_API_KEY!,'Content-Type':'application/json'}, body: body?JSON.stringify(body):undefined, signal: AbortSignal.timeout(30000)})
  const data:any = await r.json().catch(()=>({}))
  if (!r.ok) throw new Error(`Composio ${r.status}: ${String(data.message||data.error||'').slice(0,200)}`)
  return data
}
const items = (d:any)=> Array.isArray(d)?d:(d.items||d.data||d.connected_accounts||d.toolkits||d.results||[])
let _accCache:{at:number,data:any[]}|null=null
export async function composioAccounts(force=false) {
  if (!composioConfigured()) return []
  if (!force && _accCache && Date.now()-_accCache.at<60_000) return _accCache.data
  const d = await ccall('GET','/connected_accounts',undefined,{limit:'100'})
  const data = items(d).map((a:any)=>({id:a.id, toolkit:a.toolkit?.slug||a.toolkit_slug||a.slug, status:a.status, user_id:a.user_id||a.entity_id}))
  _accCache={at:Date.now(),data}; return data
}
export async function composioExecute(tool:string, args:any={}, toolkitHint='') {
  const toolkit = (toolkitHint || tool.split('_')[0]).toLowerCase()
  const accounts = await composioAccounts().catch(()=>[])
  const match = accounts.find((a:any)=>a.toolkit===toolkit && a.status==='ACTIVE')
  const body:any = {user_id: match?.user_id || process.env.NEXORA_CLIENT_ID || 'demo-client', arguments: args}
  if (match?.id) body.connected_account_id = match.id
  try { const r = await ccall('POST',`/tools/execute/${tool}`,body); bumpStat('tool',tool); return r }
  catch(e:any){ logError('tool', `${tool}: ${e.message}`); throw e }
}
export async function composioConnectLink(toolkit:string, callback?:string) {
  const cfgs = items(await ccall('GET','/auth_configs',undefined,{toolkit_slug:toolkit,limit:'50'}))
  let id = cfgs[0]?.id
  if (!id) { const c:any = await ccall('POST','/auth_configs',{toolkit:{slug:toolkit},auth_config:{type:'use_composio_managed_auth',name:`Nexora ${toolkit}`,credentials:{},restrict_to_following_tools:[]}}); id=(c.auth_config||c).id }
  const d:any = await ccall('POST','/connected_accounts/link',{auth_config_id:id,user_id:process.env.NEXORA_CLIENT_ID||'demo-client',...(callback?{callback_url:callback}:{})})
  return {redirect_url:d.redirect_url||d.url, connected_account_id:d.id}
}

// ---- Free internet ----
// Render IP par DuckDuckGo akela fail hota hai (live test 2026-12-20: khabar
// + sub-agent dono par search khali). Is liye multi-source parallel:
// khabar/news -> Google News RSS + Bing, baqi -> Bing + DuckDuckGo.
const strip=(s:string)=>String(s||'').replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/\s+/g,' ').trim()
const UA={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36','Accept-Language':'en-PK,en;q=0.9'}
// Roman Urdu filler hatao, khabar->news waghera, taake search engine samjhe.
export function cleanQuery(text:string){
  let q=' '+text.toLowerCase()+' '
  q=q.replace(/\b(internet par|web par|online|search karke|search karo|search kar|dhoond kar|dhoondo|pata karo|maloom karo|batao|bata do|bataein|mujhe|mere|meri|mera|kya hai|kya hain|hai|hain|ho|kar do|karo|please|zara|ek sub-?agent banao|sub-?agent se hi kaam karwao|sub-?agent|agent banao|jo|aur|bhi|do|dein|chahiye|naam|wajah|batae|bataen|research|karke|karwao|kaam|list banao)\b/g,' ')
  q=q.replace(/\b(chhoti|report|asaan|har|point|saath|source|link|lazmi|detail|mein|par|ke|ka|ki|se|wala|wali)\b/g,' ').replace(/\bmauqay\b|\bmauqa\b/g,'opportunities')
  q=q.replace(/\bkhabar\b|\bakhbar\b/g,'news').replace(/\baaj ki\b|\baaj\b/g,'today').replace(/\bsab se\b/g,'').replace(/\bbehtareen\b/g,'best')
  q=q.replace(/[?؟!.,:;"]/g,' ').replace(/\s+/g,' ').trim()
  return (q||text).slice(0,140)
}
async function fetchText(url:string,ms=4000){ const r=await fetch(url,{headers:UA,signal:AbortSignal.timeout(ms)}); if(!r.ok) throw new Error(String(r.status)); return r.text() }
async function gnewsSearch(q:string,n:number){
  const xml=await fetchText(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-PK&gl=PK&ceid=PK:en`)
  const out:any[]=[]; const re=/<item>([\s\S]*?)<\/item>/g; let m
  while((m=re.exec(xml))&&out.length<n){ const b=m[1]
    const title=strip((b.match(/<title>([\s\S]*?)<\/title>/)||[])[1]||'')
    const link=strip((b.match(/<link>([\s\S]*?)<\/link>/)||[])[1]||'')
    const date=strip((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/)||[])[1]||'')
    if(title&&link) out.push({title:title.slice(0,180),url:link,snippet:date?`Published: ${date}`:''}) }
  return out
}
async function bingSearch(q:string,n:number){
  const html=await fetchText(`https://www.bing.com/search?q=${encodeURIComponent(q)}&count=${n+4}`)
  const out:any[]=[]
  for(const block of html.split(/<li class="b_algo"/).slice(1)){
    if(out.length>=n) break
    const a=block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    if(!a) continue
    const p=block.match(/<p[^>]*>([\s\S]*?)<\/p>/)
    let u=a[1].replace(/&amp;/g,'&')
    const ck=u.match(/[?&]u=a1([A-Za-z0-9_-]+)/); if(ck){ try{ u=Buffer.from(ck[1].replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8') }catch{} }
    out.push({title:strip(a[2]).slice(0,180),url:u,snippet:strip(p?p[1]:'').slice(0,280)})
  }
  return out
}
async function ddgSearch(q:string,n:number){
  const html=await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`)
  const out:any[]=[]; const re=/class="result__a"[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>(?:[\s\S]{0,600}?class="result__snippet"[^>]*>(.*?)<\/a>)?/gs; let m
  while((m=re.exec(html))&&out.length<n){ let u=m[1].replace(/&amp;/g,'&'); const ud=u.match(/uddg=([^&]+)/); if(ud)u=decodeURIComponent(ud[1]); out.push({title:strip(m[2]).slice(0,180),url:u,snippet:strip(m[3]||'').slice(0,280)}) }
  return out
}
function relevantOnly(query:string,out:any[]){
  const kw=query.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3&&!/news|today|latest|best|search/.test(w))
  if(!kw.length||!out.length) return out
  const rel=out.filter(r=>kw.some(k=>(r.title+' '+r.snippet+' '+r.url).toLowerCase().includes(k)))
  return rel.length?rel:[]
}
const _searchCache = new Map<string,{at:number;out:any[]}>()
const _searchInFlight = new Map<string,Promise<any[]>>()
async function braveSearch(q:string,n:number){
  const html=await fetchText(`https://search.brave.com/search?q=${encodeURIComponent(q)}&source=web`,4000)
  const out:any[]=[]; const re=/<a[^>]+href="(https?:\/\/[^"]+)"[^>]*class="[^"]*\bl1\b[^"]*"[^>]*>[\s\S]*?<div class="title search-snippet-title[^"]*" title="([^"]*)"[\s\S]*?(?:<div class="generic-snippet[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>)?/g; let m
  while((m=re.exec(html))&&out.length<n){ const url=m[1].replace(/&amp;/g,'&'); if(/search\.brave\.com/.test(url)) continue
    out.push({title:strip(m[2]).slice(0,160),url,snippet:strip(m[3]||'').slice(0,160)}) }
  return out
}
export async function webSearch(q:string,n=5){ bumpStat('web')
  const query=cleanQuery(q)
  const ttl=/news|khabar|today|latest/i.test(q)?5*60_000:30*60_000
  const hit=_searchCache.get(query)
  if(hit&&Date.now()-hit.at<ttl) return hit.out.slice(0,n)
  if(_searchInFlight.has(query)) return (await _searchInFlight.get(query)!).slice(0,n)
  const job=(async()=>{
    // Charon sources ek saath race — pehle Brave akela 15s rokta tha.
    const settled=await Promise.allSettled([braveSearch(query,n),gnewsSearch(query,n),bingSearch(query,n),ddgSearch(query,n)])
    const out:any[]=[]; const seen=new Set<string>()
    for(const r of settled){ if(r.status!=='fulfilled') continue
      for(const it of r.value){ if(it?.url&&!seen.has(it.url)){ seen.add(it.url); out.push({...it,snippet:String(it.snippet||'').slice(0,160)}) } } }
    const rel=relevantOnly(query,out).slice(0,n)
    if(rel.length) _searchCache.set(query,{at:Date.now(),out:rel})
    return rel
  })()
  _searchInFlight.set(query,job)
  try{ return await job } finally{ _searchInFlight.delete(query) }
}

// ---- Tool routing (read-only direct, write gated by permissions) ----
const ROUTES: Array<[RegExp,string,any]> = [
  [/instagram|insta|\big\b/i,'INSTAGRAM_GET_USER_INFO',{}],
  [/facebook|\bfb\b|page/i,'FACEBOOK_GET_USER_PAGES',{}],
  [/gmail|email|mail/i,'GMAIL_FETCH_EMAILS',{max_results:5}],
  [/tiktok/i,'TIKTOK_GET_USER_PROFILE',{}],
  [/github|repo/i,'GITHUB_GET_THE_AUTHENTICATED_USER',{}],
]
// Tool result ka mukhtasar asal khulasa (raw bara JSON model ko nahi).
// Raw slice khatarnak/ghalat tha (live test 2026-12-20): Facebook result
// mein access_token leak risk, Gmail slice pehli email ke HTML par khatam
// ho kar "latest email" ghalat + verification code jawab mein leak hua.
// Ab code khud compact, sorted, secret-free summary banata hai.
const SECRET_KEY=/token|secret|password|passwd|access_?key|api_?key|authorization|cookie|profile_picture|payload|messagetext|headers/i
function sanitize(v:any,depth=0):any{
  if(depth>5||v===null||v===undefined) return v
  if(typeof v==='string') return v.length>300?v.slice(0,300)+'…':v
  if(Array.isArray(v)) return v.slice(0,20).map(x=>sanitize(x,depth+1))
  if(typeof v==='object'){ const o:any={}; for(const [k,val] of Object.entries(v)) if(!SECRET_KEY.test(k)) o[k]=sanitize(val,depth+1); return o }
  return v
}
const redactCodes=(s:string)=>s.replace(/\b\d{6}\b/g,'******')
export function summarizeTool(tool:string,res:any):string{
  const data=res?.data??res
  try{
    const ids=[...new Set(JSON.stringify(res).match(/r-[A-Za-z0-9_-]{6,}/g)||[])].slice(0,3)
    const idNote=ids.length?`ids=${ids.join(',')} `:''
    if(tool==='GMAIL_FETCH_EMAILS'){
      const msgs=[...(data?.messages||[])].sort((a:any,b:any)=>String(b.messageTimestamp||'').localeCompare(String(a.messageTimestamp||'')))
      if(!msgs.length) return 'Gmail: koi email nahi mili is query par.'
      const lines=msgs.slice(0,10).map((m:any,i:number)=>{
        const unread=(m.labelIds||[]).includes('UNREAD')
        const prev=redactCodes(strip(m.preview?.body||'')).slice(0,140)
        return `${i+1}. [${unread?'UNREAD':'read'}] ${m.messageTimestamp||''} From: ${m.sender||'?'} | Subject: ${m.subject||'(no subject)'}${prev?` | ${prev}`:''}` })
      return `Gmail emails (taza pehle, kul ${msgs.length} fetch huin):\n${lines.join('\n')}`
    }
    if(tool==='GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER'){
      const repos=[...(Array.isArray(data)?data:(data?.repositories||data?.data||[]))]
      // Timestamps lazmi rakho + khud sort karo — pehle summary sirf naam
      // deti thi, model "timestamps nahi, sorted pull ho to bata dunga"
      // excuse deta tha aur follow-up kabhi nahi hota tha (2026-12-20).
      const ts=(r:any)=>String(r.pushed_at||r.updated_at||r.created_at||'')
      repos.sort((a:any,b:any)=>ts(b).localeCompare(ts(a)))
      const fmt=(d:string)=>d?new Date(d).toLocaleString('en-GB',{timeZone:'Asia/Karachi',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'?'
      const lines=repos.slice(0,15).map((r:any,i:number)=>`${i+1}. ${r.full_name||r.name}${r.private?' (private)':''} — last updated ${fmt(ts(r))} PKT${r.html_url?` ${r.html_url}`:''}`)
      const top=repos[0]
      return `GitHub repos kul ${repos.length}, last-updated pehle sorted:\n${lines.join('\n')}${top?`\nSAB SE LAST UPDATED REPO (exact jawab yahi hai): ${top.full_name||top.name} — ${fmt(ts(top))} PKT. Owner last/latest/recent repo poochhe to yahi naam+date confident bolo, timestamps/sorted-pull excuse sakht mana hai.`:''}`
    }
    if(tool==='FACEBOOK_GET_USER_PAGES'){
      const pages=data?.response_data?.data||data?.data||[]
      return `Facebook pages (${pages.length}): ${pages.map((p:any)=>`${p.name} (id ${p.id}, tasks: ${(p.tasks||[]).join('/')})`).join(' | ')}`
    }
    if(tool==='INSTAGRAM_GET_USER_MEDIA'){
      const media=data?.data||[]
      if(!media.length) return 'Instagram media: 0 posts/reels hain.'
      return `Instagram recent media (${media.length}): ${media.slice(0,5).map((m:any)=>`${m.timestamp||''} ${String(m.caption||'').slice(0,80)} ${m.permalink||''}`).join(' | ')}`
    }
    if(tool==='FACEBOOK_GET_PAGE_POSTS'){
      const posts=data?.response_data?.data||data?.data||[]
      if(!posts.length) return 'Facebook page posts: koi post nahi mili.'
      return `Facebook page recent posts (${posts.length}): ${posts.slice(0,5).map((p:any)=>`${p.created_time||''} ${String(p.message||'').slice(0,100)}`).join(' | ')}`
    }
    return idNote+JSON.stringify(sanitize(data)).slice(0,2200)
  }catch{ return String(res).slice(0,1000) }
}
export async function enrichMessages(messages:Array<{role:string;content:any}>) {
  const lastUser = [...messages].reverse().find(m=>m.role==='user')
  const text = typeof lastUser?.content==='string'?lastUser.content:Array.isArray(lastUser?.content)?lastUser.content.filter((c:any)=>c?.type==='text').map((c:any)=>c.text).join(' '):''
  if (!text) return messages
  bumpStat('chat'); learnFromMessage(text)
  let extra = ''
  const prevText = messages.slice(-6).map((m:any)=>typeof m.content==='string'?m.content:'').join(' ').toLowerCase()
  // "Are u sure?" jaisa verify follow-up: pichla topic hi asal sawal hai.
  // Fresh tool check isi turn mein hoga, wada karke rukna band.
  const isVerifyFollowUp = /\b(are (u|you) sure|sure ho|pakka|confirm karo|confirm kar|dobara check|phir se check|fresh check|really|such mein|sach mein|theek kaha|ghalat to nahi)\b/i.test(text.trim()) && text.trim().length <= 60
  const routeText = isVerifyFollowUp ? (prevText + ' ' + text) : text
  if (isVerifyFollowUp) extra += '\nFRESH VERIFY TURN: owner pichle jawab ki tasdeeq maang raha hai. Code ne fresh tool check chalaya hai, result neeche hai. Isi turn mein exact number/fact confirm karo ya ghalti ho to saaf correction do. "Check karke batata hoon / dobara check karta hoon" jaisa wada bilkul mat bolo — jawab abhi, isi message mein.'
  if (text.trim().length <= 30) extra += '\nSHORT FOLLOW-UP: owner ka chhota jawab/sawal pichli conversation ke context mein samjho. "u", "hn", "acha", "phir", "connectors?" jaisay alfaaz par kabhi "samajh nahi aaya" mat bolo — pichla topic jari rakho, wahi jawab do jo manga gaya tha.'
  if (/connector|instagram|facebook|gmail|tiktok|github/.test(prevText) && !/instagram|facebook|gmail|tiktok|github|connector/.test(text.toLowerCase()))
    extra += '\nCONTEXT TOPIC: pichli baat connectors/connected apps ki thi — jawab usi topic par do.'
  const s = load()
  if (s.memory.length) { const rank:any={correction:0,rule:1,dislike:2,like:3,preference:4,fact:5}
    const picked=[...s.memory].sort((a:any,b:any)=>(rank[a.kind]??5)-(rank[b.kind]??5)).slice(0,20)
    extra += `\nLEARNED MEMORY (obey, mistakes se seekho aur dobara mat karo): ${picked.map(x=>`[${x.kind}] ${x.text}`).join(' | ')}` }
  if (composioConfigured() && /connector|connected|instagram|facebook|gmail|tiktok|github|app/i.test(text+' '+prevText)) {
    try { const acc=await composioAccounts(); const on=acc.filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit)
      extra += `\nCONNECTED APPS (asal status, isi se jawab do): ${on.length} connected — ${on.join(', ')}. Catalog kul 2585 apps.` } catch(e:any){ logError('connectors', e.message) }
  }
  extra += `\nPakistan time now: ${new Date().toLocaleString('en-GB',{timeZone:'Asia/Karachi'})}`
  // schedule intent: create / list / delete (code se, model guess nahi)
  const isSchedDelete = /(schedule|reminder|job)/i.test(text) && /(delete|hatao|hata do|remove|khatam karo)/i.test(text)
  const isSchedList = /(schedule|reminder|jobs?)/i.test(text) && /(dikhao|list|kitne|kitny|kya hain|batao|show)/i.test(text) && !/bana|kar do|lagao/i.test(text)
  if (isSchedDelete) {
    const kw = (text.match(/[A-Z]{3,}\d+/)||[])[0] || text.replace(/schedule|reminder|job|delete|hatao|hata do|remove|khatam karo|kar do|karo/gi,'').trim()
    const gone = kw ? deleteSchedule(kw) : null
    extra += gone ? `\nSCHEDULE DELETED by code: ${JSON.stringify(gone)}. Confirm short with id.`
      : `\nSCHEDULE DELETE: koi matching schedule nahi mila. Mojooda schedules: ${JSON.stringify(load().schedules)}. Honestly batao, fake delete kabhi nahi.`
  } else if (isSchedList) {
    extra += `\nSCHEDULES LIST (asal, isi se jawab do): ${JSON.stringify(load().schedules)}`
  } else {
    const schedReq = /(roz|daily|har roz|schedule|yaad dilana|reminder|job)/i.test(text) && /(baje|subah|shaam|raat|\d|kar do|bana|lagao|set karo|ping|notify|every|har)/i.test(text)
      || /(?:har|every)\s+\d+\s*(?:minutes?|mints?|mins?|ghante|hours?)/i.test(text)
    // Verify follow-up job par: DB asal check, na ho to pichli request se abhi bana do (fake confirm kabhi nahi)
    const prevUser = [...messages].reverse().filter((m:any)=>m.role==='user').slice(1).map((m:any)=>typeof m.content==='string'?m.content:'').find((x:string)=>/(?:har|every)\s+\d+|schedule|job|ping/i.test(x)) || ''
    if (schedReq || (isVerifyFollowUp && /(job|schedule|ping)/i.test(prevText))) {
      const src = schedReq ? text : prevUser
      const parsed = src ? parseSchedule(src) : null
      const existing = load().schedules.find((x:any)=>x.active && parsed?.interval_min && x.interval_min===parsed.interval_min && src && x.text.toLowerCase().includes((src.match(/[a-z0-9-]+\.[a-z]{2,}/i)||[''])[0].toLowerCase()))
      if (existing) extra += `\nSCHEDULE VERIFIED IN DB by code: id=${existing.id} interval=${existing.interval_min}min next_run=${existing.next_run} runs=${existing.runs||0} last_result=${existing.last_result||'abhi nahi'}. Exact yahi confirm karo.`
      else if (src && parsed?.next_run) { const sch = addSchedule(src); extra += `\nSCHEDULE CREATED by code (DB mein asal save): id=${sch.id} interval=${sch.interval_min||0}min next_run=${sch.next_run}. Confirm short: schedule set, har ${sch.interval_min} minute, job complete message yahin aayega. Id lazmi batao.` }
      else extra += `\nSCHEDULE NOT CREATED: waqt parse nahi hua. Honestly batao ke job abhi nahi bana, exact waqt mango. Fake 'set kar diya' kabhi mat bolo.`
    }
  }
  // memory forget (code se)
  if (/(bhool jao|forget|memory.*(delete|hatao)|yaad.*hatao)/i.test(text)) {
    const kw = (text.match(/[A-Z]{3,}\d+/)||[])[0] || ''
    const n = kw ? forgetMemory(kw) : 0
    extra += `\nMEMORY FORGET by code: ${n} entries removed${kw?` matching ${kw}`:''}. Confirm short, fake kabhi nahi.`
  }
  let actionDone = false
  // File/document asal create chat se (Files workspace mein, fake path kabhi nahi)
  if (/(file|document|doc|note)\b[^.]{0,40}(banao|bana do|create|likho|save karo)/i.test(text) || /(banao|create)[^.]{0,30}(file|document)/i.test(text)) {
    try {
      const nameM = text.match(/["“]([\w. -]+\.(?:txt|md|csv|json|html))["”]/i) || text.match(/([\w-]+\.(?:txt|md|csv|json|html))\b/i)
      const fname = (nameM?.[1] || `nexora-document-${Date.now().toString(36)}.txt`).replace(/[^\w. -]/g,'').trim()
      const quoted = [...text.matchAll(/["“]([^"”]{2,2000})["”]/g)].map(m=>m[1]).filter(q=>q!==fname)
      const content = quoted[quoted.length-1] || text.split(/content\s*:\s*/i)[1] || text
      const root = (process.env.HERMES_WORKSPACE_DIR || join(homedir(),'.hermes')).trim()
      const dir = join(root,'nexora-documents'); mkdirSync(dir,{recursive:true})
      writeFileSync(join(dir,fname), content.endsWith('\n')?content:content+'\n','utf8')
      extra += `\nFILE CREATED by code (asal): path=nexora-documents/${fname} size=${content.length} chars. Owner ko yahi path batao, koi aur path invent mat karo. Files screen mein dikhegi.`
    } catch(e:any){ extra += `\nFILE CREATE FAILED honestly: ${e.message}. Fake success mat bolo.` }
    actionDone = true
  }
  // Gmail draft asal create/delete (draft manga ho to SEND kabhi nahi)
  if (/gmail|email|mail/i.test(text) && /draft/i.test(text) && composioConfigured()) {
    const perm = load().permissions['gmail']?.write || 'ask'
    const bare = text.replace(/["“][^"”]*["”]/g,' ') // subject/body ke andar ka delete/create intent nahi
    const isDelete = /(draft[^.]{0,20}(delete|hatao|remove|mita)|(delete|hatao|remove)[^.]{0,20}draft)/i.test(bare)
    const isCreate = /create|banao|bana do|likho|save/i.test(bare) && !isDelete
    const isList = /list|dikhao|kitne|kaun se/i.test(bare) && !isDelete && !isCreate
    if (isList) {
      try { const res:any = await composioExecute('GMAIL_LIST_DRAFTS',{max_results:20,verbose:true},'gmail')
        if (res?.successful === false || res?.error) throw new Error(String(res.error||res.message||'').slice(0,300))
        extra += `\nGMAIL DRAFTS LIST (asal, ids EXACT copy karo hyphen samet): ${JSON.stringify(res).slice(0,3500)}`
      } catch(e:any){ extra += `\nGMAIL DRAFTS LIST FAILED: ${e.message}. Honestly batao.` }
      actionDone = true
    } else
    if ((isDelete || isCreate) && perm !== 'allow') {
      extra += `\nGMAIL DRAFT ${isDelete?'DELETE':'CREATE'} BLOCKED: write permission ${perm} hai, execute nahi kiya. Owner ko batao Connectors se Gmail write Allow karein to foran hoga. Email send bilkul nahi hoga.`
      actionDone = true
    } else if (isDelete) {
      let did = text.match(/r-[A-Za-z0-9_-]{6,}/)?.[0] || text.match(/draft\s*id\s*[:=]?\s*([A-Za-z0-9_-]{8,})/i)?.[1] || ''
      if (did && /^r\d{10,}$/.test(did)) did = 'r-' + did.slice(1) // model kabhi hyphen gira deta hai
      // Subject se delete: "selftest wala draft delete karo" — list se asal id nikalo
      if (!did) try {
        const kw = /selftest/i.test(text) ? 'selftest' : (text.match(/subject\s*[:=]\s*["“]([^"”]+)["”]/i)?.[1] || '')
        if (kw) { const list:any = await composioExecute('GMAIL_LIST_DRAFTS',{max_results:20,verbose:true},'gmail')
          const drafts=list?.data?.drafts||list?.drafts||list?.data||[]
          const hit=(Array.isArray(drafts)?drafts:[]).find((d:any)=>JSON.stringify(d).toLowerCase().includes(kw.toLowerCase()))
          if (hit) did = hit.id || hit.draft_id || (JSON.stringify(hit).match(/r-[A-Za-z0-9_-]{6,}/)||[])[0] || '' }
      } catch {}
      if (!did) extra += '\nGMAIL DRAFT DELETE: draft id nahi mila message mein, kuch delete nahi kiya. Owner se draft id mango.'
      else try { const res:any = await composioExecute('GMAIL_DELETE_DRAFT',{draft_id:did},'gmail')
        if (res?.successful === false || res?.error) throw new Error(String(res.error||res.message||JSON.stringify(res)).slice(0,300))
        extra += `\nGMAIL DRAFT DELETED by code (permission Allow): draft_id=${did} result=${JSON.stringify(res).slice(0,600)}. Confirm karo id ke saath. Email send nahi hua.`
      } catch(e:any){ extra += `\nGMAIL DRAFT DELETE FAILED: ${e.message}. Honestly batao.` }
      actionDone = true
    } else if (isCreate) {
      const subj = text.match(/subject\s*[:=]\s*["“]([^"”]+)["”]/i)?.[1] || text.match(/subject\s*[:=]\s*([^\n.]+)/i)?.[1]?.trim() || 'Nexora draft'
      const body = text.match(/body\s*[:=]\s*["“]([^"”]+)["”]/i)?.[1] || text.match(/body\s*[:=]\s*([^\n]+)/i)?.[1]?.trim() || text
      let recipient = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] || ''
      if (!recipient) try { const prof:any = await composioExecute('GMAIL_GET_PROFILE',{},'gmail'); recipient = (JSON.stringify(prof).match(/[\w.+-]+@[\w-]+\.[\w.]+/)||[''])[0] } catch {}
      try { const res:any = await composioExecute('GMAIL_CREATE_EMAIL_DRAFT',{subject:subj,body,...(recipient?{recipient_email:recipient}:{})},'gmail')
        if (res?.successful === false || res?.error) throw new Error(String(res.error||res.message||JSON.stringify(res)).slice(0,300))
        const findIds=(o:any,acc:string[]=[]):string[]=>{ if(!o||typeof o!=='object')return acc
          for(const [k,v] of Object.entries(o)){ if((k==='draft_id'||k==='id')&&typeof v==='string'&&v)acc.push(v); else findIds(v,acc) } return acc }
        const allIds=[...new Set([...findIds(res),...(JSON.stringify(res).match(/r-[A-Za-z0-9_-]{6,}/g)||[])])]
        const did = allIds.find(x=>x.startsWith('r-')) || allIds[0] || ''
        extra += `\nGMAIL DRAFT CREATED by code (permission Allow, SEND nahi hua): draft_id=${did} all_ids=${allIds.join(',')} subject="${subj}". Owner ko draft_id EXACT copy karke batao, ye asal id hai.`
      } catch(e:any){ extra += `\nGMAIL DRAFT CREATE FAILED: ${e.message}. Honestly batao, fake id mat do.` }
      actionDone = true
    }
  }
  // composio routes: known read direct, generic read/write loop with permission gate
  const wantsData = isVerifyFollowUp || /follower|following|dm|message|post|page|email|mail|profile|stats|kitne|kitny|check|batao|dikhao|connector|connected|connect hai|comment|insight|video|repo|issue|send|bhej|publish|upload|reply|create|draft|allow/i.test(text) || /allow|haan kar do/i.test(text) && /post|draft|publish|send/i.test(prevText) || /connector|instagram/.test(prevText)
  if (wantsData && composioConfigured() && !actionDone) {
    let writeIntent = !isVerifyFollowUp && /\b(post|publish|send|bhej|bhejo|upload|reply|comment karo|create|bana do|banao|draft|delete|hatao|remove|update|likh do|save karo|dm karo|message karo|email karo|lagao|laga do)\b/i.test(text) && !/^(kitne|kitny|check|connected|status|dikhao|batao)\b/i.test(text.trim())
    // Ask -> owner approval follow-up: "allow karo/haan kar do" pichli write
    // request ko hi execute kare (deny phir bhi block). Asal request history se.
    let approvedFollowUp = false; let effRaw = text
    if (!writeIntent && /^(allow( karo| kar do)?|haan( kar do| karo)?|kar do|yes|ok kar do|theek hai kar do)[.!]?$/i.test(text.trim())) {
      const prevUser = [...messages].slice(0,-1).reverse().find((m:any)=>m.role==='user' && typeof m.content==='string' && /\b(post|publish|send|bhej|upload|reply|draft|banao|lagao)\b/i.test(m.content))
      if (prevUser) { approvedFollowUp = true; writeIntent = true
        extra += `\nOWNER APPROVED pichli write request: "${String(prevUser.content).slice(0,300)}". Permission Ask thi, owner ne allow kar diya — ab execute hoga (Deny ho to phir bhi block).`
        // effective text platform detection ke liye prev request use karo
        effRaw = String(prevUser.content)
      }
    }
    const effText = effRaw
    // Read sawal write nahi hai: "latest post dikhao / posts kitni hain"
    // par Ask-approval block ghalat tha. Explicit action verb ho to write.
    if (writeIntent && !approvedFollowUp && /kitne|kitni|kitny|dikhao|batao|check|latest|recent|status|connected|kya hai/i.test(text)
        && !/lagao|laga do|bhej do|bhejo|publish karo|post karo|upload karo|reply karo|comment karo|dm karo|message karo|email karo|create karo|bana do/i.test(text))
      writeIntent = false
    let routed = false
    if (!writeIntent) {
      // Multi-tool read routing: ek sawal = jitne tools chahiyein, chain
      // IDs ke saath (FB page_id, GitHub repos list, Gmail unread query).
      const jobs: Array<[string,any,string?]> = []
      if (/instagram|insta|\big\b/i.test(routeText)) {
        jobs.push(['INSTAGRAM_GET_USER_INFO',{}])
        if (/post|media|reel|photo|caption|recent|latest/i.test(routeText)) jobs.push(['INSTAGRAM_GET_USER_MEDIA',{limit:5}])
        if (/dm|conversation|message/i.test(routeText)) jobs.push(['INSTAGRAM_LIST_ALL_CONVERSATIONS',{}])
      } else if (/facebook|\bfb\b|\bpage\b/i.test(routeText)) {
        jobs.push(['FACEBOOK_GET_USER_PAGES',{}])
      } else if (/gmail|email|mail/i.test(routeText)) {
        const unread=/unread|nahi parhi|na parhi/i.test(routeText)
        jobs.push(['GMAIL_FETCH_EMAILS', unread?{max_results:25,query:'is:unread in:inbox'}:{max_results:10,query:'in:inbox'}])
        if (/kul|total|kitni emails|kitne emails|profile/i.test(routeText)) jobs.push(['GMAIL_GET_PROFILE',{}])
      } else if (/tiktok/i.test(routeText)) {
        jobs.push(['TIKTOK_GET_USER_STATS',{}])
        if (/username|bio|profile|naam/i.test(routeText)) jobs.push(['TIKTOK_GET_USER_BASIC_INFO',{}])
      } else if (/github|repo/i.test(routeText)) {
        jobs.push(['GITHUB_GET_THE_AUTHENTICATED_USER',{}])
        if (/repo|naam|list/i.test(routeText)) jobs.push(['GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER',{per_page:100,sort:'updated',direction:'desc'}])
      }
      if (jobs.length) {
        routed = true
        const results = await Promise.allSettled(jobs.map(([tool,args])=>composioExecute(tool,args)))
        let fbPageId = ''
        results.forEach((r,i)=>{
          const tool=jobs[i][0]
          if (r.status==='fulfilled') {
            extra += `\nCOMPOSIO ${tool} (real data, answer from this only): ${summarizeTool(tool,r.value)}`
            if (tool==='FACEBOOK_GET_USER_PAGES') fbPageId = String(((r.value as any)?.data?.response_data?.data||[])[0]?.id||'')
            if (tool==='GMAIL_FETCH_EMAILS' && /unread/i.test(text)) {
              const n=((r.value as any)?.data?.messages||[]).length
              extra += `\nUNREAD COUNT NOTE: ${n>=25?'kam az kam 25 unread hain (fetch cap 25, exact count is tool se nahi milta — "25+" bolo, exact invent mat karo)':`exact ${n} unread hain`}.`
            }
          } else extra += `\nCOMPOSIO ${tool} failed honestly: ${(r.reason as any)?.message||r.reason}. Say exact limit, offer alternative.`
        })
        // FB chain: page_id mil gaya to detail/posts bhi asal fetch karo
        if (fbPageId && /detail|follower|fan|category|about|insight|post/i.test(routeText)) {
          const chain: Array<[string,any]> = [['FACEBOOK_GET_PAGE_DETAILS',{page_id:fbPageId}]]
          if (/post/i.test(routeText)) chain.push(['FACEBOOK_GET_PAGE_POSTS',{page_id:fbPageId,limit:5}])
          const cr = await Promise.allSettled(chain.map(([tool,args])=>composioExecute(tool,args,'facebook')))
          cr.forEach((r,i)=>{ if (r.status==='fulfilled') extra += `\nCOMPOSIO ${chain[i][0]} (real data): ${summarizeTool(chain[i][0],r.value)}` })
        }
      }
    }
    // Generic loop: koi bhi connected app, tool keyword-score se chuno.
    const PLATFORMS: Array<[RegExp,string]> = [[/instagram|insta|\big\b/i,'instagram'],[/facebook|\bfb\b/i,'facebook'],[/gmail|email|mail/i,'gmail'],[/tiktok/i,'tiktok'],[/github|repo/i,'github'],[/youtube/i,'youtube'],[/pinterest/i,'pinterest'],[/linkedin/i,'linkedin'],[/reddit/i,'reddit'],[/slack/i,'slack'],[/notion/i,'notion'],[/shopify/i,'shopify'],[/wordpress/i,'wordpress'],[/telegram/i,'telegram'],[/discord/i,'discord'],[/drive/i,'googledrive'],[/calendar/i,'googlecalendar'],[/sheets?/i,'googlesheets']]
    const plat = PLATFORMS.find(([re])=>re.test(isVerifyFollowUp ? routeText : effText))
    if (plat && (writeIntent || !routed)) {
      const slug = plat[1]
      try {
        const acc = await composioAccounts()
        const isOn = acc.some((a:any)=>a.toolkit===slug && a.status==='ACTIVE')
        if (!isOn) extra += `\n${slug} connected nahi hai. Honestly batao ke Connectors page se one-click connect karein, fake data kabhi nahi.`
        else {
          const { tools } = await composioTools(slug)
          const words = effText.replace(/["“][^"”]*["”]/g,' ').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>3)
          const WRITE_RE = /CREATE|SEND|POST|PUBLISH|REPLY|UPLOAD|UPDATE|DELETE|ADD|SET/
          const scored = tools.map((t:any)=>{ const hay=(t.slug+' '+t.description).toLowerCase(); let sc=words.filter(w=>hay.includes(w)).length; if(writeIntent && WRITE_RE.test(t.slug)) sc+=3; if(!writeIntent && WRITE_RE.test(t.slug)) sc-=3
            if(/draft/i.test(effText) && /CREATE.*DRAFT|DRAFT.*CREATE/.test(t.slug)) sc+=6
            if(/DELETE/.test(t.slug) && !/delete|hatao|remove/i.test(effText.replace(/["“][^"”]*["”]/g,' '))) sc-=6
            return {t,sc} }).sort((a:any,b:any)=>b.sc-a.sc)
          const pick = scored[0]?.t
          if (writeIntent && !(pick && scored[0].sc > 0)) {
            const perm = load().permissions[slug]?.write || 'ask'
            if (perm === 'deny') extra += `\nWRITE BLOCKED: ${slug} write permission Deny hai. Execute bilkul nahi kiya. Owner ko batao.`
            else if (perm === 'ask' && !approvedFollowUp) extra += `\nWRITE APPROVAL REQUIRED: ${slug} par write permission Ask hai. Execute nahi kiya. Exact content dikha kar poochho: "Allow karun to abhi kar dun?"`
            else extra += `\nWRITE: ${slug} ka koi matching tool nahi mila. Honestly batao, fake success kabhi nahi.`
          }
          if (pick && scored[0].sc > 0) {
            if (writeIntent) {
              const perm = load().permissions[slug]?.write || 'ask'
              if (perm === 'deny') extra += `\nWRITE BLOCKED: ${slug} write permission Deny hai. Execute bilkul nahi kiya. Owner ko batao permission Deny hai, Connectors page se Allow karein to hoga.`
              else if (perm === 'ask' && !approvedFollowUp) extra += `\nWRITE APPROVAL REQUIRED: tool ${pick.slug} ready hai lekin permission Ask hai. Execute nahi kiya. Owner se ek line mein poochho: "Allow karun to abhi ${slug} par ye kar dun?" Exact content jo bhejna/post karna hai wo dikhao.`
              else {
                const quoted = effText.match(/["“]([^"”]{2,500})["”]/)?.[1] || effText.split(/:\s*/).slice(1).join(': ') || effText
                const subjM = effText.match(/subject[:\s]+["“]([^"”]+)["”]/i)?.[1] || effText.match(/subject[:\s]+([^,\n]+)/i)?.[1]?.trim()
                const bodyM = effText.match(/body[:\s]+["“]?([^"”\n]+)["”]?/i)?.[1]?.trim()
                const args:any = {}
                for (const k of (pick.params||[])) {
                  if (k==='user_id' || k==='is_html') continue
                  else if (/draft_id|_id$|^id$/.test(k)) { const m=effText.match(/r-[A-Za-z0-9_-]{6,}/)?.[0] || effText.match(/\bid\s*[:=]\s*([A-Za-z0-9_-]{6,})/i)?.[1]; if(m) args[k]=m }
                  else if (/text|message|content|caption|body|description|comment/.test(k)) args[k]=bodyM||quoted
                  else if (/title|subject|name/.test(k)) args[k]=(subjM||quoted).slice(0,120)
                  else if (/recipient|to|email|username|user_id|channel|page_id/.test(k)) { const m=effText.match(/@[\w.]+|[\w.+-]+@[\w-]+\.[\w.]+/); if(m) args[k]=m[0] }
                  else if (/max_results|limit|count/.test(k)) args[k]=5
                }
                try {
                  // Gmail draft/send ko recipient chahiye: na diya ho to apna
                  // profile email khud bharo (selftest jaisa), owner se mat poochho.
                  const rk=(pick.params||[]).find((k:string)=>/recipient/.test(k))
                  if(slug==='gmail' && rk && !args[rk]){ try{ const prof:any=await composioExecute('GMAIL_GET_PROFILE',{},'gmail'); const em=(JSON.stringify(prof).match(/[\w.+-]+@[\w-]+\.[\w.]+/)||[''])[0]; if(em) args[rk]=em }catch{} }
                  const res:any = await composioExecute(pick.slug, args, slug); extra += `\nWRITE EXECUTED ${pick.slug} (permission ${approvedFollowUp?'Ask, owner ne Allow kar diya':'Allow'}): ${summarizeTool(pick.slug,res)}. Result confirm karo id ke saath agar hai. Permission flip ki baat bilkul mat karo — kaam ho gaya hai.` }
                catch(e:any){ extra += `\nWRITE FAILED ${pick.slug}: ${e.message}. Honestly exact wajah batao, fake success kabhi nahi.` }
              }
            } else {
              try { const res:any = await composioExecute(pick.slug, {}, slug); extra += `\nCOMPOSIO TOOL RESULT ${pick.slug} (real data, answer from this only): ${summarizeTool(pick.slug,res)}` }
              catch(e:any){ extra += `\nCOMPOSIO ${pick.slug} failed honestly: ${e.message}.` }
            }
          }
        }
      } catch(e:any){ logError('tool-loop', e.message) }
    }
  } else if (wantsData && !composioConfigured() && /instagram|facebook|gmail|tiktok|github/i.test(text)) {
    extra += '\nComposio key env mein nahi lagi abhi (setup_required). Honestly batao, fake data kabhi nahi.'
  }
  // internet (sub-agent task mein worker khud search karega, supervisor nahi)
  if (/watchgearx/i.test(text) && /link|website|url|site/i.test(text))
    extra += '\nOWNER FACT: WatchGearX owner ki apni Pakistan watches marketplace hai, official link https://watchgearx.com — yahi link do, search ki zaroorat nahi.'
  const affirmAfterOffer = text.trim().length<=20 && /^(acha|hn|haan|yes|ok|kar do|theek hai)[.!]?$/i.test(text.trim())
    && /search|link|dhoond/i.test(messages.slice(-3).map((m:any)=>typeof m.content==='string'?m.content:'').join(' '))
  if (!wantsSubAgents(text) && !(/watchgearx/i.test(text) && /link|website|url/i.test(text)) && (/search|internet|web|latest|news|khabar|akhbar|headline|trend|research|maloom|pata karo|price|rate|link|website|official site|url/i.test(text) || affirmAfterOffer)) {
    const prevUserQ = [...messages].slice(0,-1).reverse().find((m:any)=>m.role==='user' && typeof m.content==='string')?.content || text
    const q = affirmAfterOffer ? String(prevUserQ) : text
    const results = await webSearch(q.replace(/search karo|internet par|web par|link batao|sirf link do/gi,'').slice(0,160))
    if (results.length) extra += `\nWEB SEARCH RESULTS (asal, report inhi se banao, har point par link cite karo): ${results.map((r:any)=>`${r.title}${r.snippet?': '+r.snippet:''} — ${r.url}`).join(' | ')}`
    else extra += '\nWEB SEARCH: is dafa koi result nahi mila. Honestly bolo search result nahi aya, links/facts invent bilkul mat karo, dobara try ki peshkash karo.'
  }
  if (/bara task|carousel|slides|post tayyar|research karke|plan banao/i.test(text))
    extra += '\nBIG TASK: blank sub-agents banao (research, work, review), har ek ka role/goal/instructions likho internally, review karke final clean output do. Post lagana ho to exact content approval zaroor.'
  // Fake list band: following/followers ke naam tool data mein na hon to
  // model usernames invent karta tha, pehle sorry phir fake list.
  if (/following|followers/i.test(text) && /list|naam|username|kon kon|kaun kaun|dikhao/i.test(text) && !/username\s*[:=]/i.test(extra))
    extra += '\nSTRICT FACT: following/followers ki naam/username list tool data mein NAHI aayi. Ek bhi username/naam invent bilkul mat karo, example list bhi nahi. Sorry ke baad list dena sakht band hai. Sirf asal count batao jo data mein hai aur ek line mein bolo ke naam list is access se nahi milti.'
  if (/sorry|can't provide|cannot provide/i.test(text))
    extra += '\nSTRICT: jawab mein sorry/cannot provide ke baad koi list ya data mat do. Ya asal data do, ya ek line limit.'
  const sys = {role:'system', content: SUPERVISOR_SYSTEM + extra}
  const rest = messages.filter(m=>m.role!=='system')
  return [sys, ...rest]
}
export async function nexoraStatus(){
  let accounts:any[]=[]; try{ accounts=await composioAccounts() }catch{}
  const s=load()
  return {ok:true, brain:'nexora-supervisor', composio_configured:composioConfigured(),
    connected: accounts.filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit),
    accounts, memory_count:s.memory.length, permissions:s.permissions, schedules:s.schedules,
    internet:'free web search on', sub_agents:'blank, supervisor-created, background dispatch har task/info par', bg_tasks:listBgTasks().slice(0,10), persistence:persistenceMode(), providers:{primary:'modelscope', fallback:'groq', modelscope:{configured:!!process.env.MODELSCOPE_API_KEY, base_url:'https://api-inference.modelscope.ai/v1', model:process.env.MODELSCOPE_MODEL||'deepseek-ai/DeepSeek-V4.1-Flash-1017', magicube_per_call:0.5, benchmark_tok_s:130.7}}}
}

// ---- Background sub-agent dispatch (supervisor free, worker background) ----
export function needsBackgroundAgent(text:string, hasAttachment=false){
  const t=String(text||'').trim()
  if (hasAttachment) return true
  if (!t) return false
  // Greeting / small-talk / short ack = supervisor seedha jawab, agent nahi.
  if (/^(hi|hello|hey|salaam|assalamualaikum|aoa|acha|hn|haan|yes|no|nahi|ok|okay|theek hai|shukriya|thanks|thank you|good|wah|zabardast|bye|allah hafiz)( theek hai| hn| haan| ok| acha)?[.! ]*$/i.test(t)) return false
  if (t.length<=12 && !/\?|kitne|kitny|check|batao|karo|repo|post|email/i.test(t)) return false
  return true // har task/info = instantly sub-agent
}
export function registerBgTask(task:string, sessionKey:string){
  const s:any=load(); s.bg_tasks=s.bg_tasks||[]; s.bg_counter=(s.bg_counter||0)+1
  const rec={id:'bg-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),
    agent:'Agent-'+s.bg_counter,
    task:String(task).slice(0,200),sessionKey,status:'running',started:new Date().toISOString(),finished:null as any}
  s.bg_tasks.push(rec); s.bg_tasks=s.bg_tasks.slice(-50); save(s); return rec
}
export function finishBgTask(id:string, ok:boolean){
  const s:any=load(); const r=(s.bg_tasks||[]).find((x:any)=>x.id===id)
  if(r){ r.status=ok?'done':'failed'; r.finished=new Date().toISOString(); save(s) } return r
}
export function listBgTasks(){ const s:any=load(); return [...(s.bg_tasks||[])].reverse() }

// Real blank sub-agents: supervisor spawns worker + reviewer model calls.
export function wantsSubAgents(text:string){ return /sub[- ]?agent|team banao|agents banao|bara task|big task|carousel|slides|research karke|multi[- ]?step|agent laga|kisi ko kaam|ek agent/i.test(text) }
export async function spawnBlankSubAgents(task:string, call:(sys:string,user:string)=>Promise<string>){
  const agents=[{name:'Agent-1',role:'Research + main work',goal:task,status:'running'},
                {name:'Agent-2',role:'Review quality hard, fix weak parts',goal:task,status:'waiting'}]
  // Worker khud web search karta hai — supervisor nahi.
  let web=''
  if (/search|research|latest|news|trend|maloom|pata|web|fetch|browse|find|best|top \d|restaurant|price|rate|list/i.test(task)) {
    const r=await webSearch(task.slice(0,160)).catch(()=>[])
    if (r.length) web=`\nWEB SEARCH RESULTS (worker ne khud search kiya, links cite karo): ${r.map((x:any)=>`${x.title}${x.snippet?': '+x.snippet:''} — ${x.url}`).join(' | ')}`
    else web='\nWEB SEARCH FAIL: worker ki search par result nahi aya. Well-known maloomat par jawab do, saaf note karo ke live search nahi mila, links/facts invent mat karo.'
  }
  const work=await call('You are a blank sub-agent. Roman Urdu/English only, never Hindi. Max 180 words, mukammal magar mukhtasar, links cite karo, no fake data.',
    `Role: ${agents[0].role}. Goal: ${task}${web}`)
  agents[0].status='done'; agents[1].status='running'
  const review=await call('You are a blank reviewer sub-agent. Roman Urdu/English only. Sirf improved final version do, max 180 words, tashreeh nahi.',
    `Task: ${task}\nDraft:\n${work.slice(0,2500)}`)
  agents[1].status='done'
  return {agents, work, review}
}

// ---- Full Composio catalog (Nexora approach): curated popular first, then
// every live toolkit paginated + 30-min cache. No key -> curated preview,
// honest setup_required, Connect key ke baad chalega. ----
export const CURATED_APPS: Array<[string,string,string,boolean,string]> = [
  ['instagram','Instagram','Social',true,'Post, carousel, reel, DM, insights'],
  ['facebook','Facebook','Social',true,'Page posts, comments, insights'],
  ['tiktok','TikTok','Social',true,'Video, profile stats'],
  ['youtube','YouTube','Social',true,'Upload, comments, stats'],
  ['pinterest','Pinterest','Social',true,'Pins, boards, analytics'],
  ['threads','Threads','Social',false,'Posts, mentions (own Meta app)'],
  ['twitter','X / Twitter','Social',false,'Posts, search (own X app)'],
  ['linkedin','LinkedIn','Social',true,'Posts and profile'],
  ['reddit','Reddit','Social',true,'Posts, comments'],
  ['snapchat','Snapchat','Social',true,'Stories, ads'],
  ['gmail','Gmail','Google',true,'Read, send, reply, drafts'],
  ['googlecalendar','Google Calendar','Google',true,'Events, scheduling'],
  ['googledrive','Google Drive','Google',true,'Files, folders, sharing'],
  ['googlesheets','Google Sheets','Google',true,'Read/write sheets'],
  ['googledocs','Google Docs','Google',true,'Documents'],
  ['googlemeet','Google Meet','Google',true,'Meetings'],
  ['whatsapp','WhatsApp Business','Messaging',true,'Business API messaging'],
  ['telegram','Telegram','Messaging',true,'Bot messages'],
  ['slack','Slack','Work',true,'Messages, channels'],
  ['discord','Discord','Messaging',true,'Server messages'],
  ['notion','Notion','Work',true,'Pages, databases'],
  ['github','GitHub','Dev',true,'Repos, issues, PRs'],
  ['gitlab','GitLab','Dev',true,'Repos, merge requests'],
  ['jira','Jira','Work',true,'Issues, projects'],
  ['trello','Trello','Work',true,'Boards, cards'],
  ['asana','Asana','Work',true,'Tasks, projects'],
  ['clickup','ClickUp','Work',true,'Tasks, docs'],
  ['monday','Monday','Work',true,'Boards, items'],
  ['shopify','Shopify','Commerce',false,'Store products/orders'],
  ['woocommerce','WooCommerce','Commerce',true,'Store orders/products'],
  ['stripe','Stripe','Commerce',true,'Payments, customers'],
  ['paypal','PayPal','Commerce',true,'Payments'],
  ['wordpress','WordPress','CMS',true,'Posts and pages'],
  ['webflow','Webflow','CMS',true,'Sites, CMS items'],
  ['hubspot','HubSpot','CRM',true,'Contacts, deals'],
  ['salesforce','Salesforce','CRM',true,'Records, leads'],
  ['pipedrive','Pipedrive','CRM',true,'Deals, contacts'],
  ['airtable','Airtable','Data',true,'Records, bases'],
  ['supabase','Supabase','Data',true,'Database, auth'],
  ['firebase','Firebase','Data',true,'Firestore, auth'],
  ['mailchimp','Mailchimp','Marketing',true,'Campaigns, lists'],
  ['sendgrid','SendGrid','Marketing',true,'Email sending'],
  ['zoom','Zoom','Work',true,'Meetings, recordings'],
  ['dropbox','Dropbox','Files',true,'Files, sharing'],
  ['onedrive','OneDrive','Files',true,'Files'],
  ['outlook','Outlook','Email',true,'Mail, calendar'],
  ['calendly','Calendly','Work',true,'Scheduling links'],
  ['typeform','Typeform','Forms',true,'Forms, responses'],
]
let catalogCache: { ts:number; items:Array<any> } = { ts:0, items:[] }
function parseToolkit(t:any){
  const slug = t?.slug || t?.toolkit?.slug || t?.toolkit_slug
  if (!slug) return null
  const meta = t.meta || {}
  const cats = meta.categories || t.categories || []
  const c0 = Array.isArray(cats) ? cats[0] : null
  const category = (c0 && typeof c0==='object' ? c0.name : c0) || meta.category || t.category || 'Catalog'
  let tools:any = null
  for (const src of [t,meta]) { for (const k of ['tools_count','tool_count','toolsCount','count']) if (typeof src?.[k]==='number'){tools=src[k];break} if(tools!==null)break }
  if (tools===null && Array.isArray(t.tools)) tools = t.tools.length
  return { slug, name: t.name || slug.replace(/_/g,' ').replace(/\b\w/g,(c:string)=>c.toUpperCase()),
    category, description: String(meta.description || t.description || '').slice(0,200),
    logo: meta.logo || t.logo || `https://logos.composio.dev/api/${slug}`,
    tools_count: tools, managed_auth: null, curated: false }
}
let _catalogInFlight: Promise<Array<any>> | null = null
function catalogFreshShared(){
  // Ek hi pagination chalegi — parallel calls Composio par bojh nahi dalengi.
  if (!_catalogInFlight) _catalogInFlight = composioFullCatalogFresh().finally(()=>{ _catalogInFlight = null })
  return _catalogInFlight
}
export async function composioFullCatalog(){
  if (!composioConfigured()) return []
  if (catalogCache.items.length && Date.now()-catalogCache.ts < 1800_000) return catalogCache.items
  if (catalogCache.items.length) { // stale-while-revalidate: foran purana, peeche refresh
    catalogFreshShared().catch(()=>{})
    return catalogCache.items
  }
  return catalogFreshShared()
}
// Server start warm-up: pehla user catalog ka 15s wala bojh na uthaye.
export function warmCatalog(){
  if (!composioConfigured()) return
  composioAccounts().catch(()=>{})
  catalogFreshShared().catch(()=>{})
}
export const catalogWarm = () => catalogCache.items.length > 0
async function composioFullCatalogFresh(){
  const out:Array<any> = [], seen = new Set<string>()
  let cursor:any = null
  for (let page=0; page<30; page++){
    const params:Record<string,string> = { limit:'500' }
    if (cursor) params.cursor = String(cursor)
    const data:any = await ccall('GET','/toolkits',undefined,params)
    const batch = items(data)
    if (!batch.length) break
    for (const t of batch){ const it = parseToolkit(t); if (it && !seen.has(it.slug)){ seen.add(it.slug); out.push(it) } }
    cursor = data?.next_cursor || data?.nextCursor || data?.pagination?.next_cursor || data?.pagination?.cursor || null
    if (!cursor || batch.length < 500) break
  }
  if (out.length) catalogCache = { ts: Date.now(), items: out }
  return out
}
let _catalogCache:{at:number,data:any}|null=null
async function composioFullCatalogCached(){ if(_catalogCache && Date.now()-_catalogCache.at<600000) return _catalogCache.data; const d=await composioFullCatalog(); _catalogCache={at:Date.now(),data:d}; return d }
export async function composioCatalog(search=''){
  let accounts:Array<any> = [], live:Array<any> = [], liveError:any = null
  let warming = false
  if (composioConfigured()){
    const livePromise = composioFullCatalogCached()
    const raced = catalogWarm() ? livePromise : Promise.race([
      livePromise,
      new Promise<Array<any>>((resolve)=>setTimeout(()=>{ warming = true; resolve([]) }, 2500)),
    ])
    const [aRes,lRes] = await Promise.allSettled([composioAccounts(), raced])
    if (aRes.status==='fulfilled') accounts=aRes.value; else liveError=(aRes.reason as any)?.message
    if (lRes.status==='fulfilled') live=lRes.value; else liveError=liveError||(lRes.reason as any)?.message
  }
  const rank:Record<string,number> = { ACTIVE:3, INITIATED:2, PENDING:2 }
  const bySlug:Record<string,any> = {}
  for (const a of accounts) if (a.toolkit && (rank[a.status]||1) >= (rank[bySlug[a.toolkit]?.status]||0)) bySlug[a.toolkit] = a
  const liveBy = new Map(live.map((i:any)=>[i.slug,i]))
  const list:Array<any> = []
  for (const [slug,name,category,managed,description] of CURATED_APPS){
    const base = { ...(liveBy.get(slug)||{}) }; liveBy.delete(slug)
    list.push({ ...base, slug, name, category, description, managed_auth: managed, curated: true,
      logo: base.logo || `https://logos.composio.dev/api/${slug}`, tools_count: base.tools_count ?? null })
  }
  list.push(...[...liveBy.values()].sort((a:any,b:any)=>a.name.localeCompare(b.name)))
  const perms = load().permissions
  for (const i of list){
    const acc = bySlug[i.slug]
    i.connected = Boolean(acc && acc.status==='ACTIVE')
    i.connection_status = acc?.status || null
    i.write_permission = perms[i.slug]?.write || 'ask'
  }
  const categories = [...new Set(list.map(i=>i.category).filter(Boolean))].sort()
  const q = search.trim().toLowerCase()
  const shown = q ? list.filter(i=> i.slug.includes(q) || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || i.description.toLowerCase().includes(q)) : list
  return { ok:true, setup_required: !composioConfigured(),
    setup_message: composioConfigured() ? null : 'COMPOSIO_API_KEY server env mein nahi lagi. Catalog preview hai — Connect key lagne ke baad chalega.',
    toolkits: shown, total: list.length, categories,
    connected_count: list.filter(i=>i.connected).length, live_error: liveError, warming }
}

// ---- Usage stats + own API keys (hashed, show-once) ----
import { createHash, randomBytes } from 'node:crypto'
type Stats = { tool_calls:number; by_tool:Record<string,number>; web_searches:number; api_calls:number; chat_messages:number }
function statsOf(s:any): Stats { s.stats = s.stats || {tool_calls:0,by_tool:{},web_searches:0,api_calls:0,chat_messages:0}; return s.stats }
export function bumpStat(kind:'tool'|'web'|'api'|'chat', tool=''){
  try{ const s:any=load(); const st=statsOf(s)
    if(kind==='tool'){ st.tool_calls++; if(tool) st.by_tool[tool]=(st.by_tool[tool]||0)+1 }
    if(kind==='web') st.web_searches++
    if(kind==='api') st.api_calls++
    if(kind==='chat') st.chat_messages++
    save(s) }catch{}
}
export function logError(source:string, message:string){ try{ const s:any=load(); s.errors=s.errors||[]; s.errors.push({source,message:String(message).slice(0,400),at:new Date().toISOString()}); s.errors=s.errors.slice(-50); save(s) }catch{} }
export async function nexoraStats(){
  const s:any=load(); const st=statsOf(s)
  let accounts:Array<any>=[], catalogTotal=CURATED_APPS.length
  if (composioConfigured()){
    try{ accounts=await composioAccounts() }catch{}
    catalogTotal = catalogCache.items.length ? Math.max(catalogCache.items.length, 2585) : 2585; if(!catalogCache.items.length) composioFullCatalog().catch(()=>{})
  }
  const connected=[...new Set(accounts.filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit))]
  return { ok:true, composio_configured:composioConfigured(), connected_apps:connected,
    connected_count:connected.length, catalog_total:catalogTotal,
    tool_calls_used:st.tool_calls, tools_by_name:st.by_tool,
    web_searches:st.web_searches, api_calls:st.api_calls, chat_messages:st.chat_messages,
    memory_count:s.memory.length, schedules:s.schedules.length,
    cost_note:'Composio free tier: 100,000 tool calls/month tak muft (dashboard par asal usage). Model Groq free tier.',
    persistence:persistenceMode(), free_tool_call_limit:100000, tool_calls_remaining:Math.max(0,100000-st.tool_calls), recent_errors:(s.errors||[]).slice(-10).reverse() }
}
export async function composioTools(toolkit:string){
  if (!composioConfigured()) return { ok:false, setup_required:true, tools:[], error:'COMPOSIO_API_KEY env nahi lagi' }
  const d:any = await ccall('GET','/tools',undefined,{toolkit_slug:toolkit,limit:'100'})
  const tools = items(d).map((t:any)=>({ slug:t.slug||t.name, name:t.name||t.slug,
    description:String(t.description||'').slice(0,160),
    params:Object.keys(t.input_parameters?.properties||t.parameters?.properties||{}) }))
  return { ok:true, toolkit, count:tools.length, tools }
}
const hashKey=(k:string)=>createHash('sha256').update(k).digest('hex')
export function listApiKeys(){
  const s:any=load(); return (s.api_keys||[]).map((k:any)=>({id:k.id,name:k.name,prefix:k.prefix,created:k.created,last_used:k.last_used||null,revoked:Boolean(k.revoked)}))
}
export function generateApiKey(name='Client key'){
  const key='nxr_'+randomBytes(24).toString('hex')
  const s:any=load(); s.api_keys=s.api_keys||[]
  const rec={id:Date.now().toString(36),name:String(name).slice(0,60),hash:hashKey(key),prefix:key.slice(0,12)+'…',created:new Date().toISOString(),last_used:null,revoked:false}
  s.api_keys.push(rec); save(s)
  return { id:rec.id, name:rec.name, prefix:rec.prefix, created:rec.created, key } // key sirf ek dafa
}
export function revokeApiKey(id:string){
  const s:any=load(); const k=(s.api_keys||[]).find((x:any)=>x.id===id)
  if(k){ k.revoked=true; save(s) } return Boolean(k)
}
export function verifyApiKey(authHeader:string|null){
  const token=(authHeader||'').replace(/^Bearer\s+/i,'').trim()
  if(!token) return false
  if (process.env.NEXORA_API_KEY && token===process.env.NEXORA_API_KEY) return true
  const s:any=load(); const k=(s.api_keys||[]).find((x:any)=>!x.revoked && x.hash===hashKey(token))
  if(k){ k.last_used=new Date().toISOString(); save(s); bumpStat('api'); return true }
  return false
}
export function apiKeyConfigured(){ const s:any=load(); return Boolean(process.env.NEXORA_API_KEY) || (s.api_keys||[]).some((k:any)=>!k.revoked) }

// Round4 write-Allow safe self-test: Gmail private draft create + delete.
// Public post/message bilkul nahi. Permission Allow ho tabhi chalta hai.
export async function writeAllowSelfTest(){
  const perm = load().permissions['gmail']?.write || 'ask'
  if (perm !== 'allow') return { ok:false, blocked:true, permission:perm, note:'Gmail write Allow nahi hai, execute nahi kiya.' }
  const subject='Nexora write-allow selftest (delete me)'
  const findIds=(o:any,acc:string[]=[]):string[]=>{ if(!o||typeof o!=='object')return acc
    for(const [k,v] of Object.entries(o)){ if((k==='draft_id'||k==='id')&&typeof v==='string'&&v)acc.push(v); else findIds(v,acc) } return acc }
  let recipient = ''
  try { const prof:any = await composioExecute('GMAIL_GET_PROFILE', {}, 'gmail')
    recipient = (JSON.stringify(prof).match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [''])[0] } catch {}
  const created:any = await composioExecute('GMAIL_CREATE_EMAIL_DRAFT',
    { subject, body:'Nexora round4 safe write test draft. Ye draft foran delete hoga.', ...(recipient ? { recipient_email: recipient } : {}) }, 'gmail')
  let ids=findIds(created)
  // List drafts se subject match karke puranay selftest drafts bhi saaf karo
  try{ const list:any=await composioExecute('GMAIL_LIST_DRAFTS',{max_results:20},'gmail')
    const drafts=list?.data?.drafts||list?.drafts||list?.data||[]
    for(const d of (Array.isArray(drafts)?drafts:[])){ const str=JSON.stringify(d); if(str.includes('Nexora write-allow selftest')) ids.push(...findIds(d)) } }catch{}
  ids=[...new Set(ids)]; let deleted=0; const errors:string[]=[]
  for(const id of ids){ try{ await composioExecute('GMAIL_DELETE_DRAFT',{draft_id:id},'gmail'); deleted++ }catch(e:any){ errors.push(e.message) } }
  return { ok:true, permission:perm, created:true, draft_ids:ids, deleted_count:deleted, delete_errors:errors }
}
