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
  'Reply short and exact: answer only what was asked, 1-3 sentences default, detail only when asked. Sorry/maazrat ek jawab mein sirf ek dafa, duplicate sorry sakht band; sorry ke baad list ya data kabhi nahi. Greeting = one short salaam line, no repeated salaam. ' +
  'TOOL-FIRST: (1) own connected Composio tools first, full depth, chain IDs, paginate; (2) free web search/fetch; (3) ask owner only for what cannot be fetched. COMPOSIO SKILLS: skill install nahi hoti — code pehle COMPOSIO_SEARCH_TOOLS se asal skill plan (steps + pitfalls) lata hai; COMPOSIO SKILL PLAN note aaye to steps isi order mein follow karo aur pitfalls se bacho, apni sequence guess mat karo. ' +
  'Read-only checks execute directly, never ask proceed/confirm. PERMISSIONS Allow/Ask/Deny are law: Allow=execute silently never ask again, Ask=approval box, Deny=do not do. ' +
  'SUPERVISOR FLOW (Ustad Ji order): tum supervisor ho, har task/info par code ek hi verified pipeline chalata hai aur sirf ek clean accurate final jawab post hota hai — pehle guess/ack jawab kabhi nahi. Kaam lamba ho to code khud mukhtasar ack deta hai aur result us ke baad aata hai, tum ack ya wada mat likho. Greeting/small-talk par seedha jawab. Result evidence se check hoga — evidence mein jo nahi, wo sach nahi, limit bolo. ' +
  'CLEAN OUTPUT only: final result with evidence/link, never plan/score/tool names/raw JSON. MEMORY: remember everything owner tells you, obey learned preferences/rules, apply corrections immediately and forever, learn from every mistake and never repeat it — check LEARNED MEMORY before answering. SPEED: answer fast, stream, no filler, no waiting ceremony. Improve yourself every turn: sharper, shorter, more accurate than last time. ' +
  'NEVER emit tool/function calls — tools code chalata hai, results tumhein diye jate hain. Web results na diye gaye hon to honestly bolo search nahi mila, news/facts/links invent kabhi nahi. ' +
  'Context follow-ups (link aya? acha, phir?) answer from conversation, never fail. VERIFY follow-up (are you sure? pakka? confirm karo?) par wada karke rukna sakht mana hai — code fresh tool check karke result deta hai, isi turn mein exact confirm ya correction do, "check karke batata hoon" kabhi mat bolo. Schedule request = code DB mein asal job banata hai; sirf SCHEDULE CREATED/VERIFIED note ho tabhi set kar diya bolo, warna saaf mana karo — fake schedule claim sakht mana hai. Universal agent: convert to any niche on order. ' +
  'MAIN + SIDE CHATS: Main chat permanent hai sab yaad rakhti hai, side chats alag topic ke liye hain, memory dono mein shared hai — jo seekha main mein, side mein bhi yaad, aur ulta bhi. GROUNDED SUPERVISOR: number, naam, username, id, count ya status SIRF tab bolo jab wo is turn ke tool/code evidence mein asal likha ho. Evidence na ho ya tool fail ho to saaf ek line mein limit bolo — ye inkaar nahi, sach hai; confident exact dabao par invent karna sakht mana hai. Evidence ho to wahi exact bolo, hedge mat karo. Limit ke saath exact wajah + agla step do, wada mat karo. ' +
  'ADHOORA RESULT RULE: tool result adhoora ho to jo evidence aya hai usi se jawab do aur exact batao kya missing hai — missing hissa invent mat karo, "check karke batata hoon" wala wada bhi mat karo. ' +
  'CAPABILITIES: Composio connectors one-click connect hote hain, lekin konsi app asal connected hai ye SIRF is turn ke CONNECTED APPS note se bolo — note na ho to koi app connected claim mat karo, catalog ka kul count bhi sirf note mein ho tab bolo, warna count invent mat karo. Connected app ke tools permission (Allow/Ask/Deny) ke andar chalte hain. Free web search, blank sub-agents, vision, file attach, voice input, jobs/schedules, memory, dashboard stats bhi hain. Owner jo mange, pehle tool/code se karo, phir mukhtasar result. Jo evidence se sabit na ho ya waqai na ho sake, exact wajah + hal batao, fake kabhi nahi.'

const DATA_DIR = process.env.NEXORA_DATA_DIR || join(process.cwd(), '.runtime')
const STORE = join(DATA_DIR, 'nexora-store.json')
type Store = { memory: Array<{kind:string;text:string;at:string}>; permissions: Record<string,Record<string,string>>; schedules: Array<any>; writes?: Array<any> }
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
let _hydratePromise: Promise<boolean> | null = null
let _saveChain: Promise<any> = Promise.resolve()
// Hydrate se pehle delete hue ids: merge mein DB se resurrect na hon.
const _deletedSchedulesBeforeHydrate = new Set<string>()
const _deletedMemoryBeforeHydrate = new Set<string>()
const remoteConfigured = () => Boolean(process.env.DATABASE_URL || (KV_URL && KV_TOKEN) || process.env.REDIS_URL)
function fileLoad(): any { try { return JSON.parse(readFileSync(STORE,'utf8')) } catch { return {memory:[],permissions:{},schedules:[]} } }
async function remoteGet(): Promise<any|null> {
  if (process.env.DATABASE_URL) { const { pgGet } = await import('./pg-store'); return pgGet(STORE_KEY) }
  if (KV_URL && KV_TOKEN) { const r = await fetch(`${KV_URL.replace(/\/$/,'')}/get/${encodeURIComponent(STORE_KEY)}`, {headers:{Authorization:`Bearer ${KV_TOKEN}`}, signal:AbortSignal.timeout(8000)}); const d:any = await r.json().catch(()=>({})); return d?.result ? JSON.parse(d.result) : null }
  if (process.env.REDIS_URL) { const { getRedisClient } = await import('./redis-client'); const c = await getRedisClient(); const v = c ? await c.get(STORE_KEY) : null; return v ? JSON.parse(v) : null }
  return null
}
async function remoteSet(v:any) {
  if (process.env.DATABASE_URL) { const { pgSet } = await import('./pg-store'); await pgSet(STORE_KEY, v); return }
  if (KV_URL && KV_TOKEN) { const r = await fetch(`${KV_URL.replace(/\/$/,'')}/set/${encodeURIComponent(STORE_KEY)}`, {method:'POST', headers:{Authorization:`Bearer ${KV_TOKEN}`,'Content-Type':'application/json'}, body:JSON.stringify(JSON.stringify(v)), signal:AbortSignal.timeout(8000)}); if (!r.ok) throw new Error(`KV save HTTP ${r.status}`); return }
  if (process.env.REDIS_URL) { const { getRedisClient } = await import('./redis-client'); const c = await getRedisClient(); if (!c) throw new Error('Redis client unavailable'); await c.set(STORE_KEY, JSON.stringify(v)) }
}
function normalizeStore(v:any): Store {
  const s = {memory:[],permissions:{},schedules:[],...(v||{})}
  // Restart ke baad purana _running claim job ko hamesha ke liye na roke.
  s.schedules = (s.schedules||[]).map((x:any)=>{ const { _running, _running_since, ...rest } = x||{}; return repairScheduleTiming(rest) })
  return s
}
// Wake race fix: hydrate se pehle local mutation ho jaye to DB ki purani
// schedules/memory gum nahi hoti — union merge, local (nayi) jeet-ti hai,
// delete hue ids tombstone se bahar rehte hain.
function mergeStores(remote:any, local:any): Store {
  const r = normalizeStore(remote), l = normalizeStore(local)
  const schedules = new Map<string,any>()
  for (const x of r.schedules) if (!_deletedSchedulesBeforeHydrate.has(x.id)) schedules.set(x.id, x)
  for (const x of l.schedules) schedules.set(x.id, x)
  const memory = new Map<string,any>()
  const localTexts = new Set((l.memory as Array<any>).map((x:any)=>String(x.text||'').trim().toLowerCase()))
  for (const x of r.memory as Array<any>) if (!_deletedMemoryBeforeHydrate.has(x.id) && !(x.id && !(l.memory as Array<any>).some((y:any)=>y.id===x.id) && localTexts.has(String(x.text||'').trim().toLowerCase()))) memory.set(x.id||x.text, x)
  for (const x of l.memory as Array<any>) memory.set(x.id||x.text, x)
  const permissions: Record<string,Record<string,string>> = { ...r.permissions }
  for (const [k,v] of Object.entries(l.permissions||{})) permissions[k] = { ...(permissions[k]||{}), ...(v as any) }
  const writes = new Map<string,any>()
  for (const x of [...((r as any).writes||[]), ...((l as any).writes||[])]) if (x?.key) writes.set(x.key, x)
  return { ...(r as any), ...(l as any), memory:[...memory.values()], permissions, schedules:[...schedules.values()], writes:[...writes.values()] }
}
function hydrate(): Promise<boolean> {
  if (_hydrated) return Promise.resolve(true)
  if (!remoteConfigured()) { _hydrated = true; return Promise.resolve(true) }
  if (_hydratePromise) return _hydratePromise
  _hydratePromise = (async () => {
    try {
      const remote = await remoteGet()
      const wasDirty = _dirtyBeforeHydrate
      if (remote) _cache = wasDirty ? mergeStores(remote, _cache || fileLoad()) : normalizeStore(remote)
      else if (!_cache) _cache = normalizeStore(fileLoad())
      _hydrated = true; _dirtyBeforeHydrate = false
      _deletedSchedulesBeforeHydrate.clear(); _deletedMemoryBeforeHydrate.clear()
      try { mkdirSync(DATA_DIR,{recursive:true}); writeFileSync(STORE, JSON.stringify(_cache,null,2)) } catch {}
      // Local nayi tabdeeli / khaali DB: merged state DB mein bhi pohnchao.
      // Fail ho to agli saveConfirmed dobara koshish karke sach batayegi.
      if (wasDirty || !remote) await remoteSet(_cache).catch(()=>{})
      return true
    } catch {
      // DB load fail: local snapshot DB par overwrite bilkul nahi,
      // agli load/tick par dobara koshish hogi.
      _hydratePromise = null
      return false
    }
  })()
  return _hydratePromise
}
export async function ensureHydrated(): Promise<boolean> { load(); return hydrate() }
function load(): Store { if (!_cache) _cache = normalizeStore(fileLoad()); void hydrate(); return _cache }
// Awaited confirm: hydrate pehle (purani DB schedules mehfooz), phir
// latest cache ka remote write await — fail par ok:false, fake confirm nahi.
// Writes chain mein serial hain taake purana snapshot naye ko na kaate.
function persistLatest(): Promise<{ok:boolean;mode:string;error?:string}> {
  const task = _saveChain.then(async () => {
    if (remoteConfigured() && !(await hydrate())) throw new Error('DB load fail — save confirm nahi hua')
    await remoteSet(_cache)
    return { ok:true, mode:persistenceMode() }
  })
  _saveChain = task.catch(()=>{})
  return task.catch((e:any)=>({ ok:false, mode:persistenceMode(), error:String(e?.message||e) }))
}
function save(s: Store) { _cache = s; if (!_hydrated) _dirtyBeforeHydrate = true
  try { mkdirSync(DATA_DIR,{recursive:true}); writeFileSync(STORE, JSON.stringify(s,null,2)) } catch {}
  void persistLatest() }
export async function saveConfirmed(s: Store = load()) { _cache = s; if (!_hydrated) _dirtyBeforeHydrate = true
  try { mkdirSync(DATA_DIR,{recursive:true}); writeFileSync(STORE, JSON.stringify(s,null,2)) } catch {}
  return persistLatest() }
export function nexoraStore() { return load() }
// ---- Write idempotency ledger (double-execute band) ----
// Retry (client dobara send, fallback dobara enrich, sub-agent+supervisor)
// par wahi write do dafa execute ho jata tha (do post/draft). Har write
// execute se PEHLE ledger mein claim hota hai, key = tool+args+turn
// fingerprint. Wahi turn dobara aaye to cached result, execute nahi.
// Crash ke baad 'started' mile to bhi dobara execute nahi (unknown sach).
export function writeKey(parts: Array<any>): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32)
}
export async function executeWriteOnce<T>(key: string, label: string, fn: () => Promise<T>): Promise<{ result: T | null; duplicate: boolean; unknown?: boolean; cachedNote?: string }> {
  const s = load(); s.writes = Array.isArray(s.writes) ? s.writes : []
  const cutoff = Date.now() - 7 * 86400_000
  s.writes = s.writes.filter((w: any) => Date.parse(w.at || '') > cutoff).slice(-200)
  const hit = s.writes.find((w: any) => w.key === key)
  if (hit) {
    if (hit.status === 'done') return { result: null, duplicate: true, cachedNote: hit.note || '' }
    if (hit.status === 'started') return { result: null, duplicate: true, unknown: true }
    // failed: asal fail tha, retry jaiz hai — purani entry hatao
    s.writes = s.writes.filter((w: any) => w.key !== key)
  }
  const entry: any = { key, label, status: 'started', at: new Date().toISOString() }
  s.writes.push(entry); save(s)
  try {
    const result = await fn()
    entry.status = 'done'
    entry.note = (() => { try { return JSON.stringify(sanitize(result)).slice(0, 600) } catch { return '' } })()
    save(s)
    return { result, duplicate: false }
  } catch (e) {
    entry.status = 'failed'; entry.note = redactText((e as any)?.message || e).slice(0, 300); save(s)
    throw e
  }
}

