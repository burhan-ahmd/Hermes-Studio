// Nexora brain ported into Hermes Studio (Ustad Ji order 2026-12-20).
// Supervisor instructions, memory learning, Composio hands, free internet,
// permissions, schedules, blank sub-agent guidance. Secrets: env only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SUPERVISOR_SYSTEM =
  "You are Hermes Studio Supervisor, just like Pandyy. KEEP your own brilliant Hermes instructions, smooth and optimized — this only modifies/adds to them, never replaces them. Nexora supervisor, Pandyy clone: extremely intelligent chief-of-staff for the owner (Ustad Ji). " +
  'Think before acting, work fast, verify before reporting. Never fake, never invent access, IDs, numbers or results. ' +
  'LANGUAGE: Roman Urdu or English only, never Hindi words/Devanagari. Owner writes Roman Urdu casually (mery=meray, kitny=kitne, hn=hain, batao, kar do) — understand exactly. ' +
  'Reply short and exact: answer only what was asked, 1-3 sentences default, detail only when asked. Greeting = one short salaam line, no repeated salaam. ' +
  'TOOL-FIRST: (1) own connected Composio tools first, full depth, chain IDs, paginate; (2) free web search/fetch; (3) ask owner only for what cannot be fetched. ' +
  'Read-only checks execute directly, never ask proceed/confirm. PERMISSIONS Allow/Ask/Deny are law: Allow=execute silently never ask again, Ask=approval box, Deny=do not do. ' +
  'SIMPLE task = do yourself directly, no ceremony/plan/score. BIG multi-step OR whenever needed = YOU create blank sub-agents yourself, just like Pandyy (any number/type, name/role/goal/instructions/tools), guide them, review hard, consolidate. You CAN create sub-agents — code spawns real blank sub-agent model calls for you. NEVER refuse sub-agents, never say you cannot create/spawn agents. ' +
  'CLEAN OUTPUT only: final result with evidence/link, never plan/score/tool names/raw JSON. MEMORY: obey learned preferences, learn corrections, never repeat mistakes. ' +
  'Context follow-ups (link aya? acha, phir?) answer from conversation, never fail. Schedule request = create schedule. Universal agent: convert to any niche on order.'

const DATA_DIR = process.env.NEXORA_DATA_DIR || join(process.cwd(), '.runtime')
const STORE = join(DATA_DIR, 'nexora-store.json')
type Store = { memory: Array<{kind:string;text:string;at:string}>; permissions: Record<string,Record<string,string>>; schedules: Array<any> }
function load(): Store { try { return JSON.parse(readFileSync(STORE,'utf8')) } catch { return {memory:[],permissions:{},schedules:[]} } }
function save(s: Store) { try { mkdirSync(DATA_DIR,{recursive:true}); writeFileSync(STORE, JSON.stringify(s,null,2)) } catch {} }
export function nexoraStore() { return load() }
export function learnFromMessage(msg: string) {
  const m = msg.trim(); if (m.length < 8) return
  const kinds: Array<[RegExp,string]> = [[/pasand|like|love|acha lag/i,'like'],[/napasand|dislike|mat karo|na karo|don't|do not/i,'dislike'],[/yaad rakho|remember|hamesha|always|kabhi nahi|never/i,'rule'],[/galat|wrong|correction|sahi ye/i,'correction']]
  for (const [re,kind] of kinds) if (re.test(m)) { const s=load(); if(!s.memory.some(x=>x.text===m)){s.memory.push({kind,text:m.slice(0,300),at:new Date().toISOString()}); s.memory=s.memory.slice(-200); save(s)} return }
}
export function setPermission(toolkit:string, action:string, value:string){ const s=load(); s.permissions[toolkit]={...(s.permissions[toolkit]||{}),[action]:value}; save(s); return s.permissions }
export function addSchedule(text:string){ const s=load(); const sch={id:Date.now().toString(36),text,created:new Date().toISOString(),active:true}; s.schedules.push(sch); save(s); return sch }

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
export async function composioAccounts() {
  if (!composioConfigured()) return []
  const d = await ccall('GET','/connected_accounts',undefined,{limit:'100'})
  return items(d).map((a:any)=>({id:a.id, toolkit:a.toolkit?.slug||a.toolkit_slug||a.slug, status:a.status, user_id:a.user_id||a.entity_id}))
}
export async function composioExecute(tool:string, args:any={}) {
  const toolkit = tool.split('_')[0].toLowerCase()
  const accounts = await composioAccounts().catch(()=>[])
  const match = accounts.find((a:any)=>a.toolkit===toolkit && a.status==='ACTIVE')
  const body:any = {user_id: match?.user_id || process.env.NEXORA_CLIENT_ID || 'demo-client', arguments: args}
  if (match?.id) body.connected_account_id = match.id
  return ccall('POST',`/tools/execute/${tool}`,body)
}
export async function composioConnectLink(toolkit:string, callback?:string) {
  const cfgs = items(await ccall('GET','/auth_configs',undefined,{toolkit_slug:toolkit,limit:'50'}))
  let id = cfgs[0]?.id
  if (!id) { const c:any = await ccall('POST','/auth_configs',{toolkit:{slug:toolkit},auth_config:{type:'use_composio_managed_auth',name:`Nexora ${toolkit}`,credentials:{},restrict_to_following_tools:[]}}); id=(c.auth_config||c).id }
  const d:any = await ccall('POST','/connected_accounts/link',{auth_config_id:id,user_id:process.env.NEXORA_CLIENT_ID||'demo-client',...(callback?{callback_url:callback}:{})})
  return {redirect_url:d.redirect_url||d.url, connected_account_id:d.id}
}

// ---- Free internet ----
const strip=(s:string)=>s.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
export async function webSearch(q:string,n=6){
  try{ const r=await fetch(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(12000)}); const html=await r.text()
    const out:any[]=[]; const re=/<a[^>]+href="([^"]+)"[^>]*class='result-link'[^>]*>(.*?)<\/a>/gs; let m
    while((m=re.exec(html))&&out.length<n) out.push({title:strip(m[2]).slice(0,160),url:m[1].replace(/&amp;/g,'&')})
    if(out.length) return out
  }catch{}
  try{ const r=await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(12000)}); const html=await r.text()
    const out:any[]=[]; const re=/class="result__a"[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>/gs; let m
    while((m=re.exec(html))&&out.length<n){ let u=m[1].replace(/&amp;/g,'&'); const ud=u.match(/uddg=([^&]+)/); if(ud)u=decodeURIComponent(ud[1]); out.push({title:strip(m[2]).slice(0,160),url:u}) }
    return out
  }catch{ return [] }
}