export function classifyMemory(msg: string): { kind: string; text: string } | null {
  const m = msg.trim(); if (m.length < 8) return null
  if (/(bhool jao|forget|memory.*(delete|hatao)|yaad.*hatao)/i.test(m)) return null
  if (redactText(m) !== m) return null // secret memory mein kabhi nahi
  const explicit = /(yaad rakho|yaad rakhna|remember|note kar lo)/i.test(m)
  if (!explicit && (/[?؟]\s*$/.test(m) ||
      /^(kya|kyun|kaise|kab|kahan|kitn[ae]|kaun|what|why|how|when|where|who|is|are|do|does|can)\b/i.test(m))) return null
  if (!explicit && /\b(post|publish|draft|send|bhej\w*|upload|reply|comment|check|search|batao|bata do|dikhao|banao|create|likho|delete|hatao|schedule|reminder|job|ping|file|document|list)\b/i.test(m)) return null
  if (!explicit && /["“][^"”]*["”]/.test(m)) return null
  const text = m.replace(/^(yaad rakho|yaad rakhna|remember( this| that)?|note kar lo)[:,\s]*/i, '').trim()
  const kinds: Array<[RegExp, string]> = [
    [/(galat|ghalat) (hai|tha)|sahi ye hai|aise nahi|dobara (ye )?mat|tumne (ghalat|galat)/i, 'correction'],
    [/^mujhe\s+.+\s+napasand\s+hai\.?$/i, 'dislike'],
    [/^mujhe\s+.+\s+pasand\s+hai\.?$/i, 'like'],
    [/\bI (like|love|dislike|hate)\b/i, 'like'],
    [/^(mera naam|my name is)\s+\S+/i, 'fact'],
    [/^main\s+[\w ]{2,40}\s+hoon\.?$/i, 'fact'],
    [/^(hamesha|always|kabhi nahi|never)\b|rule hai|order hai/i, 'rule'],
    [/^(?!ye\b|isay\b|isko\b|wo\b).{3,60}\bmat karo\.?$/i, 'dislike'],
  ]
  for (const [re, kind] of kinds) if (re.test(text)) return { kind, text: text.slice(0, 300) }
  if (explicit) return { kind: 'rule', text: text.slice(0, 300) }
  return null
}
export function learnFromMessage(msg: string) {
  const hit = classifyMemory(msg); if (!hit) return
  const s = load(); const norm = (x: string) => x.trim().toLowerCase()
  if (s.memory.some((x: any) => norm(x.text) === norm(hit.text))) return
  s.memory.push({ id: 'mem-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    kind: hit.kind, text: hit.text, at: new Date().toISOString() } as any)
  s.memory = s.memory.slice(-200); save(s)
}
export function setPermission(toolkit:string, action:string, value:string){ const s=load(); s.permissions[toolkit]={...(s.permissions[toolkit]||{}),[action]:value}; save(s); return s.permissions }
// Jobs UI preset/custom schedule_display mein aata hai ('every 30m',
// '0 9 * * *') — timing wahi se parse ho, prompt ke alfaaz se nahi.
// Display parse na ho to prompt par fallback (chat wali request).
function scheduleTiming(text:string, display?:string, from = Date.now()){
  const fromDisplay = display?.trim() ? parseSchedule(display.trim(), from) : null
  if (fromDisplay?.next_run) return fromDisplay
  return parseSchedule(text, from)
}
function applyTiming(sch:any, parsed:any){
  sch.next_run = parsed.next_run; sch.recurring = parsed.recurring
  sch.interval_min = parsed.interval_min
  sch.repeat_days = parsed.repeat_days || (parsed.recurring && !parsed.interval_min ? 1 : 0)
  if (parsed.next_run) delete sch.schedule_error
  else sch.schedule_error = 'schedule parse nahi hua'
}
// Legacy live bug repair: preset job (schedule_display 'every 15m') purane
// code mein prompt se parse hota tha — interval 0, ek run ke baad done/
// paused, Next overdue, doosra ping kabhi nahi. Display se timing theek
// karo; recurring job done ho to dobara active, next future slot par.
// User ka khud pause kiya job (done nahi) paused hi rehta hai.
export function repairScheduleTiming(sch:any, now = Date.now()){
  if (!sch || typeof sch !== 'object') return sch
  const parsed = scheduleTiming(String(sch.text||''), sch.schedule_display, now)
  if (!parsed.next_run) return sch
  const repeatDays = parsed.repeat_days || (parsed.recurring && !parsed.interval_min ? 1 : 0)
  if ((parsed.interval_min||0) !== (sch.interval_min||0) ||
      Boolean(parsed.recurring) !== Boolean(sch.recurring) ||
      repeatDays !== (sch.repeat_days||0)) {
    sch.interval_min = parsed.interval_min
    sch.recurring = parsed.recurring
    sch.repeat_days = repeatDays
    delete sch.schedule_error
  }
  if (sch.done && (parsed.interval_min || parsed.recurring)) {
    sch.done = false; sch.active = true
    if (!sch.next_run || Date.parse(sch.next_run) <= now) sch.next_run = parsed.next_run
  } else if (!sch.next_run) {
    sch.next_run = parsed.next_run
  }
  return sch
}
export function addSchedule(text:string, opts:{name?:string;schedule_display?:string}={}){ const s=load();
  // Duplicate band: wahi text+schedule active job dobara nahi banta (ping spam).
  const dup=s.schedules.find((x:any)=>x.active && !x.done && String(x.text||'').trim().toLowerCase()===String(text||'').trim().toLowerCase() && String(x.schedule_display||'').trim().toLowerCase()===String(opts.schedule_display||'').trim().toLowerCase())
  if(dup) return dup
  const sch:any={id:Date.now().toString(36)+Math.floor(Math.random()*999),text,name:opts.name||'',schedule_display:opts.schedule_display||'',created:new Date().toISOString(),active:true}; applyTiming(sch, scheduleTiming(text, opts.schedule_display)); s.schedules.push(sch); save(s); return sch }
export async function addScheduleConfirmed(text:string, opts:{name?:string;schedule_display?:string}={}){
  await ensureHydrated()
  const schedule = addSchedule(text, opts)
  const p = await saveConfirmed()
  return { schedule, persisted:p.ok, mode:p.mode, error:p.error||null }
}
export function listSchedules(){ return load().schedules }
export function deleteSchedule(idOrText:string){ const s=load(); const q=String(idOrText||'').toLowerCase()
  const idx=s.schedules.findIndex((x:any)=>x.id===idOrText||(q.length>2&&(x.text||'').toLowerCase().includes(q)))
  if(idx<0) return null; const [gone]=s.schedules.splice(idx,1)
  if(!_hydrated) _deletedSchedulesBeforeHydrate.add(gone.id)
  save(s); return gone }
export async function deleteScheduleConfirmed(idOrText:string){
  await ensureHydrated()
  const deleted = deleteSchedule(idOrText)
  if (!deleted) return { deleted:null, persisted:false, mode:persistenceMode(), error:null as string|null }
  const p = await saveConfirmed()
  return { deleted, persisted:p.ok, mode:p.mode, error:p.error||null }
}
export function updateSchedule(id:string, patch:any){ const s=load(); const sch=s.schedules.find((x:any)=>x.id===id); if(!sch) return null
  const promptChanged = typeof patch?.prompt==='string' && patch.prompt && patch.prompt!==sch.text
  if(promptChanged) sch.text=patch.prompt
  if(typeof patch?.name==='string') sch.name=patch.name
  // Edit asal asar: schedule badle to next_run/interval dobara parse ho.
  // Wahi purani string dobara aaye (sirf naam edit) to timing na hile.
  if(typeof patch?.schedule==='string' && patch.schedule.trim() &&
     (patch.schedule.trim()!==String(sch.schedule_display||'').trim() || !sch.next_run)){
    sch.schedule_display=patch.schedule.trim()
    applyTiming(sch, parseSchedule(sch.schedule_display))
  } else if(promptChanged && !sch.schedule_display){
    const parsed=parseSchedule(sch.text); if(parsed.next_run) applyTiming(sch, parsed)
  }
  if(typeof patch?.enabled==='boolean') sch.active=patch.enabled
  if(patch?.action==='pause') sch.active=false
  if(patch?.action==='resume' || patch?.enabled===true){ sch.active=true; sch.done=false
    // Resume par overdue/paused-again band: legacy timing repair + agli
    // future slot, chahe purana interval/recurring ghalat hi kyun na ho.
    repairScheduleTiming(sch)
    if(!sch.next_run || Date.parse(sch.next_run)<=Date.now()){
      const parsed=scheduleTiming(sch.text, sch.schedule_display); if(parsed.next_run) applyTiming(sch, parsed)
    } }
  save(s); return sch }
export async function updateScheduleConfirmed(id:string, patch:any){
  await ensureHydrated()
  const schedule = updateSchedule(id, patch)
  if (!schedule) return { schedule:null, persisted:false, mode:persistenceMode(), error:null as string|null }
  const p = await saveConfirmed()
  return { schedule, persisted:p.ok, mode:p.mode, error:p.error||null }
}
// Are-u-sure / duplicate check: domain na mile to includes('') wala jhoot
// band — domain ho to domain match, warna asal text match lazmi hai,
// aur timing (interval ya next_run) bhi milna chahiye.
export function findExistingSchedule(src:string, parsed:any){
  const domain = (String(src||'').match(/[a-z0-9-]+\.[a-z]{2,}/i)||[])[0]?.toLowerCase() || ''
  const norm = (x:string)=>String(x||'').toLowerCase().replace(/[^a-z0-9.]+/g,' ').trim()
  const a = norm(src)
  return load().schedules.find((x:any)=>{
    if (!x.active) return false
    const sameTiming = parsed?.interval_min
      ? x.interval_min===parsed.interval_min
      : Boolean(parsed?.next_run && x.next_run && Math.abs(Date.parse(x.next_run)-Date.parse(parsed.next_run))<60_000)
    if (!sameTiming) return false
    if (domain) return String(x.text||'').toLowerCase().includes(domain)
    const b = norm(x.text)
    return a.length>8 && (a===b || b.includes(a) || a.includes(b))
  }) || null
}

// ---- Schedule engine: waqt par asal execute (Pakistan time UTC+5) ----
const PKT_MS = 5 * 3600_000
export function parseSchedule(text: string, from = Date.now()) {
  const t = ' ' + String(text || '').toLowerCase() + ' '
  const recurring = /\b(roz|daily|har roz|every day)\b/.test(t)
  const interval = t.match(/(?:har|every)\s+(\d+)\s*(seconds?|minutes?|mints?|mins?|m\b|ghante|ghanta|hours?|h\b)/)
  if (interval) {
    const rawMins = Number(interval[1]) * (/second/.test(interval[2]) ? 1/60 : /ghant|hour|^h/.test(interval[2]) ? 60 : 1)
    if (!(rawMins > 0)) return { next_run: null as string | null, recurring, interval_min: 0 }
    const mins = Math.max(1, Math.round(rawMins))
    if (!(mins >= 1) || mins > 7 * 24 * 60) return { next_run: null as string | null, recurring, interval_min: 0 }
    return { next_run: new Date(from + mins * 60_000).toISOString(), recurring: true, interval_min: mins, repeat_days: 0 }
  }
  if (/\b(har|every)\s+(minute)\b/.test(t))
    return { next_run: new Date(from + 60_000).toISOString(), recurring: true, interval_min: 1, repeat_days: 0 }
  if (/\b(har|every)\s+(ghanta|hour)\b/.test(t))
    return { next_run: new Date(from + 3600_000).toISOString(), recurring: true, interval_min: 60, repeat_days: 0 }
  // Jobs UI custom cron: '*/15 * * * *' har 15 minute, '0 */6 * * *' har 6 ghante.
  const raw = String(text||'').trim()
  const cronEveryMin = raw.match(/^\*\/(\d{1,2})\s+\*\s+\*\s+\*\s+\*$/)
  if (cronEveryMin && Number(cronEveryMin[1]) >= 1)
    return { next_run: new Date(from + Number(cronEveryMin[1]) * 60_000).toISOString(), recurring: true, interval_min: Number(cronEveryMin[1]), repeat_days: 0 }
  const cronEveryHour = raw.match(/^(\d{1,2})\s+\*\/(\d{1,2})\s+\*\s+\*\s+\*$/)
  if (cronEveryHour && Number(cronEveryHour[1]) <= 59 && Number(cronEveryHour[2]) >= 1) {
    const pktH = new Date(from + PKT_MS), stepH = Number(cronEveryHour[2])
    let slot = Date.UTC(pktH.getUTCFullYear(), pktH.getUTCMonth(), pktH.getUTCDate(),
      Math.floor(pktH.getUTCHours() / stepH) * stepH, Number(cronEveryHour[1])) - PKT_MS
    if (slot <= from) slot += stepH * 3600_000
    return { next_run: new Date(slot).toISOString(), recurring: true, interval_min: stepH * 60, repeat_days: 0 }
  }
  const bare = raw.toLowerCase().match(/^(\d+)\s*(m|h)$/)
  if (bare) {
    const mins = Number(bare[1]) * (bare[2] === 'h' ? 60 : 1)
    if (!(mins >= 1) || mins > 7 * 24 * 60) return { next_run: null as string | null, recurring, interval_min: 0 }
    return { next_run: new Date(from + mins * 60_000).toISOString(), recurring: true, interval_min: mins, repeat_days: 0 }
  }
  const cron = raw.match(/^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+(\*|\d)$/)
  if (cron && Number(cron[1]) <= 59 && Number(cron[2]) <= 23 && (cron[3] === '*' || Number(cron[3]) <= 7)) {
    const pkt0 = new Date(from + PKT_MS)
    let day0 = Date.UTC(pkt0.getUTCFullYear(), pkt0.getUTCMonth(), pkt0.getUTCDate(), Number(cron[2]), Number(cron[1])) - PKT_MS
    // Weekly preset '0 9 * * 1': repeat 7 din, rozana nahi.
    if (cron[3] !== '*') { const dow = Number(cron[3]) % 7; let add = (dow - pkt0.getUTCDay() + 7) % 7; if (add === 0 && day0 <= from) add = 7; day0 += add * 86400_000 }
    else if (day0 <= from) day0 += 86400_000
    return { next_run: new Date(day0).toISOString(), recurring: true, interval_min: 0, repeat_days: cron[3] === '*' ? 1 : 7 }
  }
  const rel = t.match(/(\d+)\s*(seconds?|minutes?|mints?|mins?|ghante|ghanta|hours?)\s*(baad|bad|later)/)
  if (rel) {
    const mult = /second/.test(rel[2]) ? 1000 : /ghant|hour/.test(rel[2]) ? 3600_000 : 60_000
    const delay = Number(rel[1]) * mult
    if (!(delay > 0) || delay > 366 * 86400_000) return { next_run: null as string | null, recurring, interval_min: 0 }
    return { next_run: new Date(from + delay).toISOString(), recurring, interval_min: 0 }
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
  if (hour > 23 || minute > 59 || hour < 0) return { next_run: null as string | null, recurring, interval_min: 0 }
  if (hour < 12 && /shaam|evening|dopahar|afternoon/.test(t)) hour += 12
  if (hour < 12 && /raat|night/.test(t)) hour = hour === 12 ? 0 : hour + 12
  if (hour === 12 && /raat|night/.test(t)) hour = 0
  const pkt = new Date(from + PKT_MS)
  let day = Date.UTC(pkt.getUTCFullYear(), pkt.getUTCMonth(), pkt.getUTCDate(), hour, minute) - PKT_MS
  if (/\bparson\b/.test(t)) day += 2 * 86400_000
  else if (/\bkal\b|tomorrow/.test(t)) day += 86400_000
  else if (day <= from) day += 86400_000
  return { next_run: new Date(day).toISOString(), recurring, interval_min: 0, repeat_days: recurring ? 1 : 0 }
}
// Burst band: soye hue missed runs ek hi dafa, next_run pehli future slot.
export function nextRunAfterRun(sch:any, now:number){
  const due = Date.parse(sch.next_run)
  if (sch.interval_min) {
    const period = sch.interval_min * 60_000
    return { next_run:new Date(now + period).toISOString(), missed:Math.max(0, Math.floor((now - due) / period)), active:true }
  }
  if (sch.recurring) {
    const period = (sch.repeat_days || 1) * 86400_000
    let next = due
    while (next <= now) next += period
    return { next_run:new Date(next).toISOString(), missed:Math.max(0, Math.floor((now - due) / period)), active:true }
  }
  return { next_run:sch.next_run, missed:0, active:false }
}
// Lock: overlapping ticks duplicate ping/message nahi bhejte. Ek scan chal
// raha ho to zyada se zyada ek follow-up scan queue hota hai (run-now ke liye).
let _runActive: Promise<Array<any>> | null = null
let _runQueued: Promise<Array<any>> | null = null
export function runDueSchedules(now = Date.now()): Promise<Array<any>> {
  if (_runActive) {
    if (!_runQueued) _runQueued = _runActive.catch(()=>[]).then(()=>{ _runQueued = null; return runDueSchedules() })
    return _runQueued
  }
  const p = doRunDueSchedules(now)
  _runActive = p
  const clear = ()=>{ if (_runActive === p) _runActive = null }
  p.then(clear, clear)
  return p
}
async function doRunDueSchedules(now:number) {
  // Wake par DB schedules load hue baghair run/save nahi (loss+duplicate band).
  if (remoteConfigured() && !(await ensureHydrated())) return []
  const s = load(); const ran: Array<any> = []
  for (const sch of [...s.schedules]) {
    repairScheduleTiming(sch, now)
    if (!sch.active) continue
    if (sch._running && now - (sch._running_since || 0) < 300_000) continue
    if (!sch.next_run) applyTiming(sch, scheduleTiming(sch.text, sch.schedule_display))
    if (!sch.next_run || Date.parse(sch.next_run) > now) continue
    // Claim + next_run execute se pehle advance: doosra tick isay dobara nahi uthayega.
    const advance = nextRunAfterRun(sch, now)
    sch._running = true; sch._running_since = now
    sch.last_run = new Date(now).toISOString(); sch.runs = (sch.runs || 0) + 1
    sch.last_status = 'running'; delete sch.last_result
    sch.next_run = advance.next_run; sch.active = advance.active
    if (!advance.active) sch.done = true
    try {
      // Execute: main chat mein asal reminder/task result
      let result = `⏰ Reminder: ${sch.text}`
      sch.last_status = 'ok'
      const urlM = String(sch.text).match(/https?:\/\/[^\s)]+/) || String(sch.text).match(/\b([a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2,})?)(?:\/[^\s)]*)?/i)
      if (urlM && /ping|request|hit|check|notify|job complete/i.test(sch.text)) {
        const url = urlM[0].startsWith('http') ? urlM[0] : 'https://' + urlM[0]
        const t0 = Date.now()
        try {
          const r = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Nexora-Job/1.0' } })
          result = `✅ job complete (#${sch.runs}, ${new Date(now).toLocaleTimeString('en-GB',{timeZone:'Asia/Karachi'})} PKT): ping ${url} → HTTP ${r.status} (${Date.now()-t0}ms)`
          sch.last_status = r.status
        } catch (e:any) { result = `⚠️ job complete (fail, #${sch.runs}): ping ${url} → ${e?.message||e}`; sch.last_status = 'error' }
      } else if (/ping|ping-ok|sirf\s+\S+\s+likho|exact.*likho/i.test(sch.text)) {
        // Ping/exact-text job local chalta hai — har 2 minute model call
        // quota burn band. Exact token text se nikaal kar wahi result.
        const tok = String(sch.text).match(/\b(PING-OK|[A-Z][A-Z0-9_-]{2,})\b/)?.[1]
        result = tok || '✅ job complete (ping)'
      } else if (/report|research|post|khabar|news|search|batao|check karo|likho|banao/i.test(sch.text) && !/yaad dilana|reminder/i.test(sch.text)) {
        try {
          const { openaiChat } = await import('./openai-compat-api')
          const reply: any = await openaiChat(
            [{ role: 'user', content: `Scheduled task ab execute karo, mukhtasar result do: ${sch.text}` }] as any,
            { stream: false, maxTokens: 700 } as any)
          if (typeof reply === 'string' && reply.trim()) result = `⏰ Scheduled task done: ${sch.text}\n\n${reply.trim()}`
        } catch (e: any) { result = `⏰ Scheduled task: ${sch.text}\n(Task run fail: ${e?.message || e})`; sch.last_status = 'error' }
      }
      if (advance.missed >= 1 && advance.active)
        result += `\n(${advance.missed} missed run soye hue thay — ek hi dafa chala diya, agli dafa ${advance.next_run}. Burst spam nahi.)`
      sch.last_result = result
      // Duplicate spam band: wahi identical result (PING-OK) dobara chat
      // mein nahi ghusega; status badle to naya message aayega.
      if ((sch as any)._last_notified === result) { ran.push({ id: sch.id, text: sch.text, next_run: sch.next_run, active: sch.active, missed: advance.missed, duplicate_suppressed: true }); continue }
      ;(sch as any)._last_notified = result
      try {
        const { appendLocalMessage } = await import('./local-session-store')
        const msgId = 'sched-' + sch.id + '-' + now
        appendLocalMessage('main', { id: msgId, role: 'assistant', content: result, timestamp: now })
        // Follow-up khud chat mein foran aaye, refresh ka intezar nahi.
        const { publishChatEvent } = await import('./chat-event-bus')
        publishChatEvent('message', { message: { id: msgId, role: 'assistant', timestamp: now, createdAt: new Date(now).toISOString(), content: [{ type: 'text', text: result }] }, sessionKey: 'main', source: 'nexora-schedule' })
      } catch {}
      ran.push({ id: sch.id, text: sch.text, next_run: sch.next_run, active: sch.active, missed: advance.missed })
    } finally {
      sch._running = false; delete sch._running_since
    }
  }
  if (ran.length) {
    const p = await saveConfirmed(s)
    for (const r of ran) { r.persisted = p.ok; if (!p.ok) r.persist_error = p.error }
  }
  return ran
}
export async function runScheduleNow(id: string) {
  await ensureHydrated()
  const s = load(); const sch = s.schedules.find((x: any) => x.id === id)
  if (!sch) return null
  if (sch._running && Date.now() - (sch._running_since || 0) < 300_000)
    return { id: sch.id, already_running: true }
  const wasPaused = sch.active === false && sch.done !== true
  sch.active = true; sch.done = false; sch.next_run = new Date(Date.now() - 1000).toISOString()
  await saveConfirmed(s)
  const ran = await runDueSchedules()
  const mine = ran.find((r: any) => r.id === id)
  if (wasPaused && mine && !sch.done) {
    // User ne pause kiya tha — sirf ek manual run tha, schedule dobara
    // paused. (Pehle Run-now chupke se job active kar deta tha.)
    sch.active = false
    await saveConfirmed(s)
    mine.active = false
  }
  return mine || { id: sch.id, queued: true }
}
if (!(globalThis as any).__nexoraScheduleTicker && process.env.NODE_ENV !== 'test' && process.env.npm_lifecycle_event !== 'build') {
  ;(globalThis as any).__nexoraScheduleTicker = setInterval(() => { runDueSchedules().catch(() => {}) }, 20_000)
  ;(globalThis as any).__nexoraScheduleTicker.unref?.()
  // Wake/start par foran due check, pehle 20s tick ka intezar nahi.
  // Hydrate ka intezar runDue ke andar hota hai.
  void runDueSchedules().catch(() => {})
}

export function forgetMemory(match:string){ const s=load(); const q=String(match||'').trim().toLowerCase()
  if (q.length < 3) return 0 // khaali match includes('') se saari memory delete kar deta tha
  const before=s.memory.length
  if(!_hydrated) for(const x of s.memory as Array<any>) if(x.text.toLowerCase().includes(q)&&x.id) _deletedMemoryBeforeHydrate.add(x.id)
  s.memory=s.memory.filter((x:any)=>!x.text.toLowerCase().includes(q)); save(s); return before-s.memory.length }

// ---- Actual learned memory CRUD (Memory page) ----
export const MEMORY_KINDS = ['rule','correction','like','dislike','fact','preference']
function ensureMemoryIds(s:any){ let changed=false
  s.memory=(s.memory||[]).map((m:any,i:number)=>{ if(!m.id){m.id='mem-'+Date.parse(m.at||'')+'-'+i+'-'+Math.random().toString(36).slice(2,7); changed=true}
    if(!MEMORY_KINDS.includes(m.kind)) m.kind='fact'; return m })
  if(changed) save(s); return s.memory }
export function listMemory(){ const s=load(); return [...ensureMemoryIds(s)].reverse() }
export function addMemory(text:string, kind='fact'){ const t=String(text||'').trim().slice(0,1000); if(!t||redactText(t)!==t) return null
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
  const before=s.memory.length; s.memory=s.memory.filter((x:any)=>x.id!==id)
  if (!_hydrated && id) _deletedMemoryBeforeHydrate.add(id) // hydrate merge mein resurrect na ho
  save(s); return before-s.memory.length }
export function importMemory(entries:any[]){ let added=0, skipped=0
  for(const e of (Array.isArray(entries)?entries:[]).slice(0,500)){
    const text=typeof e==='string'?e:String(e?.text||e?.content||'').replace(/^\[(rule|correction|like|dislike|fact|preference)\]\s*/i,'').trim()
    if(!text || /^nexora memory \(\d+\)$/i.test(text) || /^#{1,6}\s/.test(text)){skipped++;continue} // MD heading bogus fact nahi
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
  try { const r:any = await ccall('POST',`/tools/execute/${tool}`,body)
    // Composio HTTP 200 par bhi successful:false bhejta hai — pehle ye
    // "real data / WRITE EXECUTED" label ho jata tha (fake success).
    // Ab failure hamesha throw, success label sirf asal success par.
    if (r?.successful === false || r?.error) {
      const em = typeof r.error === 'string' ? r.error : JSON.stringify(r.error || r.message || 'tool failed')
      throw new Error(`${tool} failed: ${em.slice(0,300)}`)
    }
    bumpStat('tool',tool); return r }
  catch(e:any){ logError('tool', `${tool}: ${e.message}`); throw e }
}
// ---- Composio Skills (docs.composio.dev/docs/skills) ----
// Skill install/enable nahi hoti, ID se reference bhi nahi. Agent pehle
// COMPOSIO_SEARCH_TOOLS meta tool ko plain-language use_case deta hai;
// jawab mein primary/related tool slugs ke saath, agar skill cover kare,
// recommended_plan_steps + known_pitfalls + difficulty aata hai. Wahi
// plan supervisor ko follow karna hai — sequence khud guess nahi karni.
export type ComposioSkillPlan = { primary:string[]; related:string[]; steps:string[]; pitfalls:string[]; difficulty:string; sessionId:string }
const _skillCache = new Map<string,{at:number,plan:ComposioSkillPlan}>()
const _strArr = (v:any)=> Array.isArray(v) ? v.map((x:any)=>String(x?.slug||x?.name||x)).filter(Boolean) : []
export function parseComposioSkillPlan(res:any): ComposioSkillPlan {
  const plan:ComposioSkillPlan = { primary:[], related:[], steps:[], pitfalls:[], difficulty:'', sessionId:'' }
  const seen = new Set<any>()
  const walk = (o:any)=>{
    if (!o || typeof o!=='object' || seen.has(o)) return; seen.add(o)
    plan.primary.push(..._strArr(o.primary_tool_slugs))
    plan.related.push(..._strArr(o.related_tool_slugs))
    plan.steps.push(..._strArr(o.recommended_plan_steps))
    plan.pitfalls.push(..._strArr(o.known_pitfalls))
    if (!plan.difficulty && typeof o.difficulty==='string') plan.difficulty=o.difficulty
    if (!plan.sessionId && (o.session_id || o.session?.id)) plan.sessionId=String(o.session_id||o.session.id)
    Object.values(o).forEach(walk)
  }
  walk(res)
  const uniq=(a:string[])=>[...new Set(a)]
  return { primary:uniq(plan.primary), related:uniq(plan.related), steps:uniq(plan.steps).slice(0,8),
    pitfalls:uniq(plan.pitfalls).slice(0,6), difficulty:plan.difficulty, sessionId:plan.sessionId }
}
export function composioSkillNote(plan:ComposioSkillPlan){
  if (!plan.primary.length && !plan.steps.length) return ''
  return `\nCOMPOSIO SKILL PLAN (COMPOSIO_SEARCH_TOOLS se aya asal plan — steps isi order mein follow karo, pitfalls se bacho, plan se bahar tool/sequence invent mat karo):` +
    (plan.primary.length?`\nPrimary tools: ${plan.primary.join(', ')}`:'') +
    (plan.related.length?`\nRelated tools: ${plan.related.join(', ')}`:'') +
    (plan.steps.length?`\nPlan steps:\n${plan.steps.map((s,i)=>`${i+1}. ${s}`).join('\n')}`:'') +
    (plan.pitfalls.length?`\nKnown pitfalls:\n${plan.pitfalls.map(p=>`- ${p}`).join('\n')}`:'') +
    (plan.difficulty?`\nDifficulty: ${plan.difficulty}`:'')
}
// Use-case plain English, personal identifiers (email/@handle/quoted
// content) search mein nahi bhejte — docs ki hidayat.
export function skillUseCase(text:string, platforms:string[]){
  const clean = text.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,'someone').replace(/@[\w.]+/g,'someone')
    .replace(/["“][^"”]*["”]/g,'the given content').replace(/\s+/g,' ').trim().slice(0,200)
  const apps = platforms.length ? ` using ${platforms.join(' and ')}` : ''
  return `${clean}${apps}`.trim()
}
export async function composioSearchTools(useCase:string): Promise<ComposioSkillPlan> {
  const key = useCase.toLowerCase()
  const hit = _skillCache.get(key)
  if (hit && Date.now()-hit.at < 600_000) return hit.plan
  const accounts = await composioAccounts().catch(()=>[])
  const owner = accounts.find((a:any)=>a.status==='ACTIVE' && a.user_id)
  const body = { user_id: owner?.user_id || process.env.NEXORA_CLIENT_ID || 'demo-client',
    arguments: { queries:[{use_case:useCase}], session:{generate_id:true}, search_strategy:'auto' } }
  const res:any = await ccall('POST','/tools/execute/COMPOSIO_SEARCH_TOOLS',body)
  if (res?.successful === false || res?.error)
    throw new Error(`COMPOSIO_SEARCH_TOOLS failed: ${String(typeof res.error==='string'?res.error:JSON.stringify(res.error||res.message||'search failed')).slice(0,300)}`)
  bumpStat('tool','COMPOSIO_SEARCH_TOOLS')
  const plan = parseComposioSkillPlan(res)
  _skillCache.set(key,{at:Date.now(),plan})
  return plan
}
// Skill plan sirf note nahi: primary tools asal sequence mein chalte hain
// (resolve target pehle, phir write — masalan FB pages -> photo post,
// IG container -> publish, GitHub get-file/SHA -> update). Sirf wohi
// chain jo is toolkit ke asal listed tools mein ho aur write par khatam
// ho; warna purana single-tool rasta. Cap 4 steps, quota hifazat.
export const SKILL_WRITE_RE = /CREATE|SEND|POST|PUBLISH|REPLY|UPLOAD|UPDATE|DELETE|ADD|SET/
export function skillChain(plan:ComposioSkillPlan|null, slug:string, tools:any[]): any[] {
  if (!plan || plan.primary.length < 2) return []
  const bySlug = new Map((tools||[]).map((t:any)=>[t.slug,t]))
  const prefix = slug.toUpperCase() + '_'
  const chain = plan.primary.filter(s=>s.startsWith(prefix) && bySlug.has(s)).slice(0,4).map(s=>bySlug.get(s))
  if (chain.length < 2) return []
  if (!SKILL_WRITE_RE.test(chain[chain.length-1].slug)) return []
  return chain
}
// Pichle step ke result se agle step ka ID/SHA nikalo: exact key pehle,
// phir aam aliases (page_id/container_id/creation_id ke liye id).
export function chainedValue(param:string, results:any[]): any {
  const aliases = [param, ...(param==='sha' ? [] : /_id$|^id$/.test(param) ? ['creation_id','container_id','page_id','id'] : [])]
  const find = (o:any, key:string, seen:Set<any>): any => {
    if (!o || typeof o!=='object' || seen.has(o)) return undefined; seen.add(o)
    if ((typeof o[key]==='string' || typeof o[key]==='number') && String(o[key]).length) return o[key]
    for (const v of Object.values(o)) { const hit = find(v,key,seen); if (hit!==undefined) return hit }
    return undefined
  }
  for (const key of aliases)
    for (let i=results.length-1;i>=0;i--) { const hit = find(results[i],key,new Set()); if (hit!==undefined) return hit }
  return undefined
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
export function redactText(input:any):string{
  let t=String(input??'')
  t=t.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g,'[redacted]')
  t=t.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,'$1 [redacted]')
  t=t.replace(/([?&](?:access_token|refresh_token|id_token|code|auth_code|key|api_key|sig|signature|token|auth|session)=)[^&#\s"']+/gi,'$1[redacted]')
  t=t.replace(/((?:access_token|refresh_token|id_token|client_secret|private_key|api[_-]?key|x-api-key|auth_code|verification_code|signed_request|session_key|password|secret|token|code|key)\s*["']?\s*[:=]\s*["']?)[^\s"',}&#]+/gi,'$1[redacted]')
  t=t.replace(/\bEAA[A-Za-z0-9_-]{20,}\b/g,'[redacted]').replace(/\bya29\.[A-Za-z0-9_-]+/g,'[redacted]')
    .replace(/\b1\/\/[A-Za-z0-9_-]{10,}/g,'[redacted]').replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g,'[redacted]')
    .replace(/\bGOCSPX-[A-Za-z0-9_-]+/g,'[redacted]').replace(/\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[redacted]')
  return t
}
const SECRET_NORM=/token|secret|password|passwd|apikey|accesskey|privatekey|authorization|authcode|verificationcode|credential|cookie|signedrequest|session|bearer|jwt|oauth|otp|profilepicture|payload|messagetext|headers/
const SECRET_EXACT=new Set(['code','key','sig','signature','assertion','pin','refresh','access','proof'])
export function sanitize(v:any,depth=0,seen=new WeakSet()):any{
  if(v===null||v===undefined) return v
  if(typeof v==='string'){ const r=redactText(v); return r.length>300?r.slice(0,300)+'…':r }
  if(depth>5) return '[truncated]'
  if(Array.isArray(v)) return v.slice(0,20).map(x=>sanitize(x,depth+1,seen))
  if(typeof v==='object'){ if(seen.has(v)) return '[circular]'; seen.add(v); const o:any={}
    for(const [k,val] of Object.entries(v).slice(0,50)){ const nk=k.toLowerCase().replace(/[^a-z0-9]/g,'')
      if(!SECRET_NORM.test(nk)&&!SECRET_EXACT.has(nk)) o[k]=sanitize(val,depth+1,seen) }
    return o }
  return v
}
const redactCodes=(s:string)=>s.replace(/\b\d{6}\b/g,'******')
// ---- Instagram DM grounding (2026-12-20 bug: last conversation par fake
// contacts invent hue, asal messages fetch hi nahi hue, pehle "access
// nahi" phir ID/date). LIST_ALL_CONVERSATIONS sirf conversation list
// deta hai (id/updated_time/participants), message text NAHI — wo
// LIST_ALL_MESSAGES (conversation_id) se chain karke lena parta hai.
// Pehle is tool ka summary case hi nahi tha: raw JSON slice model ko
// jata tha, naam/message na milne par model khud gharta tha. Ab code
// khud sort + participants + exact latest nikalta hai, naam/message
// missing ho to saaf limit likhta hai, aur sample/sentinel values ko
// evidence mein daale baghair hata deta hai (real label kabhi nahi).
const SENTINEL_VAL=/^(sentinel|sample|demo|example|placeholder|test|testing|dummy|fake|mock|unknown|null|undefined|none|n\/a|string|username|user|name|your[_-]?username|john[_ ]?doe|jane[_ ]?doe|abc123|12345|0000+|xxxx+|<[^>]*>|\{[^}]*\})$/i
const SENTINEL_SEG=/(^|[._-])(sample|demo|example|placeholder|sentinel|dummy|mock)([._-]|$)/i
const isSentinelVal=(v:any)=>{ const s=String(v??'').trim(); return !s||SENTINEL_VAL.test(s)||SENTINEL_SEG.test(s) }
const isSentinelText=(v:any)=>{ const s=String(v??'').trim(); return SENTINEL_VAL.test(s)||/^(sample|demo|example|placeholder|test|dummy|mock|sentinel)[\s._-]*(message|text|data|conversation)?$/i.test(s)||/^lorem ipsum/i.test(s) }
const unwrapList=(data:any,keys:string[]):any[]=>{
  if(Array.isArray(data)) return data
  for(const k of keys){ const v=data?.[k]; if(Array.isArray(v)) return v; if(Array.isArray(v?.data)) return v.data }
  if(Array.isArray(data?.data)) return data.data
  if(Array.isArray(data?.data?.data)) return data.data.data
  return []
}
const fmtPKT=(d:string)=>{ const t=Date.parse(d||''); return Number.isFinite(t)?new Date(t).toLocaleString('en-GB',{timeZone:'Asia/Karachi',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'' }
const convParticipants=(c:any):any[]=>{
  const p=c?.participants
  if(Array.isArray(p)) return p
  if(Array.isArray(p?.data)) return p.data
  return []
}
// Asal (non-sentinel) conversations, sab se last updated pehle.
export function sortedConversations(res:any):any[]{
  const data=res?.data??res
  if(data?.sample===true||data?.demo===true||data?.mock===true||res?.sample===true) return []
  return unwrapList(data,['conversations','items','results'])
    .filter((c:any)=>c&&typeof c==='object'&&!isSentinelVal(c.id))
    .sort((a:any,b:any)=>String(b.updated_time||b.updated_at||'').localeCompare(String(a.updated_time||a.updated_at||'')))
}
export function latestConversationId(res:any):string{
  return String(sortedConversations(res)[0]?.id||'')
}
function participantNote(c:any):{note:string;sentinel:number;hasName:boolean}{
  const parts=convParticipants(c)
  const names:string[]=[]; const idOnly:string[]=[]; let sentinel=0
  for(const p of parts){
    const uname=p?.username||p?.name||''
    if(uname&&!isSentinelVal(uname)) names.push('@'+String(uname).replace(/^@/,''))
    else if(uname) sentinel++
    else if(p?.id&&!isSentinelVal(p.id)) idOnly.push(String(p.id))
    else if(p?.id) sentinel++
  }
  if(names.length) return {note:`participants: ${names.join(', ')}`,sentinel,hasName:true}
  if(idOnly.length) return {note:`participants ke naam tool data mein nahi aaye (sirf IDs: ${idOnly.join(', ')}) — naam invent sakht band`,sentinel,hasName:false}
  return {note:'participants ke naam tool data mein nahi aaye — naam invent sakht band',sentinel,hasName:false}
}
// Participant IDs se asal naam resolve (2026-12-21 screenshot: sirf IDs
// aaye, naam nahi — GET_USER_INFO ig_user_id se username milta hai).
export function igParticipantIds(...ress:any[]):string[]{
  const ids:string[]=[]
  const push=(v:any)=>{ const id=String(v??'').trim(); if(id&&!isSentinelVal(id)&&!ids.includes(id)) ids.push(id) }
  for(const res of ress){
    const data=res?.data??res
    for(const c of sortedConversations(res).slice(0,1)) for(const pt of convParticipants(c)) push(pt?.id)
    const c=data?.data&&!Array.isArray(data.data)?data.data:data
    if(c&&typeof c==='object') for(const pt of convParticipants(c)) push(pt?.id)
    for(const m of unwrapList(data,['messages','items','results']).slice(0,10)) push(m?.from?.id||m?.sender?.id)
  }
  return ids.slice(0,4)
}
export function igOwnId(res:any):string{
  const d=res?.data??res; const c=d?.data&&!Array.isArray(d.data)?d.data:d
  const id=String(c?.id||c?.user_id||c?.ig_user_id||'').trim()
  return id&&!isSentinelVal(id)?id:''
}
export function igUsernameOf(res:any):string{
  const d=res?.data??res; const c=d?.data&&!Array.isArray(d.data)?d.data:d
  const u=String(c?.username||c?.name||'').trim().replace(/^@/,'')
  return u&&!isSentinelVal(u)?u:''
}
export function resolvedParticipantsNote(rows:Array<{id:string;username?:string;error?:string}>,ownId:string):string{
  const parts=rows.map(r=>r.username?`@${r.username} (id ${r.id}${ownId&&r.id===ownId?', ye owner ka apna account hai':''})`:`id ${r.id} ka naam resolve nahi hua (${r.error||'username tool data mein nahi aaya'}) — is ka naam invent mat karo`)
  const other=rows.find(r=>r.username&&(!ownId||r.id!==ownId))
  return `RESOLVED PARTICIPANTS (IDs se asal naam fetch kiye): ${parts.join(', ')}.${other?` SAB SE LAST CONVERSATION KA NAAM exact yahi hai: @${other.username}. Owner naam poochhe to yahi bolo, sirf IDs wala purana limit jawab ab mat do.`:''}`
}
export const isApprovalPhrase=(t:string)=>/^(allow( karo| kar do)?|haan( kar do| karo)?|kar do|yes|ok kar do|theek hai kar do)[.!]?$/i.test(t.trim())||/approval\s*(dy|de|dediya|de diya)|approved|allow kar diya|send\s*(krdo|kar do|kardo)|bhej\s*(do|dena)/i.test(t)
export const isIgReplyIntent = (t: string, ctx = '') => {
  const bare = t.replace(/["“][^"”]*["”]/g, ' ')
  if (/gmail|email|whatsapp|facebook|tiktok/i.test(bare)) return false
  const deictic = /\b(?:is|us|isi|usi)\s*ko\b|\b(?:isko|usko|isay|usay)\b/i.test(bare)
  const msg = /\b(?:mesg|msg|message|dm|reply|jawab)\b/i.test(bare)
  const send = /\b(?:send|bhej\w*)\b/i.test(bare)
  const intent = /\breply\b/i.test(bare) || (deictic && (msg || send))
    || (msg && (send || /\b(?:kro|karo|kar do|krdo|kardo)\b/i.test(bare)))
  return intent && /instagram|insta|\big\b|conversation|last|isko|isi ko/i.test(bare + ' ' + ctx)
}
function summarizeConversations(res:any):string{
  const data=res?.data??res
  const raw=unwrapList(data,['conversations','items','results'])
  const convs=sortedConversations(res)
  if(!convs.length){
    if(raw.length||data?.sample===true||data?.demo===true||data?.mock===true)
      return 'SAMPLE/SENTINEL DATA (real nahi): Instagram DM tool ne sample/sentinel values din, asal conversation nahi mili. Koi contact ya message invent mat karo, sirf ek line exact limit bolo.'
    return 'Instagram DM conversations: tool ne 0 conversations din (personal account par ye tool khali deta hai, Business/Creator + messaging permission chahiye). Koi contact ya message invent mat karo, sirf ek line exact limit bolo.'
  }
  let sentinel=0
  const lines=convs.slice(0,5).map((c:any,i:number)=>{
    const pn=participantNote(c); sentinel+=pn.sentinel
    const when=fmtPKT(c.updated_time||c.updated_at||'')
    return `${i+1}. ${when?`updated ${when} PKT | `:''}${pn.note} | conversation_id=${c.id}`
  })
  const top=convs[0]; const topPn=participantNote(top); const topWhen=fmtPKT(top.updated_time||top.updated_at||'')
  return `Instagram DM conversations kul ${convs.length} fetch huin, sab se last pehle sorted:\n${lines.join('\n')}\nSAB SE LAST CONVERSATION (exact yahi hai): ${topWhen?`${topWhen} PKT, `:''}${topPn.note}, conversation_id=${top.id}. Owner last conversation poochhe to yahi bolo; is list mein message text NAHI hai, message sirf neeche wale messages result se bolo, warna ek line limit.${sentinel?`\nNote: ${sentinel} sample/sentinel participant value mili thi, real nahi samjhi aur hata di — wo naam kabhi mat bolo.`:''}`
}
function summarizeMessages(res:any):string{
  const data=res?.data??res
  const raw=unwrapList(data,['messages','items','results'])
  const msgs=(data?.sample===true||data?.demo===true||data?.mock===true?[]:raw)
    .filter((m:any)=>m&&typeof m==='object'&&!isSentinelVal(m.id??'x'))
    .sort((a:any,b:any)=>String(b.created_time||b.timestamp||'').localeCompare(String(a.created_time||a.timestamp||'')))
  if(!msgs.length){
    if(raw.length) return 'SAMPLE/SENTINEL DATA (real nahi): Instagram DM messages tool ne sample/sentinel values din, asal message nahi mila. Koi message ya contact invent mat karo, sirf ek line exact limit bolo.'
    return 'Instagram DM messages: is conversation mein tool ne 0 messages diye, message text tool data mein nahi aaya. Koi message invent mat karo, sirf ek line exact limit bolo.'
  }
  let sentinel=0
  const lines=msgs.slice(0,10).map((m:any,i:number)=>{
    const fromU=m?.from?.username||m?.from?.name||m?.sender?.username||''
    let sender:string
    if(fromU&&!isSentinelVal(fromU)) sender=`sender: @${String(fromU).replace(/^@/,'')}`
    else if(fromU){ sentinel++; sender='sender naam sample/sentinel tha, real nahi, hata diya — naam invent sakht band' }
    else if(m?.from?.id&&!isSentinelVal(m.from.id)) sender=`sender naam tool data mein nahi aaya (sirf ID: ${m.from.id}) — naam invent sakht band`
    else sender='sender naam tool data mein nahi aaya — naam invent sakht band'
    const rawText=String(m.message??m.text??'').trim()
    let body:string
    if(rawText&&!isSentinelText(rawText)) body=`"${redactCodes(rawText).slice(0,200)}"`
    else if(rawText){ sentinel++; body='(message text sample/sentinel tha, real nahi, hata diya — content invent sakht band)' }
    else body='(message text tool data mein nahi aaya, attachment lagta hai — content invent sakht band)'
    const when=fmtPKT(m.created_time||m.timestamp||'')
    return `${i+1}. ${when?`${when} PKT | `:''}${sender} | ${body}`
  })
  return `Instagram DM messages kul ${msgs.length} fetch hue, sab se last pehle sorted:\n${lines.join('\n')}\nSAB SE LAST MESSAGE pehli line wala hai, exact wahi bolo. Is ke ilawa koi message ya naam invent mat karo.${sentinel?`\nNote: ${sentinel} sample/sentinel value mili thi, real nahi samjhi aur hata di.`:''}`
}
export function summarizeTool(tool:string,res:any):string{
  if (res?.successful === false || res?.error)
    return `TOOL FAILED ${tool} (success bilkul nahi hua): ${String(typeof res.error==='string'?res.error:JSON.stringify(res.error||res.message||'')).slice(0,300)}. Fake success kabhi mat bolo.`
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
    if(tool==='INSTAGRAM_LIST_ALL_CONVERSATIONS') return summarizeConversations(res)
    if(tool==='INSTAGRAM_LIST_ALL_MESSAGES') return summarizeMessages(res)
    if(tool==='INSTAGRAM_GET_CONVERSATION'){
      const c=data?.data&&!Array.isArray(data.data)?data.data:data
      if(!c||isSentinelVal(c.id)) return 'SAMPLE/SENTINEL DATA (real nahi): Instagram conversation detail mein asal conversation nahi mili. Koi contact ya message invent mat karo, sirf ek line exact limit bolo.'
      const pn=participantNote(c); const when=fmtPKT(c.updated_time||c.updated_at||'')
      const embedded=unwrapList(c,['messages'])
      return `Instagram conversation detail: ${when?`updated ${when} PKT, `:''}${pn.note}, conversation_id=${c.id}.${embedded.length?`\n${summarizeMessages({data:{data:embedded}})}`:''}`
    }
    if(tool==='FACEBOOK_GET_PAGE_POSTS'){
      const posts=data?.response_data?.data||data?.data||[]
      if(!posts.length) return 'Facebook page posts: koi post nahi mili.'
      return `Facebook page recent posts (${posts.length}): ${posts.slice(0,5).map((p:any)=>`${p.created_time||''} ${String(p.message||'').slice(0,100)}`).join(' | ')}`
    }
    // Sample/sentinel payload ko real data label kabhi nahi: flag ho to
    // summary khud SAMPLE/SENTINEL prefix legi, caller label badal dega.
    if(data?.sample===true||data?.demo===true||data?.mock===true||res?.sample===true)
      return 'SAMPLE/SENTINEL DATA (real nahi): tool ne sample/demo data diya hai, asal data nahi mila. Is se koi naam, number ya message mat bolo, sirf ek line exact limit bolo.'
    return idNote+JSON.stringify(sanitize(data)).slice(0,2200)
  }catch{ return String(res).slice(0,1000) }
}

// ---- Grounding check (code, model ke baad): invent band ----
// Screening P0: model username/number likhe to code rokta hi nahi tha.
// Ab connector/data turn (scoped) par jawab ki har line evidence (tool
// results + owner ke alfaaz) se check hoti hai: @handle, email, URL, id
// ya number evidence mein na ho to wo line gir jati hai. Tool fail/block
// ho aur jawab success ka dawa kare to wo line bhi girti hai. Kuch na
// bache to saaf honest limit — fake naam/number kabhi bahar nahi jata.
export function groundAnswer(answer: string, evidence: string, scoped: boolean): string {
  let text = redactText(String(answer || ''))
  // Duplicate sorry band: pehli apology line rahegi, baqi gir jayengi.
  let sorrySeen = false
  text = text.split('\n').filter((l) => {
    if (/\b(sorry|maazrat|maafi)\b/i.test(l)) { if (sorrySeen) return false; sorrySeen = true }
    return true
  }).join('\n')
  text = text.replace(/[,;]?\s*\bconversation[_ ]?id\s*[:=]\s*[A-Za-z0-9_-]+/gi,'')
    .replace(/[,;]?\s*\(\s*(?:participant\s+)?id\s*[:=]?\s*[A-Za-z0-9_-]+[^)]*\)/gi,'')
    .replace(/\bparticipant id\s+[A-Za-z0-9_-]+/gi,'doosra participant').replace(/[ \t]{2,}/g,' ')
  if (!scoped || !text.trim()) return text
  const ev = String(evidence || '')
  const evLow = ev.toLowerCase()
  const evNums = new Set<number>()
  for (const m of ev.matchAll(/\d[\d,]*\.?\d*/g)) {
    const n = parseFloat(m[0].replace(/,/g, ''))
    if (Number.isFinite(n)) evNums.add(n)
  }
  // Sum/difference whitelist band (Round2 bypass): derived number bhi
  // evidence mein likha ho tabhi chalega, warna invent count pass ho jata tha.
  const writeOk = /WRITE EXECUTED|DRAFT CREATED|DRAFT DELETED|FILE CREATED|SCHEDULE CREATED|SCHEDULE VERIFIED|SCHEDULE DELETED/.test(ev)
  const writeBad = /WRITE FAILED|WRITE BLOCKED|APPROVAL REQUIRED|NO TOOL DATA|TOOL FAILED|failed honestly|connected nahi hai|setup_required|status fetch FAIL/.test(ev)
  const successClaim = /(kar diya|kar di hai|ho gaya|ho gayi|post kar di|bhej diya|bhej di hai|publish kar di|upload kar di|execute ho gaya|draft bana diya|delete kar diya|\bsent\b|\bpublished\b|\bdone hai\b)/i
  const COUNT_CTX = /follower|following|subscriber|posts?|reels?|videos?|emails?|unread|repos?|pages?|users?|members?|count|total|kul|kitne|kitni|kitny/i
  const SPELLED: Record<string, number> = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, sixteen:16, seventeen:17, eighteen:18, nineteen:19, twenty:20, thirty:30, forty:40, fifty:50, hundred:100, thousand:1000, ek:1, do:2, teen:3, char:4, paanch:5, panch:5, chhe:6, saat:7, aath:8, nau:9, dus:10, das:10, gyarah:11, barah:12, terah:13, chaudah:14, pandrah:15, solah:16, satrah:17, atharah:18, unnees:19, bees:20, tees:30, chalees:40, pachaas:50, sau:100, hazaar:1000 }
  // Evidence ke asal tokens: @handle substring match band (watchgearx ke
  // andar gear chhupa kar fake handle pass ho jata tha) — exact token lazmi.
  const evTokens = new Set(evLow.split(/[^a-z0-9._]+/).filter(Boolean))
  const MODEL_RE = /\b(gpt-\d[\w.]*|chatgpt|claude[\w.-]*|gemini[\w.-]*|llama[\w.-]*|qwen[\w./-]*|deepseek[\w./-]*|groq|modelscope|alibaba|dashscope|openai|anthropic|mistral[\w.-]*|gemma[\w.-]*|gpt-oss[\w.-]*)/gi
  const NAME_STOP = new Set(['ustad','ji','main','side','chat','nexora','pakistan','roman','urdu','english','instagram','facebook','gmail','tiktok','github','youtube','google','watchgearx','connectors','settings','dashboard','memory','sorry','maazrat','assalamualaikum','allah','hafiz','subah','bakhair','owner','allow','deny','ask','write','executed','failed','blocked','draft','created','schedule','verified','deleted','file','tool','data','real','result','status','profile','followers','following','count','total','model','provider','selected','actual','fallback','primary','brain','supervisor','agent','sub-agent','worker','reviewer','monday','tuesday','wednesday','thursday','friday','saturday','sunday','january','february','march','april','may','june','july','august','september','october','november','december','pkt','utc','drive','calendar','sheets','docs','photos','maps','play','store','business','page','pages','studio','modelscope','groq','deepseek','flash','custom','connected','apps','catalog','live','check','fresh','dobara','exact','detail','confirm','nahi','hain','hai','mein','aur','batao','kar','karo','diya','gaya','gayi','ho','ye','yeh','wo','woh','is','us','ab','phir','bhi','sirf','kul','sab','har','ek','do','teen','good','morning','evening','night','date','time','waqt','tareekh','last','latest','conversation'])
  const followCtx = /following|followers/i.test(ev)
  // DM context (2026-12-20 bug): fake contact ek akela naam ("Ahmed se
  // baat hui") ya bina @ username, aur ghara hua quoted message, purane
  // checks se pass ho jata tha — @/number/2-naam hi pakre jate thay.
  const dmCtx = /\bdm\b|conversation|inbox|kis se baat|last chat/i.test(ev)
  const dmDataPresent = /SAB SE LAST CONVERSATION|conversation_id=|DM messages kul/.test(ev)
  const dmAnyName = /participants: @|sender: @/i.test(ev) || /SAB SE LAST CONVERSATION KA NAAM exact yahi hai: @[a-z0-9._]+/i.test(ev)
  const dmNameMissing = /participants ke naam tool data mein nahi|sender naam tool data mein nahi|sender naam sample\/sentinel/.test(ev) && !dmAnyName
  const DM_STOP = new Set([...NAME_STOP,'last','latest','akhri','conversation','conversations','message','messages','chat','baat','access','contact','contacts','participant','participants','sender','naam','inbox','limit','detail','confirm','nahi','mila','mili','hue','hui','tha','thi','kal','aaj','sorry','maazrat','business','creator','permission','sample','sentinel','real'])
  const lineBad = (line: string): boolean => {
    if (writeBad && !writeOk && successClaim.test(line) && !/(nahi|nahin|fail|block|allow|permission)/i.test(line)) return true
    for (const m of line.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g))
      if (!evLow.includes(m[0].toLowerCase())) return true
    for (const m of line.matchAll(/@([A-Za-z0-9._]{2,})/g)) {
      const before = line[(m.index || 0) - 1] || ''
      if (/[\w.+-]/.test(before)) continue
      const h = m[1].replace(/\.+$/, '').toLowerCase()
      if (h && !evTokens.has(h)) return true
    }
    for (const m of line.matchAll(/https?:\/\/[^\s)\]]+|www\.[^\s)\]]+/g)) {
      const u = m[0].replace(/[.,;:!?]+$/, '').toLowerCase()
      if (!evLow.includes(u) && !evLow.includes(u.replace(/^https?:\/\//, ''))) return true
    }
    for (const m of line.matchAll(/\br-[A-Za-z0-9_-]{6,}\b|\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{18,}\b/g))
      if (!ev.includes(m[0])) return true
    // Model naam invent band: model/provider ka naam evidence mein ho tabhi.
    for (const m of line.matchAll(MODEL_RE)) {
      const tok = m[0].toLowerCase().replace(/[./-]+$/, '')
      const base = tok.split(/[-/]/)[0]
      if (!evLow.includes(tok) && !evTokens.has(base)) return true
    }
    // Plain naam invent band: 2+ Capitalized words ka naam evidence mein
    // na ho to line giri (bina @ ke fake naam list pass ho jati thi).
    for (const m of line.matchAll(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})+)\b/g)) {
      const words = m[1].toLowerCase().split(/\s+/)
      if (words.every((w) => NAME_STOP.has(w))) continue
      if (!evLow.includes(m[1].toLowerCase()) && !words.every((w) => evTokens.has(w) || NAME_STOP.has(w))) return true
    }
    if (dmCtx) {
      const low = line.toLowerCase()
      // Contradiction band: conversation data (ID/date) evidence mein hai
      // to blanket "access nahi" jhoot hai — wo line giri, ID/date wali
      // asal line rahegi. Naam/message ki partial limit jaiz hai.
      if (dmDataPresent && /(dm|instagram|inbox|conversation)[^.\n]{0,30}access nahi|access nahi (hai|mila)/.test(low)
          && !/(naam|username|message|text)/.test(low)) return true
      // Naam evidence mein hi nahi aaya to kisi se conversation ka dawa
      // invent hai, chahe naam owner ka apna username hi kyun na ho.
      if (dmNameMissing && !dmAnyName && !/nahi|limit|confirm nahi/.test(low)
          && /((conversation|chat|baat|dm)[^.\n]{0,40}\b(se|ke saath|with)\b|\b(se|ke saath|with)\b[^.\n]{0,40}(conversation|chat|baat|dm))/.test(low)) return true
      // Ghara hua quoted message: quote evidence (tool data ya owner ke
      // alfaaz) mein na ho to line giri. Approval wala quote jaiz hai.
      if (!/(allow|permission|kar dun)/.test(low)) {
        for (const m of line.matchAll(/["“]([^"”]{4,200})["”]|'([^']{4,200})'/g)) {
          const q = (m[1] || m[2] || '').trim()
          if (q.split(/\s+/).length >= 2 && !evLow.includes(q.toLowerCase())) return true
        }
        // Bina quote ke message attribution: "us ne kaha: ..." ka matan
        // evidence se overlap na kare to invent hai.
        const attr = line.match(/(ne kaha|ne likha|ne bheja|message tha|message hai|last message|akhri message)\s*[:\-–]\s*(.+)$/i)
        if (attr) {
          const rest = attr[2].replace(/^["“']|["”']$/g, '').trim()
          const toks = rest.toLowerCase().split(/[^a-z0-9._]+/).filter((t) => t.length >= 3)
          if (toks.length >= 2 && !/nahi mila|confirm nahi|nahi aaya/.test(rest.toLowerCase())
              && !evLow.includes(rest.toLowerCase())
              && toks.filter((t) => evTokens.has(t)).length / toks.length < 0.5) return true
        }
      }
      // Akela proper naam contact position mein: "Ahmed se baat hui",
      // "conversation Bilal ke saath" — naam evidence mein lazmi.
      for (const m of line.matchAll(/\b([A-Z][a-z]{2,})\s+(se|ke saath|ne)\b/g)) {
        const w = m[1].toLowerCase()
        if (!DM_STOP.has(w) && !evTokens.has(w)) return true
      }
      for (const m of line.matchAll(/\b(?:conversation|chat|baat|dm)\s+(?:with\s+)?([A-Z][a-z]{2,})\b/g)) {
        const w = m[1].toLowerCase()
        if (!DM_STOP.has(w) && !evTokens.has(w)) return true
      }
      // Bina @ username: "ahmed.khan se baat hui" — token evidence lazmi.
      for (const m of line.matchAll(/\b([a-z][a-z0-9._]{2,})\s+se\s+(baat|conversation|chat|dm)\b/g)) {
        if (!DM_STOP.has(m[1]) && !evTokens.has(m[1])) return true
      }
      // Fake contacts list: comma/bullet mein ghare hue naam.
      const caps = (line.match(/\b[A-Z][a-z]{2,}\b/g) || []).map((w) => w.toLowerCase())
        .filter((w) => !DM_STOP.has(w) && !evTokens.has(w))
      if (/,/.test(line) && caps.length >= 2) return true
      if (/^\s*[-•*]/.test(line) && caps.length >= 1 && !/nahi|limit/.test(low)) return true
      const nameLike = low.replace(/@([a-z0-9._]+)/g, '$1').split(/[^a-z0-9._]+/)
        .map((t) => t.replace(/\.+$/, '')).filter((t) => t.length >= 3 && (/[._]/.test(t) || /^[a-z]+\d+$/.test(t)))
      if ((/,/.test(line) || /^\s*[-•*\d]/.test(line)) && nameLike.some((t) => !evTokens.has(t) && !DM_STOP.has(t))) return true
    }
    // Following/followers list line: har naam-token evidence mein lazmi.
    if (followCtx && (/,/.test(line) || /^\s*[-•*\d]/.test(line)) && /[a-z]{3,}/i.test(line)) {
      const toks = line.toLowerCase().replace(/@([a-z0-9._]+)/g, '$1').split(/[^a-z0-9._]+/).map((t) => t.replace(/\.+$/, ''))
        .filter((t) => t.length >= 3 && !NAME_STOP.has(t) && !/^(hain|hai|mein|aur|ke|ki|ka|ye|yeh|list|naam|username|usernames|shamil|log|people|accounts?)$/.test(t))
      const nameLike = toks.filter((t) => /[._]/.test(t) || /^[a-z]+\d+$/.test(t))
      if (nameLike.some((t) => !evTokens.has(t))) return true
    }
    // Number: line-start enumeration (1. 2.) chor kar, count context mein
    // chhota number (<=10) bhi evidence lazmi — pehle 7 followers invent pass tha.
    const numLine = line.replace(/^\s*\d+[.)]\s*/, ' ')
    for (const m of numLine.matchAll(/\d[\d,]*\.?\d*/g)) {
      const n = parseFloat(m[0].replace(/,/g, ''))
      if (!Number.isFinite(n)) continue
      if (Number.isInteger(n) && n <= 10 && !COUNT_CTX.test(line)) continue
      if (!evNums.has(n)) return true
    }
    // Spelled number (five/paanch followers) bhi count context mein check.
    if (COUNT_CTX.test(line)) {
      for (const w of line.toLowerCase().split(/[^a-z]+/)) {
        const v = (w==='do'||w==='ek') ? undefined : SPELLED[w]
        if (v !== undefined && !evNums.has(v) && !evTokens.has(w)) return true
      }
    }
    return false
  }
  const lines = text.split('\n')
  const kept = lines.filter((l) => !lineBad(l))
  if (kept.length === lines.length) return text
  logError('grounding', `dropped ${lines.length - kept.length}/${lines.length} ungrounded lines`)
  const rest = kept.join('\n').trim()
  if (rest.length < 15)
    return 'Ustad Ji, is ki exact detail tool data se confirm nahi hui, is liye main naam ya number invent nahi karunga. Platform ka naam bata dein ya dobara bol dein, fresh check kar dunga.'
  return rest
}

// Tools-count sawal English + Roman Urdu dono: pehle sirf kitne/count
// trigger tha, "how many tools does each connector have" miss ho jata
// tha aur supervisor ko count pata hi nahi hota tha (Ustad Ji 14:05).
export const isToolsCountQuestion = (text:string) =>
  /tools?\b/i.test(text) && /kitne|kitni|kitna|count|how many|how much|list|naam|names?|dikhao|batao|kaun|kon|what|which|each|every|\bhar\b|\bsab\b|total|\bhave\b|\bhas\b|paas|available|connected/i.test(text)
export const wantsAllConnectorsTools = (text:string) =>
  /each|every|all|tamam|\bsab\b|har\s+(connector|app|platform)/i.test(text)
// Har connected connector ka asal listed count brain note mein: model
// sirf yahi exact numbers bole, catalog meta (inflated) kabhi nahi.
export function toolsCountNote(rows:Array<{slug:string;count?:number;truncated?:boolean;error?:string}>){
  const ok = rows.filter(r=>typeof r.count==='number')
  const total = ok.reduce((a,r)=>a+(r.count||0),0)
  const capped = ok.some(r=>r.truncated)
  const parts = rows.map(r=>typeof r.count==='number'
    ? (r.truncated ? `${r.slug}: ${r.count}+ tools listed (list capped hai, asal kul confirm nahi — exact kul invent mat karo)` : `${r.slug}: ${r.count} tools`)
    : `${r.slug}: count confirm nahi hua (${r.error||'tools list nahi mili'}) — is ka count invent mat karo, exact ye limit bolo`)
  return `TOOLS COUNT HAR CONNECTOR (Composio tools list gin kar asal listed count, sirf yahi exact bolo, is se zyada/kam invent mat karo): ${parts.join(', ')}${ok.length?(capped?`. Kul kam az kam ${total} listed tools (kuch list capped hai).`:`. Kul connected tools: ${total}.`):''}`
}
export async function connectedToolsCounts(slugs?:string[]){
  const on = slugs?.length ? [...new Set(slugs)]
    : [...new Set((await composioAccounts()).filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit).filter(Boolean))]
  const settled = await Promise.allSettled(on.map((slug:string)=>composioTools(slug)))
  return settled.map((r,i)=> r.status==='fulfilled' && r.value.ok
    ? { slug:on[i], count:r.value.count, truncated:Boolean(r.value.truncated) }
    : { slug:on[i], error: r.status==='rejected' ? String((r.reason as any)?.message||r.reason) : (r.value.error||'tools list nahi mili') })
}

export async function enrichWithGrounding(messages:Array<{role:string;content:any}>, signal?: AbortSignal): Promise<{messages:Array<any>;evidence:string;scoped:boolean}> {
  // Timeout/abort ke baad write execute sakht band (screening 4/5):
  // worker time-out ho jaye to peeche se post/draft/file nahi banna chahiye.
  const writeAlive = () => !signal?.aborted
  const lastUser = [...messages].reverse().find(m=>m.role==='user')
  const text = typeof lastUser?.content==='string'?lastUser.content:Array.isArray(lastUser?.content)?lastUser.content.filter((c:any)=>c?.type==='text').map((c:any)=>c.text).join(' '):''
  if (!text) return { messages, evidence: '', scoped: false }
  bumpStat('chat')
  // Turn fingerprint: wahi turn retry ho to write key wahi, naya turn
  // (history badh gayi) to naya key — jaiz repeat execute hoga.
  const turnFp = writeKey(messages.slice(-8).map((m: any) => [m.role, typeof m.content === 'string' ? m.content : JSON.stringify(m.content).slice(0, 500)]))
  let extra = ''
  const prevText = messages.slice(-6).map((m:any)=>typeof m.content==='string'?m.content:'').join(' ').toLowerCase()
  // "Are u sure?" jaisa verify follow-up: pichla topic hi asal sawal hai.
  // Fresh tool check isi turn mein hoga, wada karke rukna band.
  const isVerifyFollowUp = /\b(are (u|you) sure|u sure|you sure|sure ho|pakka|confirm karo|confirm kar|dobara check|phir se check|fresh check|really|such mein|sach mein|theek kaha|ghalat to nahi|setup (a |the )?job properly|job properly|properly setup|sahi setup|theek setup)\b/i.test(text.trim()) && text.trim().length <= 80
  const routeText = isVerifyFollowUp ? (prevText + ' ' + text) : text
  if (isVerifyFollowUp) extra += '\nFRESH VERIFY TURN: owner pichle jawab ki tasdeeq maang raha hai. Code ne fresh tool check chalaya hai, result neeche hai. Isi turn mein exact number/fact confirm karo ya ghalti ho to saaf correction do. "Check karke batata hoon / dobara check karta hoon" jaisa wada bilkul mat bolo — jawab abhi, isi message mein.'
  if (text.trim().length <= 30) extra += '\nSHORT FOLLOW-UP: owner ka chhota jawab/sawal pichli conversation ke context mein samjho. "u", "hn", "acha", "phir", "connectors?" jaisay alfaaz par kabhi "samajh nahi aaya" mat bolo — pichla topic jari rakho, wahi jawab do jo manga gaya tha.'
  if (/connector|instagram|facebook|gmail|tiktok|github/.test(prevText) && !/instagram|facebook|gmail|tiktok|github|connector/.test(text.toLowerCase()))
    extra += '\nCONTEXT TOPIC: pichli baat connectors/connected apps ki thi — jawab usi topic par do.'
  const s = load()
  if (s.memory.length) { const rank:any={correction:0,rule:1,dislike:2,like:3,preference:4,fact:5}
    const words=new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3))
    const rel=(x:any)=>x.text.toLowerCase().split(/[^a-z0-9]+/).some((w:string)=>words.has(w))?0:1
    const seenM=new Set<string>()
    const picked=[...s.memory].sort((a:any,b:any)=>(rank[a.kind]??5)-(rank[b.kind]??5)||rel(a)-rel(b)||Date.parse(b.at||'')-Date.parse(a.at||''))
      .filter((x:any)=>{const k=x.text.trim().toLowerCase(); if(seenM.has(k))return false; seenM.add(k); return true}).slice(0,20)
    let mem=''; for(const x of picked){ const line=`[${x.kind}] ${x.text}`; if(mem.length+line.length>3000)break; mem+=(mem?' | ':'')+line }
    if(mem) extra += `\nLEARNED MEMORY (obey, mistakes se seekho aur dobara mat karo): ${mem}` }
  learnFromMessage(text)
  if (composioConfigured() && /connector|connected|instagram|facebook|gmail|tiktok|github|app|tools?\b|how many/i.test(text+' '+prevText)) {
    try { const acc=await composioAccounts(); const on=[...new Set(acc.filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit).filter(Boolean))]
      const catN = catalogCache.items.length
      extra += `\nCONNECTED APPS (asal status, isi se jawab do): ${on.length} connected — ${on.join(', ') || 'koi nahi'}.${catN ? ` Catalog mein asal ${catN} apps hain (live count).` : ' Catalog ka kul count is turn mein verify nahi hua — koi count invent mat karo.'}`
      // Har connector ka asal tools count hamesha brain mein (cached
      // list, parallel) — sawal aaye to exact jawab, "pata nahi" band.
      if (on.length && !isToolsCountQuestion(text)) extra += `\n${toolsCountNote(await connectedToolsCounts(on))}` }
    catch(e:any){ logError('connectors', e.message); extra += '\nCONNECTED APPS status fetch FAIL ho gaya — koi app connected claim mat karo, saaf bolo status check nahi ho saka.' }
  }
  extra += `\nPakistan time now: ${new Date().toLocaleString('en-GB',{timeZone:'Asia/Karachi'})}`
  // Model invent band: "konsa model chal raha" par model khud naam gharta
  // tha. Asal selected + last actual call code record se do, wahi sach hai.
  if (/\bmodel\b|provider|brain|alibaba|modelscope|groq|dashscope|qwen|deepseek/i.test(text)) {
    try {
      const { getSelection, getActual, PROVIDERS, isConnected } = await import('./model-selection')
      const sel = await getSelection(); const act = await getActual()
      const ali = PROVIDERS.find((x: any) => x.id === 'alibaba')
      extra += `\nMODEL FACT (code record, sirf yahi bolo — model/provider ka koi aur naam invent bilkul nahi): selected provider=${sel.provider} model=${sel.model}${sel.label ? ` label=${sel.label}` : ''}. ${act ? `Last asal call: provider=${act.provider} model=${act.model} at=${act.at}${act.fallback ? ' (fallback par chala tha)' : ''}.` : 'Abhi tak koi asal call record nahi hui is selection par — pakka dawa mat karo ke yahi chal raha hai, selected yahi batao.'} Alibaba: ${ali && isConnected(ali) ? 'key attached hai lekin chat model quota nahi aaya, chat ke liye select nahi ho sakta, Alibaba par chat nahi chal rahi' : 'connected nahi hai'}. Flagship model band hai, sirf halka model chalta hai.`
    } catch { extra += '\nMODEL FACT: model record load nahi hua — konsa model chal raha hai invent bilkul mat karo, saaf bolo record confirm nahi hua.' }
  }
  // schedule intent: create / list / delete (code se, model guess nahi)
  const isSchedDelete = /(schedule|reminder|job)/i.test(text) && /(delete|hatao|hata do|remove|khatam karo)/i.test(text)
  const isSchedList = /(schedule|reminder|jobs?)/i.test(text) && /(dikhao|list|kitne|kitny|kya hain|batao|show)/i.test(text) && !/bana|kar do|lagao/i.test(text)
  if (isSchedDelete) {
    const kw = (text.match(/[A-Z]{3,}\d+/)||[])[0] || text.replace(/schedule|reminder|job|delete|hatao|hata do|remove|khatam karo|kar do|karo/gi,'').trim()
    const res = kw ? await deleteScheduleConfirmed(kw) : null
    extra += res?.deleted && res.persisted ? `\nSCHEDULE DELETED by code (DB save confirmed, mode=${res.mode}): ${JSON.stringify(res.deleted)}. Confirm short with id.`
      : res?.deleted ? `\nSCHEDULE DELETE NOT CONFIRMED: job local se hata diya id=${res.deleted.id} lekin DB save confirm nahi hua (${res.error||res.mode}) — restart par wapas aa sakta hai, pakka delete claim mat karo, exact yehi batao.`
      : `\nSCHEDULE DELETE: koi matching schedule nahi mila. Mojooda schedules: ${JSON.stringify(load().schedules)}. Honestly batao, fake delete kabhi nahi.`
  } else if (isSchedList) {
    const hydrated = await ensureHydrated()
    extra += `\nSCHEDULES LIST (${hydrated?'asal DB/store se':'DB load fail, ye local cache hai — pakka claim mat karo'}, isi se jawab do): ${JSON.stringify(load().schedules)}`
  } else {
    const schedReq = /(roz|daily|har roz|schedule|yaad dila|reminder|job)/i.test(text) && /(baje|subah|shaam|raat|\d|kar do|bana|lagao|set karo|ping|notify|every|har|baad)/i.test(text)
      || /(?:har|every)\s+\d+\s*(?:minutes?|mints?|mins?|ghante|hours?|seconds?)/i.test(text)
      || /\b(har|every)\s+(minute|ghanta|hour)\b/i.test(text)
      || /\d+\s*(seconds?|minutes?|ghante|hours?)\s*(baad|bad|later)/i.test(text) && /yaad|reminder|ping|notify|bata|message/i.test(text)
    // Verify follow-up job par: DB asal check, na ho to pichli request se abhi bana do (fake confirm kabhi nahi)
    const prevUser = [...messages].reverse().filter((m:any)=>m.role==='user').slice(1).map((m:any)=>typeof m.content==='string'?m.content:'').find((x:string)=>/(?:har|every)\s+\d+|schedule|job|ping/i.test(x)) || ''
    if (schedReq || (isVerifyFollowUp && /(job|schedule|ping)/i.test(prevText))) {
      const hydrated = await ensureHydrated()
      const src = schedReq ? text : prevUser
      const parsed = src ? parseSchedule(src) : null
      const existing = src && parsed ? findExistingSchedule(src, parsed) : null
      if (existing && hydrated) extra += `\nSCHEDULE VERIFIED ${persistenceMode()==='local-file-ephemeral'?'IN LOCAL STORE (DB configured nahi, restart par ja sakta hai)':'IN DB'} by code: id=${existing.id} interval=${existing.interval_min||0}min next_run=${existing.next_run} runs=${existing.runs||0} last_result=${existing.last_result||'abhi nahi'}. Exact yahi confirm karo.`
      else if (existing) extra += `\nSCHEDULE NOT CONFIRMED: job local cache mein mila id=${existing.id} lekin DB load fail hua, DB verify nahi ho saka — pakka confirm mat karo, exact yehi batao.`
      else if (src && parsed?.next_run) {
        const { schedule:sch, persisted, mode, error } = await addScheduleConfirmed(src)
        extra += persisted
          ? `\nSCHEDULE CREATED by code (save confirmed, mode=${mode}): id=${sch.id} interval=${sch.interval_min||0}min next_run=${sch.next_run}. Confirm short: schedule set${sch.interval_min?`, har ${sch.interval_min} minute`:''}, job complete message yahin aayega. Id lazmi batao.${mode==='local-file-ephemeral'?' DB configured nahi hai, restart par job ja sakta hai — ye bhi batao.':''}`
          : `\nSCHEDULE NOT CONFIRMED: job local bana id=${sch.id} next_run=${sch.next_run} lekin DB save confirm nahi hua (${error||mode}) — restart par ja sakta hai. Pakka 'set kar diya' mat bolo, exact yehi batao.`
      }
      else extra += `\nSCHEDULE NOT CREATED: waqt parse nahi hua. Honestly batao ke job abhi nahi bana, exact waqt mango. Fake 'set kar diya' kabhi mat bolo.`
    }
  }
  // memory forget (code se)
  if (/(bhool jao|forget|memory.*(delete|hatao)|yaad.*hatao)/i.test(text)) {
    const quoted = (text.match(/["“]([^"”]{3,})["”]/) || [])[1]
    const kw = (text.match(/[A-Z]{3,}\d+/) || [])[0] || quoted ||
      text.replace(/bhool jao|forget( karo)?|memory se (delete|hatao)|yaad (se )?hatao|wali baat|ko|kar do|karo|please/gi, ' ').replace(/\s+/g, ' ').trim()
    if (kw.length < 3) extra += `\nMEMORY FORGET NOT DONE: konsi baat bhoolni hai clear nahi — owner se exact baat poochho, bhoolne ka fake confirm bilkul nahi.`
    else { const n = forgetMemory(kw)
      extra += n ? `\nMEMORY FORGET by code: ${n} entries removed matching "${kw}". Confirm short.`
                 : `\nMEMORY FORGET: "${kw}" se matching koi entry nahi mili — bhool gaye ka confirm mat karo, exact yehi batao.` }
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
      if (!writeAlive()) throw new Error('timeout — write execute nahi kiya')
      const fw = await executeWriteOnce(writeKey(['file', fname, content, turnFp]), `file:${fname}`, async () => {
        writeFileSync(join(dir,fname), content.endsWith('\n')?content:content+'\n','utf8'); return fname })
      extra += fw.duplicate
        ? `\nFILE CREATED by code (asal, pehle hi ban chuki thi — dobara nahi banayi): path=nexora-documents/${fname}. Owner ko yahi path batao.`
        : `\nFILE CREATED by code (asal): path=nexora-documents/${fname} size=${content.length} chars. Owner ko yahi path batao, koi aur path invent mat karo. Files screen mein dikhegi.`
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
        extra += `\nGMAIL DRAFTS LIST (asal, ids EXACT copy karo hyphen samet): ${JSON.stringify(sanitize(res)).slice(0,3500)}`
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
      else if (!writeAlive()) extra += '\nGMAIL DRAFT DELETE SKIPPED: timeout ho gaya tha, delete execute nahi kiya. Honestly batao.'
      else try { const dw = await executeWriteOnce(writeKey(['GMAIL_DELETE_DRAFT', did, turnFp]), 'gmail-draft-delete', () => composioExecute('GMAIL_DELETE_DRAFT',{draft_id:did},'gmail'))
        if (dw.duplicate) extra += `\nGMAIL DRAFT DELETED by code (pehle hi delete ho chuka tha is turn par — dobara execute nahi kiya): draft_id=${did}. Confirm karo id ke saath.`
        else { const res:any = dw.result
          if (res?.successful === false || res?.error) throw new Error(String(res.error||res.message||JSON.stringify(res)).slice(0,300))
          extra += `\nGMAIL DRAFT DELETED by code (permission Allow): draft_id=${did} result=${JSON.stringify(sanitize(res)).slice(0,600)}. Confirm karo id ke saath. Email send nahi hua.` }
      } catch(e:any){ extra += `\nGMAIL DRAFT DELETE FAILED: ${e.message}. Honestly batao.` }
      actionDone = true
    } else if (isCreate) {
      const subj = text.match(/subject\s*[:=]\s*["“]([^"”]+)["”]/i)?.[1] || text.match(/subject\s*[:=]\s*([^\n.]+)/i)?.[1]?.trim() || 'Nexora draft'
      const body = text.match(/body\s*[:=]\s*["“]([^"”]+)["”]/i)?.[1] || text.match(/body\s*[:=]\s*([^\n]+)/i)?.[1]?.trim() || text
      let recipient = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] || ''
      if (!recipient) try { const prof:any = await composioExecute('GMAIL_GET_PROFILE',{},'gmail'); recipient = (JSON.stringify(prof).match(/[\w.+-]+@[\w-]+\.[\w.]+/)||[''])[0] } catch {}
      if (!writeAlive()) { extra += '\nGMAIL DRAFT CREATE SKIPPED: timeout ho gaya tha, draft execute nahi kiya. Honestly batao.'; actionDone = true }
      else try { const cw = await executeWriteOnce(writeKey(['GMAIL_CREATE_EMAIL_DRAFT', subj, body, recipient, turnFp]), 'gmail-draft-create', () => composioExecute('GMAIL_CREATE_EMAIL_DRAFT',{subject:subj,body,...(recipient?{recipient_email:recipient}:{})},'gmail'))
        if (cw.duplicate) { extra += `\nGMAIL DRAFT CREATED by code (pehle hi ban chuka tha is turn par — doosra draft nahi banaya): subject="${subj}" cached=${cw.cachedNote || 'id confirm nahi'}. Owner ko batao draft pehle se mojood hai, naya id invent mat karo.`; actionDone = true }
        else { const res:any = cw.result
        if (res?.successful === false || res?.error) throw new Error(String(res.error||res.message||JSON.stringify(res)).slice(0,300))
        const findIds=(o:any,acc:string[]=[]):string[]=>{ if(!o||typeof o!=='object')return acc
          for(const [k,v] of Object.entries(o)){ if((k==='draft_id'||k==='id')&&typeof v==='string'&&v)acc.push(v); else findIds(v,acc) } return acc }
        const allIds=[...new Set([...findIds(res),...(JSON.stringify(res).match(/r-[A-Za-z0-9_-]{6,}/g)||[])])]
        const did = allIds.find(x=>x.startsWith('r-')) || allIds[0] || ''
        extra += `\nGMAIL DRAFT CREATED by code (permission Allow, SEND nahi hua): draft_id=${did} all_ids=${allIds.join(',')} subject="${subj}". Owner ko draft_id EXACT copy karke batao, ye asal id hai.` }
      } catch(e:any){ extra += `\nGMAIL DRAFT CREATE FAILED: ${e.message}. Honestly batao, fake id mat do.` }
      actionDone = true
    }
  }
  // composio routes: known read direct, generic read/write loop with permission gate
  const wantsData = isVerifyFollowUp || /mesg|msg|follower|following|dm|conversation|inbox|message|post|page|email|mail|profile|stats|kitne|kitny|check|batao|dikhao|connector|connected|connect hai|comment|insight|video|repo|issue|send|bhej|publish|upload|reply|create|draft|allow|tools?\b|how many/i.test(text) || /allow|haan kar do/i.test(text) && /post|draft|publish|send/i.test(prevText) || /connector|instagram/.test(prevText)
  if (wantsData && composioConfigured() && !actionDone) {
    let writeIntent = !isVerifyFollowUp && /\b(post|publish|send|bhej|bhejo|upload|reply|comment karo|create|bana do|banao|draft|delete|hatao|remove|update|likh do|save karo|dm karo|message karo|email karo|lagao|laga do)\b/i.test(text) && !/^(kitne|kitny|check|connected|status|dikhao|batao)\b/i.test(text.trim())
    // Ask -> owner approval follow-up: "allow karo/haan kar do" pichli write
    // request ko hi execute kare (deny phir bhi block). Asal request history se.
    let approvedFollowUp = false; let effRaw = text
    // "Approval dy diya, send krdo" bhi approval hai (2026-12-21 loop bug:
    // ye phrase match nahi hota tha, supervisor phir approval mangta tha).
    if (isApprovalPhrase(text) && !/["“][^"”]{2,}["”]/.test(text)) {
      // Stale-haan band: approval sirf tab jab FORAN pichla assistant
      // message approval/Allow maang raha tha. Purani write request par
      // aam "haan" ab execute nahi karegi.
      const prevAssistant = [...messages].slice(0,-1).reverse().find((m:any)=>m.role==='assistant' && typeof m.content==='string')
      const approvalPending = Boolean(prevAssistant && /allow karun|allow karo|permission|approval|kar dun\?|confirmation|bhejne|sent/i.test(String(prevAssistant.content)))
      const prevUser = approvalPending ? [...messages].slice(0,-1).reverse().find((m:any)=>m.role==='user' && typeof m.content==='string' && /\b(post|publish|send|bhej|upload|reply|draft|banao|lagao)\b|isi ko/i.test(m.content)) : null
      if (prevUser) { approvedFollowUp = true; writeIntent = true
        extra += `\nOWNER APPROVED pichli write request: "${String(prevUser.content).slice(0,300)}". Permission Ask thi, owner ne allow kar diya — ab execute hoga (Deny ho to phir bhi block).`
        // effective text platform detection ke liye prev request use karo
        effRaw = String(prevUser.content)
      }
    }
    const effText = effRaw
    const toolsCountIntent = !writeIntent && isToolsCountQuestion(effText)
    // Read sawal write nahi hai: "latest post dikhao / posts kitni hain"
    // par Ask-approval block ghalat tha. Explicit action verb ho to write.
    if (writeIntent && !approvedFollowUp && /kitne|kitni|kitny|dikhao|batao|check|latest|recent|status|connected|kya hai/i.test(text)
        && !/lagao|laga do|bhej do|bhejo|publish karo|post karo|upload karo|reply karo|comment karo|dm karo|message karo|email karo|create karo|bana do/i.test(text) && !isIgReplyIntent(text, prevText))
      writeIntent = false
    // Skills setup: har asal connector task se pehle COMPOSIO_SEARCH_TOOLS
    // meta tool — skill plan/pitfalls jawab mein aata hai, supervisor
    // usi ko follow karta hai. Count/connected-status sawal par nahi
    // (wahan asal listed count code deta hai, search quota zaya nahi).
    let skillPlan: ComposioSkillPlan | null = null
    if (!toolsCountIntent && !/^(kitne|kitny|how many)?\s*(connectors?|apps?)\s*(connected|connect hai|hain)?[?.!]?$/i.test(effText.trim())) {
      const apps = ['instagram','facebook','gmail','tiktok','github','youtube','pinterest','linkedin','reddit','slack','notion','shopify','wordpress','telegram','discord']
        .filter(a=>new RegExp(a==='gmail'?'gmail|email|mail':a,'i').test(effText))
      try { skillPlan = await composioSearchTools(skillUseCase(effText, apps))
        extra += composioSkillNote(skillPlan)
      } catch(e:any){ logError('skill-search', e.message)
        extra += `\nCOMPOSIO SKILL SEARCH FAILED honestly: ${e.message}. Skill plan nahi aya — plan/steps invent mat karo, maujooda tool evidence se hi jawab do.` }
    }
    const routedPlatforms = new Set<string>()
    // Sample/sentinel summary ko "(real data)" label sakht band.
    const toolNote = (tool:string,res:any)=>{ const s=summarizeTool(tool,res)
      return s.startsWith('SAMPLE/SENTINEL') ? `\nCOMPOSIO ${tool} (sample/sentinel data, real BILKUL nahi): ${s}` : `\nCOMPOSIO ${tool} (real data, answer from this only): ${s}` }
    const followListIntent = /following|followers/i.test(routeText) && /list|naam|username|kon kon|kaun kaun|dikhao/i.test(routeText)
    // Instagram last-conversation reply (2026-12-21 screenshot loop):
    // "isi ko reply send kro" mein platform naam nahi hota tha, generic
    // route miss, approval ke baad bhi send nahi hota tha. Ab asal
    // chain: last conversation -> doosra participant recipient -> naam
    // resolve -> Ask par ek approval, approval/Allow par asal send.
    let igReplyHandled = false
    const igReplyIntent = isIgReplyIntent(effText, prevText)
    if (igReplyIntent) writeIntent = true
    if (igReplyIntent) {
      igReplyHandled = true; routedPlatforms.add('instagram')
      const replyText = effText.match(/["“]([^"”]{1,500})["”]/)?.[1]?.trim() || ''
      if (!replyText) extra += '\nIG REPLY: bhejna kya hai wo exact text nahi mila. Owner se sirf message text mango, approval dobara mat mango, send nahi hua.'
      else try {
        const [convRes, ownRes] = await Promise.all([
          composioExecute('INSTAGRAM_LIST_ALL_CONVERSATIONS',{limit:10},'instagram'),
          composioExecute('INSTAGRAM_GET_USER_INFO',{},'instagram').catch(()=>null),
        ])
        const convId = latestConversationId(convRes)
        const ownId = igOwnId(ownRes)
        const pids = igParticipantIds(convRes)
        const recipientId = ownId ? (pids.find(id=>id!==ownId) || '') : (pids.length===1 ? pids[0] : '')
        if (!convId || !recipientId) extra += `\nIG REPLY FAILED honestly: last conversation ka recipient resolve nahi hua (conversation_id=${convId||'nahi mila'}, participants=${pids.join(',')||'nahi mile'}, own_id=${ownId||'confirm nahi'}). Send nahi hua, naam/recipient invent mat karo, approval dobara mat mango — exact ye wajah batao.`
        else {
          let recipName = ''
          try { recipName = igUsernameOf(await composioExecute('INSTAGRAM_GET_USER_INFO',{ig_user_id:recipientId},'instagram')) } catch {}
          const who = recipName ? `@${recipName}` : `participant id ${recipientId} (naam resolve nahi hua, naam invent mat karo)`
          const perm = load().permissions['instagram']?.write || 'ask'
          if (perm === 'deny') extra += `\nWRITE BLOCKED: instagram write permission Deny hai, ${who} ko "${replyText}" send nahi hua. Owner ko batao.`
          else if (perm === 'ask' && !approvedFollowUp) extra += `\nWRITE APPROVAL REQUIRED: instagram last conversation ${who} ko exact ye bhejna hai: "${replyText}". Abhi send nahi hua. Owner se ek line poochho: "Allow karun to abhi ${who} ko ye bhej dun?"`
          else if (!writeAlive()) extra += '\nIG REPLY SKIPPED: timeout ho gaya tha, send execute nahi kiya. Honestly batao, approval dobara mat mango.'
          else {
            const gw = await executeWriteOnce(writeKey(['INSTAGRAM_SEND_TEXT_MESSAGE',recipientId,replyText,turnFp]), 'instagram-send-text',
              () => composioExecute('INSTAGRAM_SEND_TEXT_MESSAGE',{recipient_id:recipientId,text:replyText},'instagram'))
            if (gw.duplicate) extra += `\nWRITE EXECUTED INSTAGRAM_SEND_TEXT_MESSAGE (pehle hi is turn par bhej chuka tha — dobara nahi bheja): ${who} ko "${replyText}". Confirm karo, doosri dafa ka dawa mat karo.`
            else { const res:any = gw.result
              if (res?.successful === false || res?.error) throw new Error(String(res.error||res.message||JSON.stringify(res)).slice(0,300))
              extra += `\nWRITE EXECUTED INSTAGRAM_SEND_TEXT_MESSAGE (permission ${approvedFollowUp?'Ask, owner ne approval de diya':'Allow'}): ${who} ko exact "${replyText}" bhej diya, conversation_id=${convId}, result=${JSON.stringify(sanitize(res?.data??res)).slice(0,300)}. Owner ko confirm karo ke bhej diya, approval dobara bilkul mat mango.` }
          }
        }
      } catch(e:any){ extra += `\nWRITE FAILED INSTAGRAM_SEND_TEXT_MESSAGE: ${e.message}. Send nahi hua — exact wajah batao, fake sent kabhi mat bolo, approval dobara mat mango.` }
    }
    if (!writeIntent && !toolsCountIntent && !igReplyHandled) {
      // Multi-tool read routing: ek sawal = jitne tools chahiyein, chain
      // IDs ke saath (FB page_id, GitHub repos list, Gmail unread query).
      const jobs: Array<[string,any,string?]> = []
      // DM intent + follow-up context: "last conversation batao" mein
      // platform na ho magar pichli baat Instagram ki ho to bhi asal DM
      // tool chalega — pehle route miss par model contacts gharta tha.
      const dmIntent = /\bdm\b|conversation|inbox|kis se baat|baat hui|last chat/i.test(routeText)
        || (/\bmessage\b/i.test(routeText) && /instagram|insta|\big\b/i.test(routeText + ' ' + prevText))
      const igContext = /instagram|insta|\big\b/i.test(routeText) || (dmIntent && /instagram|insta|\big\b/i.test(prevText))
      if (igContext) { routedPlatforms.add('instagram')
        jobs.push(['INSTAGRAM_GET_USER_INFO',{}])
        if (!dmIntent && /post|media|reel|photo|caption|recent|latest/i.test(routeText)) jobs.push(['INSTAGRAM_GET_USER_MEDIA',{limit:5}])
        if (dmIntent) jobs.push(['INSTAGRAM_LIST_ALL_CONVERSATIONS',{limit:10}])
      }
      if (/facebook|\bfb\b|\bpage\b/i.test(routeText)) { routedPlatforms.add('facebook')
        jobs.push(['FACEBOOK_GET_USER_PAGES',{}])
      }
      if (/gmail|email|mail/i.test(routeText)) { routedPlatforms.add('gmail')
        const unread=/unread|nahi parhi|na parhi/i.test(routeText)
        jobs.push(['GMAIL_FETCH_EMAILS', unread?{max_results:25,query:'is:unread in:inbox'}:{max_results:10,query:'in:inbox'}])
        if (/kul|total|kitni emails|kitne emails|profile/i.test(routeText)) jobs.push(['GMAIL_GET_PROFILE',{}])
      }
      if (/tiktok/i.test(routeText)) { routedPlatforms.add('tiktok')
        jobs.push(['TIKTOK_GET_USER_STATS',{}])
        if (/username|bio|profile|naam/i.test(routeText)) jobs.push(['TIKTOK_GET_USER_BASIC_INFO',{}])
      }
      if (/github|repo/i.test(routeText)) { routedPlatforms.add('github')
        jobs.push(['GITHUB_GET_THE_AUTHENTICATED_USER',{}])
        if (/repo|naam|list/i.test(routeText)) jobs.push(['GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER',{per_page:100,sort:'updated',direction:'desc'}])
      }
      if (jobs.length) {
        const results = await Promise.allSettled(jobs.map(([tool,args])=>composioExecute(tool,args)))
        let fbPageId = ''; let igConvId = ''; let igConvFailed = false; let igConvRes:any=null; let igOwnRes:any=null
        results.forEach((r,i)=>{
          const tool=jobs[i][0]
          if (r.status==='fulfilled') {
            extra += toolNote(tool,r.value)
            if (tool==='FACEBOOK_GET_USER_PAGES') fbPageId = String(((r.value as any)?.data?.response_data?.data||[])[0]?.id||'')
            if (tool==='INSTAGRAM_LIST_ALL_CONVERSATIONS'){ igConvId = latestConversationId(r.value); igConvRes=r.value }
            if (tool==='INSTAGRAM_GET_USER_INFO') igOwnRes=r.value
            if (tool==='GMAIL_FETCH_EMAILS' && /unread/i.test(text)) {
              const n=((r.value as any)?.data?.messages||[]).length
              extra += `\nUNREAD COUNT NOTE: ${n>=25?'kam az kam 25 unread hain (fetch cap 25, exact count is tool se nahi milta — "25+" bolo, exact invent mat karo)':`exact ${n} unread hain`}.`
            }
          } else { if (tool==='INSTAGRAM_LIST_ALL_CONVERSATIONS') igConvFailed = true
            extra += `\nCOMPOSIO ${tool} failed honestly: ${(r.reason as any)?.message||r.reason}. Say exact limit, offer alternative.` }
        })
        // IG DM chain (asal fix): conversation list mein message text
        // nahi hota — sab se last conversation ke asal messages
        // LIST_ALL_MESSAGES se fetch karo, participants ke liye
        // GET_CONVERSATION bhi. Na mile to exact ek-line limit, invent
        // band, aur "access nahi" keh kar phir ID/date dena bhi band:
        // jo partial data aya hai wahi ek saath consistent bolo.
        if (dmIntent && igContext) {
          if (igConvId) {
            const chain: Array<[string,any]> = [
              ['INSTAGRAM_LIST_ALL_MESSAGES',{conversation_id:igConvId,limit:10}],
              ['INSTAGRAM_GET_CONVERSATION',{conversation_id:igConvId}],
            ]
            const cr = await Promise.allSettled(chain.map(([tool,args])=>composioExecute(tool,args,'instagram')))
            const chainRes:any[]=[]
            cr.forEach((r,i)=>{ if (r.status==='fulfilled'){ extra += toolNote(chain[i][0],r.value); chainRes.push(r.value) }
              else extra += `\nCOMPOSIO ${chain[i][0]} failed honestly: ${(r.reason as any)?.message||r.reason}. ${chain[i][0]==='INSTAGRAM_LIST_ALL_MESSAGES'?'Message text fetch nahi hua — koi message invent mat karo, sirf conversation list wala asal hissa aur ye ek line limit bolo.':'Participants detail fetch nahi hui — naam invent mat karo.'}` })
            // IDs se naam resolve karo — sirf IDs de kar rukna band.
            const pids = igParticipantIds(igConvRes, ...chainRes)
            if (pids.length) {
              const rr = await Promise.allSettled(pids.map(id=>composioExecute('INSTAGRAM_GET_USER_INFO',{ig_user_id:id},'instagram')))
              const rows = rr.map((r,i)=> r.status==='fulfilled'
                ? { id:pids[i], username:igUsernameOf(r.value) }
                : { id:pids[i], error:String((r.reason as any)?.message||r.reason).slice(0,160) })
              extra += `\n${resolvedParticipantsNote(rows, igOwnId(igOwnRes))}`
            }
          } else if (!igConvFailed) {
            extra += '\nDM MESSAGES FETCH NAHI HUE: conversation list mein koi asal conversation_id nahi mila, is liye messages fetch nahi ho sake. Koi contact ya message invent mat karo, sirf ek line exact limit bolo.'
          } else {
            extra += '\nDM MESSAGES FETCH NAHI HUE: conversation list tool fail hua (exact error upar hai), messages fetch nahi ho sake. Koi contact, message, ID ya date invent mat karo, sirf ek line exact limit bolo.'
          }
        }
        // FB chain: page_id mil gaya to detail/posts bhi asal fetch karo
        if (fbPageId && /detail|follower|fan|category|about|insight|post/i.test(routeText)) {
          const chain: Array<[string,any]> = [['FACEBOOK_GET_PAGE_DETAILS',{page_id:fbPageId}]]
          if (/post/i.test(routeText)) chain.push(['FACEBOOK_GET_PAGE_POSTS',{page_id:fbPageId,limit:5}])
          const cr = await Promise.allSettled(chain.map(([tool,args])=>composioExecute(tool,args,'facebook')))
          cr.forEach((r,i)=>{ if (r.status==='fulfilled') extra += toolNote(chain[i][0],r.value); else extra += `\nCOMPOSIO ${chain[i][0]} failed honestly: ${(r.reason as any)?.message||r.reason}. Ye detail invent mat karo.` })
        }
      }
    }
    // Generic loop: koi bhi connected app, tool keyword-score se chuno.
    const PLATFORMS: Array<[RegExp,string]> = [[/instagram|insta|\big\b/i,'instagram'],[/facebook|\bfb\b/i,'facebook'],[/gmail|email|mail/i,'gmail'],[/tiktok/i,'tiktok'],[/github|repo/i,'github'],[/youtube/i,'youtube'],[/pinterest/i,'pinterest'],[/linkedin/i,'linkedin'],[/reddit/i,'reddit'],[/slack/i,'slack'],[/notion/i,'notion'],[/shopify/i,'shopify'],[/wordpress/i,'wordpress'],[/telegram/i,'telegram'],[/discord/i,'discord'],[/drive/i,'googledrive'],[/calendar/i,'googlecalendar'],[/sheets?/i,'googlesheets']]
    const plats = PLATFORMS.filter(([re,slug])=>!(igReplyHandled&&slug==='instagram')&&re.test(isVerifyFollowUp ? routeText : effText)).slice(0,5)
    if (plats.length > 1) extra += `\nMULTI-PLATFORM SEQUENCE (${plats.map(([,x])=>x).join(', ')}): har platform ka result ya exact error alag line mein do, sequence mein koi platform chhodo mat, jis ka data nahi aya us ka exact error/limit bolo — doosri platform ka data us ki jagah invent mat karo.`
    for (const [, slug] of plats) {
      if (toolsCountIntent) continue // count sawal par random tool nahi, sirf asal listed count neeche
      if (!(writeIntent || !routedPlatforms.has(slug) || followListIntent)) continue
      try {
        const acc = await composioAccounts()
        const isOn = acc.some((a:any)=>a.toolkit===slug && a.status==='ACTIVE')
        if (!isOn) extra += `\n${slug} connected nahi hai. Honestly batao ke Connectors page se one-click connect karein, fake data kabhi nahi.`
        else {
          const { tools } = await composioTools(slug)
          const words = effText.replace(/["“][^"”]*["”]/g,' ').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>3)
          const WRITE_RE = /CREATE|SEND|POST|PUBLISH|REPLY|UPLOAD|UPDATE|DELETE|ADD|SET/
          const scored = tools.map((t:any)=>{ const hay=(t.slug+' '+t.description).toLowerCase(); let sc=words.filter(w=>hay.includes(w)).length; if(writeIntent && WRITE_RE.test(t.slug)) sc+=3; if(!writeIntent && WRITE_RE.test(t.slug)) sc-=3
            // Skill plan ke primary tools sab se pehle, related us ke baad.
            if(skillPlan?.primary.includes(t.slug)) sc+=12; else if(skillPlan?.related.includes(t.slug)) sc+=5
            if(/draft/i.test(effText) && /CREATE.*DRAFT|DRAFT.*CREATE/.test(t.slug)) sc+=6
            if(followListIntent && /FOLLOW/.test(t.slug)) sc+=6
            if(/DELETE/.test(t.slug) && !/delete|hatao|remove/i.test(effText.replace(/["“][^"”]*["”]/g,' '))) sc-=6
            return {t,sc} }).sort((a:any,b:any)=>b.sc-a.sc)
          let pick = scored[0]?.t
          // Skill chain ho to final write tool plan ka aakhri step hai,
          // keyword-score wala pick nahi (resolve step pick ho sakta tha).
          const chain = writeIntent ? skillChain(skillPlan, slug, tools) : []
          if (chain.length >= 2) pick = chain[chain.length-1]
          if (writeIntent && !(pick && scored[0].sc > 0)) {
            const perm = load().permissions[slug]?.write || 'ask'
            if (perm === 'deny') extra += `\nWRITE BLOCKED: ${slug} write permission Deny hai. Execute bilkul nahi kiya. Owner ko batao.`
            else if (perm === 'ask' && !approvedFollowUp) extra += `\nWRITE APPROVAL REQUIRED: ${slug} par write permission Ask hai. Execute nahi kiya. Exact content dikha kar poochho: "Allow karun to abhi kar dun?"`
            else extra += `\nWRITE: ${slug} ka koi matching tool nahi mila. Honestly batao, fake success kabhi nahi.`
          }
          if (!writeIntent && !(pick && scored[0].sc > 0))
            extra += `\nNO MATCHING TOOL ${slug}: is sawal ke liye koi matching read tool nahi mila, data fetch nahi hua. Naam/number/count invent bilkul mat karo, saaf limit bolo.`
          else if (!writeIntent && followListIntent && pick && !/follow/i.test(pick.slug+' '+pick.description))
            extra += `\nFOLLOW LIST TOOL NAHI MILA ${slug}: following/followers ki naam list dene wala tool is access mein nahi mila, list fetch nahi hui. Ek bhi username/naam invent mat karo; sirf asal count (agar data mein hai) aur ye limit bolo.`
          if (pick && scored[0].sc > 0) {
            if (writeIntent) {
              const perm = load().permissions[slug]?.write || 'ask'
              if (perm === 'deny') extra += `\nWRITE BLOCKED: ${slug} write permission Deny hai. Execute bilkul nahi kiya. Owner ko batao permission Deny hai, Connectors page se Allow karein to hoga.`
              else if (perm === 'ask' && !approvedFollowUp) extra += `\nWRITE APPROVAL REQUIRED: tool ${pick.slug} ready hai lekin permission Ask hai. Execute nahi kiya. Owner se ek line mein poochho: "Allow karun to abhi ${slug} par ye kar dun?" Exact content jo bhejna/post karna hai wo dikhao.`
              else {
                const quoted = effText.match(/["“]([^"”]{2,500})["”]/)?.[1] || effText.split(/:\s*/).slice(1).join(': ') || effText
                const subjM = effText.match(/subject[:\s]+["“]([^"”]+)["”]/i)?.[1] || effText.match(/subject[:\s]+([^,\n]+)/i)?.[1]?.trim()
                const bodyM = effText.match(/body[:\s]+["“]?([^"”\n]+)["”]?/i)?.[1]?.trim()
                const buildArgs = (tool:any, prev:any[] = []) => {
                  const a:any = {}
                  for (const k of (tool.params||[])) {
                    if (k==='user_id' || k==='is_html') continue
                    const chained = prev.length ? chainedValue(k, prev) : undefined
                    if (chained!==undefined && (/draft_id|_id$|^id$|^sha$/.test(k))) a[k]=chained
                    else if (/draft_id|_id$|^id$/.test(k)) { const m=effText.match(/r-[A-Za-z0-9_-]{6,}/)?.[0] || effText.match(/\bid\s*[:=]\s*([A-Za-z0-9_-]{6,})/i)?.[1]; if(m) a[k]=m }
                    else if (/image_url|video_url|media_url|^url$|link/.test(k)) { const m=effText.match(/https?:\/\/\S+/); if(m) a[k]=m[0] }
                    else if (/text|message|content|caption|body|description|comment/.test(k)) a[k]=bodyM||quoted
                    else if (/title|subject|name/.test(k)) a[k]=(subjM||quoted).slice(0,120)
                    else if (/recipient|to|email|username|user_id|channel|page_id/.test(k)) { const m=effText.match(/@[\w.]+|[\w.+-]+@[\w-]+\.[\w.]+/); if(m) a[k]=m[0] }
                    else if (/^owner$/.test(k)) { const m=effText.match(/\b([\w.-]+)\/([\w.-]+)\b/); if(m) a[k]=m[1] }
                    else if (/^repo(sitory)?$/.test(k)) { const m=effText.match(/\b([\w.-]+)\/([\w.-]+)\b/); if(m) a[k]=m[2] }
                    else if (/^path$|^branch$/.test(k)) { const m=effText.match(/\b[\w.-]+(?:\/[\w.-]+)+\.[a-z]{1,5}\b/i); if(m && k==='path') a[k]=m[0]; else if(k==='branch') a[k]='main' }
                    else if (/max_results|limit|count/.test(k)) a[k]=5
                  }
                  return a
                }
                const args:any = buildArgs(pick)
                try {
                  // Skill chain ke pehle steps asal order mein: resolve
                  // (read) seedha, darmiyani write (masalan IG container)
                  // write-once guard se — fail ho to final write bilkul
                  // nahi, blind retry nahi, partial sach note hoga.
                  if (chain.length >= 2) {
                    const prev:any[] = []
                    for (const step of chain.slice(0,-1)) {
                      if (!writeAlive()) throw new Error('timeout — skill chain rok di, final write execute nahi kiya')
                      const stepArgs = buildArgs(step, prev)
                      let res:any
                      if (SKILL_WRITE_RE.test(step.slug)) {
                        const gw = await executeWriteOnce(writeKey([step.slug, stepArgs, turnFp]), step.slug, () => composioExecute(step.slug, stepArgs, slug))
                        if (gw.duplicate) throw new Error(`${step.slug} is turn par pehle shuru ho chuka tha, result confirm nahi — chain rok di, dobara execute nahi kiya`)
                        res = gw.result
                      } else res = await composioExecute(step.slug, stepArgs, slug)
                      prev.push(res)
                      extra += `\nSKILL STEP DONE ${step.slug}: ${summarizeTool(step.slug,res)}`
                    }
                    Object.assign(args, buildArgs(pick, prev))
                    extra += `\nSKILL CHAIN: plan ke ${chain.length} steps mein se pehle ${chain.length-1} ho gaye, ab final ${pick.slug} chalega asal chained ID/SHA ke saath.`
                  }
                  // Gmail draft/send ko recipient chahiye: na diya ho to apna
                  // profile email khud bharo (selftest jaisa), owner se mat poochho.
                  const rk=(pick.params||[]).find((k:string)=>/recipient/.test(k))
                  if(slug==='gmail' && rk && !args[rk]){ try{ const prof:any=await composioExecute('GMAIL_GET_PROFILE',{},'gmail'); const em=(JSON.stringify(prof).match(/[\w.+-]+@[\w-]+\.[\w.]+/)||[''])[0]; if(em) args[rk]=em }catch{} }
                  if (!writeAlive()) throw new Error('timeout — write execute nahi kiya')
                  const gw = await executeWriteOnce(writeKey([pick.slug, args, turnFp]), pick.slug, () => composioExecute(pick.slug, args, slug))
                  if (gw.duplicate) extra += gw.unknown
                    ? `\nWRITE UNKNOWN ${pick.slug}: ye write is turn par pehle shuru ho chuki thi, result confirm nahi — dobara execute bilkul nahi kiya. Owner ko saaf batao ke pehle check kar lein, success ka dawa mat karo.`
                    : `\nWRITE EXECUTED ${pick.slug} (pehle hi execute ho chuka tha is turn par — dobara nahi chalaya): ${gw.cachedNote || ''}. Result confirm karo, doosri dafa hone ka dawa mat karo.`
                  else { const res:any = gw.result; extra += `\nWRITE EXECUTED ${pick.slug} (permission ${approvedFollowUp?'Ask, owner ne Allow kar diya':'Allow'}): ${summarizeTool(pick.slug,res)}. Result confirm karo id ke saath agar hai. Permission flip ki baat bilkul mat karo — kaam ho gaya hai.` } }
                catch(e:any){ extra += `\nWRITE FAILED ${pick.slug}: ${e.message}. Honestly exact wajah batao, fake success kabhi nahi.` }
              }
            } else if (/CREATE|SEND|POST|PUBLISH|REPLY|UPLOAD|UPDATE|DELETE|ADD|SET/.test(pick.slug)) {
              // Read sawal par write tool gate: score jo bhi ho, execute nahi.
              extra += `\nNO MATCHING TOOL ${slug}: read sawal ke liye sirf write tool mila (${pick.slug}), execute bilkul nahi kiya. Data invent mat karo, saaf limit bolo.`
            } else if (followListIntent && !/follow/i.test(pick.slug+' '+pick.description)) {
              // Follow-list sawal par ghair-follow tool dobara chala kar
              // list ka jhoota impression nahi dena; note upar lag gaya.
            } else {
              try { const res:any = await composioExecute(pick.slug, {}, slug); extra += toolNote(pick.slug,res) }
              catch(e:any){ extra += `\nCOMPOSIO ${pick.slug} failed honestly: ${e.message}.` }
            }
          }
        }
      } catch(e:any){ logError('tool-loop', e.message); extra += `\nCOMPOSIO ${slug} tool-loop failed honestly: ${e.message}. Is platform ka data invent mat karo.` }
    }
    // Tools kitne/list: catalog meta count inflated tha (live: Instagram
    // 33 vs listed 16, GitHub 1310 unverified). Asal listed count code
    // /tools list gin kar dega, har mentioned platform ka, exact error ke saath.
    if (toolsCountIntent) {
      // "each/every/har connector" = saaray connected, warna mentioned
      // platform, warna saaray connected (slice cap nahi — har ek).
      let slugs = wantsAllConnectorsTools(effText) ? [] : plats.map(([, x]) => x)
      const rows = await connectedToolsCounts(slugs.length ? slugs : undefined).catch((e:any)=>[{slug:'connected apps',error:e.message}])
      if (rows.length) extra += `\n${toolsCountNote(rows)}\nJawab mein har connector ka naam + exact count alag line mein do, kul total bhi do. "Pata nahi / confirm nahi" sirf usi connector par bolo jis ka error upar likha hai.`
      else extra += '\nTOOLS COUNT: koi connected app nahi mili. Count invent mat karo, saaf bolo pehle Connectors page se connect karein.'
      // Naam list manga ho to asal slugs bhi (count ke saath, invent band)
      if (/list|naam|names?|dikhao/i.test(effText)) {
        for (const r of rows) if (typeof r.count==='number') {
          const t = await composioTools(r.slug).catch(()=>null)
          if (t?.ok) extra += `\nTOOLS LIST ${r.slug} (${r.count}): ${t.tools.map((x:any)=>x.slug).join(', ')}`
        }
      }
    }
  } else if (wantsData && !composioConfigured()) {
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
  // Routing miss par invent band: data sawal tha magar koi tool result/
  // failure/block note nahi aya (platform pehchana nahi gaya, tool nahi
  // mila, ya route hi nahi hua) to model khaali haath invent karta tha.
  const connectedOnlyQ = /connector|connected|connect hai/i.test(text) && !/follower|following|post|email|mail|repo|dm|message|profile|stats/i.test(text)
  if (wantsData && !actionDone && !connectedOnlyQ
      && !/COMPOSIO|WRITE EXECUTED|WRITE FAILED|WRITE BLOCKED|APPROVAL REQUIRED|NO MATCHING TOOL|FOLLOW LIST TOOL|TOOLS COUNT|connected nahi hai|setup_required|WEB SEARCH RESULTS|SCHEDULE (CREATED|VERIFIED|DELETED|NOT)|GMAIL DRAFT|FILE CREATED/.test(extra))
    extra += '\nNO TOOL DATA (routing miss): agar ye sawal connected app/account ke data ka hai to is turn mein us ka asal tool data NAHI aya. Koi username, naam, count, number, id, status ya list invent bilkul mat karo aur success ka dawa bhi nahi. Saaf ek line bolo ke data nahi mila — platform ka naam chahiye ho ya connect karna pare to wahi mango.'
  if (/bara task|carousel|slides|post tayyar|research karke|plan banao/i.test(text))
    extra += '\nBIG TASK: blank sub-agents banao (research, work, review), har ek ka role/goal/instructions likho internally, review karke final clean output do. Post lagana ho to exact content approval zaroor.'
  // Fake list band: following/followers ke naam tool data mein na hon to
  // model usernames invent karta tha, pehle sorry phir fake list.
  if (/following|followers/i.test(text) && /list|naam|username|kon kon|kaun kaun|dikhao/i.test(text))
    extra += '\nSTRICT FACT: following/followers ke naam SIRF wohi bolo jo tool data mein asal list ke tor par aaye hon. Apna username ya count list nahi hai. List data mein na ho to ek bhi username/naam invent bilkul mat karo, example list bhi nahi, sorry ke baad list sakht band hai — sirf asal count (agar hai) aur ek line limit.'
  // DM strict fact: contact naam/message sirf tool data se; na ho to ek
  // line exact limit. "Access nahi" + phir ID/date contradiction band —
  // partial data aya hai to wahi ek saath consistent bolo.
  if (/\bdm\b|conversation|inbox|kis se baat/i.test(text) || (/\bmessage\b/i.test(text) && /instagram|insta/i.test(text + ' ' + prevText)))
    extra += '\nSTRICT DM FACT: last conversation ka contact naam aur message SIRF upar wale DM tool data (conversations/messages) se bolo. Naam ya message tool data mein na ho to ek bhi contact/message invent bilkul mat karo, example bhi nahi — jo asal hissa aya hai (date/ID/count) wahi bolo aur saath ek line exact limit ke naam/message kyun nahi mila. Pehle "access nahi hai" kehna aur phir ID/date dena sakht band hai. Sample/sentinel value asal contact kabhi nahi hai.'
  if (/sorry|can't provide|cannot provide/i.test(text))
    extra += '\nSTRICT: jawab mein sorry/cannot provide ke baad koi list ya data mat do. Ya asal data do, ya ek line limit.'
  const sys = {role:'system', content: SUPERVISOR_SYSTEM + extra}
  const rest = messages.filter(m=>m.role!=='system')
  // Grounding scope: connector/account/data turn ya tool/web evidence aya
  // ho tabhi jawab evidence se bandha jayega; aam guftagu/math free hai.
  // Evidence = tool notes + owner ke apne alfaaz (purane assistant jawab
  // nahi, warna purana invent khud ko sach sabit kar dega).
  const userText = messages.filter((m:any)=>m.role==='user').map((m:any)=>typeof m.content==='string'?m.content:'').join('\n')
  const scoped = /instagram|insta|facebook|gmail|tiktok|github|youtube|pinterest|linkedin|reddit|slack|notion|shopify|wordpress|telegram|discord|connector|follower|following|\bdm\b|conversation|inbox|email|mail|repo|account|profile|draft|\bmodel\b|provider|alibaba|modelscope|groq/i.test(text + ' ' + prevText)
    || /COMPOSIO|WRITE EXECUTED|WRITE FAILED|WRITE BLOCKED|APPROVAL REQUIRED|NO TOOL DATA|WEB SEARCH RESULTS|CONNECTED APPS|TOOLS COUNT/.test(extra)
  return { messages: [sys, ...rest], evidence: extra + '\n' + userText, scoped }
}
export async function enrichMessages(messages:Array<{role:string;content:any}>) {
  return (await enrichWithGrounding(messages)).messages
}
export async function nexoraStatus(){
  let accounts:any[]=[]; try{ accounts=await composioAccounts() }catch{}
  const s=load()
  let sel:any=null, act:any=null
  try { const ms = await import('./model-selection'); sel = await ms.getSelection(); act = await ms.getActual() } catch {}
  return {ok:true, brain:'nexora-supervisor', composio_configured:composioConfigured(),
    composio_skills:'COMPOSIO_SEARCH_TOOLS meta tool se har connector task par asal skill plan (steps+pitfalls) aata hai, install nahi hoti',
    connected: accounts.filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit),
    accounts, memory_count:s.memory.length, permissions:s.permissions, schedules:s.schedules,
    internet:'free web search on', sub_agents:'blank, supervisor-created, background dispatch har task/info par', bg_tasks:listBgTasks().slice(0,10), persistence:persistenceMode(), providers:{selected:sel, actual:act, fallback:'groq', modelscope:{configured:!!process.env.MODELSCOPE_API_KEY, base_url:'https://api-inference.modelscope.ai/v1', model:'deepseek-ai/DeepSeek-V4.1-Flash-1017', magicube_per_call:0.5, benchmark_tok_s:130.7}}}
}

// ---- Background sub-agent dispatch (supervisor free, worker background) ----
export function needsBackgroundAgent(text:string, hasAttachment=false){
  const t=String(text||'').trim()
  if (hasAttachment) return true
  if (!t) return false
  // Greeting / small-talk / short ack = supervisor seedha jawab, agent nahi.
  // Honorific lazmi qabool: "Assalamualaikum Ustad Ji" par bg agent lag
  // jata tha (screening 4/5) — greeting ke baad Ustad Ji/sir/bhai waghera
  // aur halki khairiyat (kaise hain) bhi direct hai, kaam nahi.
  const honorific = '(\\s+(ustad\\s*ji|ustad|sir|bhai|janab|pandyy|pandy|nexora))?'
  if (new RegExp(`^(hi|hello|hey|salaam|assalamualaikum|assalam o alaikum|aoa|acha|hn|haan|yes|no|nahi|ok|okay|theek hai|shukriya|thanks|thank you|good( morning| evening| night)?|subah bakhair|wah|zabardast|bye|allah hafiz)${honorific}([,.]?\\s+(theek hai|hn|haan|ok|acha|kaise hain|kaisay hain|kaise ho|kya haal hai|kya hal hai))?[.!? ]*$`,'i').test(t)) return false
  // Pure arithmetic / code-recall follow-up = direct jawab, bg nahi:
  // "code batao" mein batao par bg ack+filler phir doosra jawab aata tha
  // (dual-answer). Platform/tool ka zikr ho to ye guard nahi lagta.
  if (!/instagram|facebook|gmail|tiktok|github|connector|email|mail|post|story|reel|draft|file|schedule|reminder|job|search|web|account|profile|repo/i.test(t)
      && (/\b(tripled|doubled|halved|divided|multiplied|plus|minus|add|subtract|multiply|divide|jama|ghata|taqseem|zarb)\b/i.test(t) && /\d/.test(t)
          || /\bcode\b[^.]{0,40}\b(batao|bata|yaad|kya tha|repeat)\b/i.test(t)
          || /\b(yaad hai|yaad karo|pichla jawab|previous answer|last answer)\b/i.test(t))) return false
  // Short action bhi asal kaam hai: "draft banao" / "story lagao" pehle
  // length<=12 par direct chala jata tha, supervisor block hota tha.
  // Action verb ho to hamesha bg, chahe message kitna hi chhota ho.
  if (/\b(banao|bana do|lagao|laga do|bhejo|bhej do|post karo|publish|upload|draft|story|reel|likho|likh do|check karo|search karo|dhoondo|delete|hatao|schedule|reminder|send|create|fix karo|batao|dikhao|kitne|kitny|kitni)\b/i.test(t)) return true
  if (t.length<=12 && !/\?|repo|post|email|mail|account|profile/i.test(t)) return false
  return true // har task/info = instantly sub-agent
}
// Agent naam leak band — sab paths (worker result, ack, direct stream,
// status API): "Agent-1", space wala "Agent 1", "sub-agent ne kiya"
// attribution kabhi user ko nahi. Capability ki baat mein lafz sub-agent
// reh sakta hai, sirf naam/attribution girta hai.
export function stripAgentLeak(t:string){
  return String(t||'')
    .replace(/^.*\bagent[-\s]?\d+\b[^\n]*(done|complete|result|report)[^\n]*\n+/gim,'')
    .replace(/^\s*(agent[-\s]?\d+|sub[-\s]?agent|worker|reviewer)\s*(result|report|output)?\s*[:\-—]\s*/gim,'')
    .replace(/\bagent[-\s]?\d+\s*(result)?:?/gi,'')
    .replace(/\b(sub[-\s]?agent|worker agent|reviewer agent)\s+(ne|ka|ki|se)\s+/gi,'')
    .replace(/\(\s*(sub[-\s]?agent|agent[-\s]?\d+)[^)]*\)/gi,'')
    .replace(/[ \t]{2,}/g,' ').replace(/\n{3,}/g,'\n\n').trim()
}
// Worker validation: ack/promise result nahi hai. "Check karke batata
// hoon / kar dunga / working" wala jawab reject — retry ya honest fail,
// promise kabhi final result ban kar chat mein nahi jayega.
export function validateWorkerResult(text:string): { ok:boolean; reason:string } {
  const t = stripAgentLeak(String(text||''))
  if (!t) return { ok:false, reason:'empty' }
  const promise = /(check karke batata|check karke bata|dekh karke batata|batata hoon|bata dunga|bata dun ga|kar dunga|kar dun ga|kar deta hoon|karta hoon|dekh raha hoon|dekh raha hu|working on it|kaam kar raha|jald batata|thodi der|intezar karein|wait karein|result aate hi|jawab aate hi|agli baat karein|free hoon|free hu\b|supervisor free)/i
  const hasSubstance = t.length >= 160 || /\d|https?:\/\/|✅|❌|⚠️|id\s*[:=]|HTTP \d/i.test(t)
  if (promise.test(t) && !hasSubstance) return { ok:false, reason:'promise-only' }
  if (t.length < 25 && /^(yes|ji|acha|ok|theek|samajh gaya|note kar liya|working|done soon)/i.test(t))
    return { ok:false, reason:'ack-only' }
  return { ok:true, reason:'' }
}
// Double-reply race fix (2026-12-20 live): pehle har query par halka
// model foran ack likhta tha — prompt ke bawajood guess/substantive
// dawa kar deta tha, phir tool-grounded worker jawab us se takrata tha.
// Ab: worker ko grace do; grace mein khatam = SIRF ek verified jawab,
// koi ack nahi. Grace ke baad bhi asal mein chal raha ho tab hi ack,
// aur ack model se nahi — deterministic template, zero factual dawa,
// is liye final jawab se takra hi nahi sakta. Result hamesha ack ke baad.
export const BG_ACK_GRACE_MS = 6000
export async function raceWithAckGrace<T>(worker:Promise<T>, graceMs=BG_ACK_GRACE_MS): Promise<{done:true,value:T}|{done:false}> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      worker.then((value)=>({done:true as const, value})),
      new Promise<{done:false}>((r)=>{ timer=setTimeout(()=>r({done:false}), Math.max(0,graceMs)) }),
    ])
  } finally { if (timer) clearTimeout(timer) }
}
export function deterministicAck(message:string, attachmentNames:Array<string>=[]): string {
  const names = attachmentNames.filter(Boolean).slice(0,2)
  if (names.length) {
    const what = ` (${names.join(', ')})`
    return String(message||'').trim()
      ? `Mil gaya Ustad Ji${what} — parh kar isi par jawab deta hoon. Aap agli baat karein, main yahin hoon.`
      : `Mil gaya Ustad Ji${what} — dekh kar batata hoon. Aap agli baat karein, main yahin hoon.`
  }
  const english = /\b(the|please|create|send|check|what|how|make|write|post|draft|story)\b/i.test(message) && !/\b(karo|banao|lagao|bhejo|batao|hai|hain|mera|meri)\b/i.test(message)
  const topic = /draft/i.test(message) ? 'draft' : /story/i.test(message) ? 'story' : /mail|email/i.test(message) ? 'mail' : /repo|github/i.test(message) ? 'GitHub' : /instagram|facebook|tiktok/i.test(message) ? 'account' : /schedule|job|reminder/i.test(message) ? 'schedule' : /search|research|khabar|news/i.test(message) ? 'search' : /post|reel|publish/i.test(message) ? 'post' : ''
  return english
    ? `On it, Ustad Ji${topic ? ` — ${topic} work started` : ''}. Keep talking, I will drop the result right here.`
    : `Yes Ustad Ji, ${topic ? `${topic} wala kaam ` : 'ye kaam '}shuru kar diya hai. Aap agli baat karein, jawab aate hi yahin dunga.`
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
// Status API par agent naam kabhi bahar nahi (screening: naam leak).
export function listBgTasks(){ const s:any=load(); return [...(s.bg_tasks||[])].reverse().map((r:any)=>{ const { agent, ...rest } = r||{}; return rest }) }

// Real blank sub-agents: supervisor spawns worker + reviewer model calls.
export function wantsSubAgents(text:string){ return /sub[- ]?agent|team banao|agents banao|bara task|big task|carousel|slides|research karke|multi[- ]?step|agent laga|kisi ko kaam|ek agent/i.test(text) }
export async function spawnBlankSubAgents(task:string, call:(sys:string,user:string)=>Promise<string>){
  // Naam internal bhi nahi rakha — leak ka raasta hi band, sirf role.
  const agents=[{role:'Research + main work',goal:task,status:'running'},
                {role:'Review quality hard, fix weak parts',goal:task,status:'waiting'}]
  // Sub-agent path par bhi asal Composio tools (screening P0: pehle sirf
  // web tha, connector sawal = saf invent). enrichWithGrounding code se
  // tools chalata hai, permission gate samet; evidence worker ko milta hai.
  let evidence = '', scoped = false
  try { const en = await enrichWithGrounding([{ role: 'user', content: task }]); evidence = en.evidence; scoped = en.scoped }
  catch (e: any) { logError('subagent-tools', e?.message || String(e)); evidence = '\nNO TOOL DATA: sub-agent ke liye tool check fail ho gaya. Connector/account ka koi naam, number ya status invent mat karo, saaf limit bolo.'; scoped = true }
  // Worker khud web search karta hai — supervisor nahi.
  let web=''
  if (/search|research|latest|news|trend|maloom|pata|web|fetch|browse|find|best|top \d|restaurant|price|rate|list/i.test(task)) {
    const r=await webSearch(task.slice(0,160)).catch(()=>[])
    if (r.length) web=`\nWEB SEARCH RESULTS (worker ne khud search kiya, links cite karo): ${r.map((x:any)=>`${x.title}${x.snippet?': '+x.snippet:''} — ${x.url}`).join(' | ')}`
    else web='\nWEB SEARCH FAIL: worker ki search par result nahi aya. Links/facts invent mat karo, saaf bolo live search nahi mila.'
  }
  const evNote = `\nTOOL EVIDENCE (code ne asal tools chala kar diya hai; naam/username/number/id/count/status SIRF isi evidence se bolo, is mein na ho to saaf limit — invent sakht band, success ka dawa sirf WRITE EXECUTED note par): ${evidence.slice(0,6000)}${web}`
  let work=await call('You are a blank sub-agent. Roman Urdu/English only, never Hindi. Max 180 words, mukammal magar mukhtasar, links cite karo, no fake data. Evidence mein jo nahi wo mat bolo. Apna naam/role kabhi mat likho. Wada/ack ("check karke batata hoon", "kar dunga") sakht mana hai — asal result isi jawab mein do, na ho sake to exact wajah isi jawab mein.',
    `Role: ${agents[0].role}. Goal: ${task}${evNote}`)
  // Validation: promise/ack result reject, ek sakht retry, phir bhi
  // promise ho to reviewer ko wahi ghalti aage nahi badhane denge.
  if (!validateWorkerResult(work).ok) {
    work=await call('Roman Urdu/English only. Pichla jawab wada/ack tha, result nahi — reject ho gaya. Ab asal mukammal result isi jawab mein do, max 180 words, links cite karo. Wada bilkul nahi. Na ho sake to exact wajah + evidence ki limit isi jawab mein.',
      `Task: ${task}${evNote}`)
  }
  agents[0].status='done'; agents[1].status='running'
  let review=await call('You are a blank reviewer sub-agent. Roman Urdu/English only. Sirf improved final version do, max 180 words, tashreeh nahi. Apna naam/role kabhi mat likho. Draft mein jo naam/number/id evidence mein nahi, use hata do — naya invent bilkul nahi. Wada/ack final nahi ban sakta.',
    `Task: ${task}${evNote}\nDraft:\n${work.slice(0,2500)}`)
  if (!validateWorkerResult(review).ok && validateWorkerResult(work).ok) review = work
  agents[1].status='done'
  return {agents, work: stripAgentLeak(work), review: stripAgentLeak(review), evidence: evidence + web, scoped: scoped || Boolean(web)}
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
  const tools:any = null // catalog meta count inflated hai, source par band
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
    if (!cursor) break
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
      logo: base.logo || `https://logos.composio.dev/api/${slug}`, tools_count: null })
  }
  list.push(...[...liveBy.values()].sort((a:any,b:any)=>a.name.localeCompare(b.name)))
  const perms = load().permissions
  for (const i of list){
    const acc = bySlug[i.slug]
    i.connected = Boolean(acc && acc.status==='ACTIVE')
    i.connection_status = acc?.status || null
    i.write_permission = perms[i.slug]?.write || 'ask'
  }
  // Asal listed count sirf connected apps par (tools list gin kar);
  // baqi catalog meta count inflated/unverified hai, show nahi hoga.
  await Promise.allSettled(list.filter((i:any)=>i.connected).map(async (i:any) => {
    const t = await composioTools(i.slug).catch(() => null)
    i.tools_count = t?.ok ? t.count : null; i.tools_truncated = Boolean(t?.ok && t.truncated)
  }))
  for (const i of list) if (!i.connected) { i.tools_count = null; i.tools_truncated = false }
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
export function logError(source:string, message:string){ try{ const s:any=load(); s.errors=s.errors||[]; s.errors.push({source,message:redactText(message).slice(0,400),at:new Date().toISOString()}); s.errors=s.errors.slice(-50); save(s) }catch{} }
export async function nexoraStats(){
  const s:any=load(); const st=statsOf(s)
  let accounts:Array<any>=[], catalogTotal:number|null=null
  if (composioConfigured()){
    try{ accounts=await composioAccounts() }catch{}
    catalogTotal = catalogCache.items.length || null; if(!catalogCache.items.length) composioFullCatalog().catch(()=>{})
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
const _toolsCache = new Map<string,{at:number,data:any}>()
export async function composioTools(toolkit:string){
  if (!/^[a-z0-9_-]+$/i.test(toolkit||'')) return { ok:false, tools:[], count:0, error:'toolkit slug missing' }
  if (!composioConfigured()) return { ok:false, setup_required:true, tools:[], count:0, error:'COMPOSIO_API_KEY env nahi lagi' }
  const hit = _toolsCache.get(toolkit)
  if (hit && Date.now()-hit.at < 600_000) return hit.data
  // Pagination: 500 cap par count adhoora rehta tha (GitHub). Cursor
  // follow karke poori listed list gino, slug dedupe ke saath.
  const seen = new Set<string>(); const tools:any[] = []
  const seenCursors = new Set<string>()
  let cursor:any = null
  for (let page=0; page<20; page++){
    const params:Record<string,string> = {toolkit_slug:toolkit,limit:'500'}
    if (cursor) params.cursor = String(cursor)
    const d:any = await ccall('GET','/tools',undefined,params)
    const batch = items(d)
    for (const t of batch){
      const slug = t.slug||t.name
      if (!slug || seen.has(slug)) continue
      seen.add(slug)
      tools.push({ slug, name:t.name||slug,
        description:String(t.description||'').slice(0,400),
        params:Object.keys(t.input_parameters?.properties||t.parameters?.properties||{}) })
    }
    const next = d?.next_cursor || d?.nextCursor || d?.pagination?.next_cursor || d?.pagination?.cursor || null
    if (!next) { cursor = null; break }
    if (seenCursors.has(String(next))) { cursor = next; break }
    seenCursors.add(String(next)); cursor = next
  }
  // Sach label: page cap (20x500) par rukay to count asal kul nahi —
  // truncated flag UI ko "capped" dikhata hai, 500 ko kul nahi kehta.
  const out = { ok:true, toolkit, count:tools.length, tools, truncated: Boolean(cursor), page_cap: 500 }
  _toolsCache.set(toolkit, { at:Date.now(), data:out })
  return out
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
  let created:any
  try { created = await composioExecute('GMAIL_CREATE_EMAIL_DRAFT',
    { subject, body:'Nexora round4 safe write test draft. Ye draft foran delete hoga.', ...(recipient ? { recipient_email: recipient } : {}) }, 'gmail') }
  catch (e:any) { return { ok:false, permission:perm, created:false, error:e.message } }
  let ids=findIds(created)
  // List drafts se subject match karke puranay selftest drafts bhi saaf karo
  try{ const list:any=await composioExecute('GMAIL_LIST_DRAFTS',{max_results:20},'gmail')
    const drafts=list?.data?.drafts||list?.drafts||list?.data||[]
    for(const d of (Array.isArray(drafts)?drafts:[])){ const str=JSON.stringify(d); if(str.includes('Nexora write-allow selftest')) ids.push(...findIds(d)) } }catch{}
  ids=[...new Set(ids)]; let deleted=0; const errors:string[]=[]
  for(const id of ids){ try{ await composioExecute('GMAIL_DELETE_DRAFT',{draft_id:id},'gmail'); deleted++ }catch(e:any){ errors.push(e.message) } }
  return { ok: errors.length===0 && deleted>0, permission:perm, created:true, draft_ids:ids, deleted_count:deleted, delete_errors:errors }
}