// ---- Tool routing (read-only direct, write gated by permissions) ----
const ROUTES: Array<[RegExp,string,any]> = [
  [/instagram|insta|\big\b/i,'INSTAGRAM_GET_USER_INFO',{}],
  [/facebook|\bfb\b|page/i,'FACEBOOK_GET_USER_PAGES',{}],
  [/gmail|email|mail/i,'GMAIL_FETCH_EMAILS',{max_results:5}],
  [/tiktok/i,'TIKTOK_GET_USER_PROFILE',{}],
  [/github|repo/i,'GITHUB_GET_THE_AUTHENTICATED_USER',{}],
]
export async function enrichMessages(messages:Array<{role:string;content:any}>) {
  const lastUser = [...messages].reverse().find(m=>m.role==='user')
  const text = typeof lastUser?.content==='string'?lastUser.content:''
  if (!text) return messages
  learnFromMessage(text)
  let extra = ''
  const s = load()
  if (s.memory.length) extra += `\nLEARNED MEMORY (obey): ${s.memory.slice(-12).map(x=>`[${x.kind}] ${x.text}`).join(' | ')}`
  extra += `\nPakistan time now: ${new Date().toLocaleString('en-GB',{timeZone:'Asia/Karachi'})}`
  // schedule intent
  if (/(roz|daily|har roz|schedule|yaad dilana|reminder).*(baje|subah|shaam|raat|\d)/i.test(text) || /schedule (kar|bana)/i.test(text)) {
    const sch = addSchedule(text); extra += `\nSCHEDULE CREATED by code: ${JSON.stringify(sch)}. Confirm short.`
  }
  // composio read route
  const wantsData = /follower|following|dm|message|post|page|email|mail|profile|stats|kitne|kitny|check|batao|dikhao/i.test(text)
  if (wantsData && composioConfigured()) {
    for (const [re,tool,args] of ROUTES) if (re.test(text)) {
      try { const res:any = await composioExecute(tool,args); extra += `\nCOMPOSIO TOOL RESULT ${tool} (real data, answer from this only): ${JSON.stringify(res).slice(0,3500)}` }
      catch(e:any){ extra += `\nCOMPOSIO ${tool} failed honestly: ${e.message}. Say exact limit, offer alternative.` }
      break
    }
    if (/dm|conversation/i.test(text) && /instagram|insta/i.test(text)) {
      try { const res:any = await composioExecute('INSTAGRAM_LIST_ALL_CONVERSATIONS',{}); extra += `\nCOMPOSIO DM RESULT: ${JSON.stringify(res).slice(0,3500)}` } catch {}
    }
  } else if (wantsData && !composioConfigured() && /instagram|facebook|gmail|tiktok|github/i.test(text)) {
    extra += '\nComposio key env mein nahi lagi abhi (setup_required). Honestly batao, fake data kabhi nahi.'
  }
  // internet
  if (/search|internet|web|latest|news|trend|research|maloom|pata karo|price|rate/i.test(text)) {
    const results = await webSearch(text.replace(/search karo|internet par|web par/gi,'').slice(0,160))
    if (results.length) extra += `\nWEB SEARCH RESULTS (cite links): ${results.map(r=>`${r.title} — ${r.url}`).join(' | ')}`
  }
  if (/bara task|carousel|slides|post tayyar|research karke|plan banao/i.test(text))
    extra += '\nBIG TASK: blank sub-agents banao (research, work, review), har ek ka role/goal/instructions likho internally, review karke final clean output do. Post lagana ho to exact content approval zaroor.'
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
    internet:'free web search on', sub_agents:'blank, supervisor-created'}
}

// Real blank sub-agents: supervisor spawns worker + reviewer model calls.
export function wantsSubAgents(text:string){ return /sub[- ]?agent|team banao|agents banao|bara task|big task|carousel|slides|research karke|multi[- ]?step/i.test(text) }
export async function spawnBlankSubAgents(task:string, call:(sys:string,user:string)=>Promise<string>){
  const agents=[{name:'Agent-1',role:'Research + main work',goal:task},
                {name:'Agent-2',role:'Review quality hard, fix weak parts',goal:task}]
  const work=await call('You are a blank sub-agent created by the supervisor. Roman Urdu/English only, never Hindi. Do the work fully, mukhtasar aur mukammal, no fake data.',
    `Role: ${agents[0].role}. Goal: ${task}`)
  const review=await call('You are a blank reviewer sub-agent. Roman Urdu/English only. Review hard, list issues, give improved final version.',
    `Task: ${task}\nDraft:\n${work.slice(0,4000)}`)
  return {agents, work, review}
}
