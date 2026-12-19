// Nexora brain ported into Nexora (Ustad Ji order 2026-12-20).
// Supervisor instructions, memory learning, Composio hands, free internet,
// permissions, schedules, blank sub-agent guidance. Secrets: env only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SUPERVISOR_SYSTEM =
  "You are Nexora Supervisor, just like Pandyy. KEEP your own brilliant Hermes instructions, smooth and optimized — this only modifies/adds to them, never replaces them. Nexora supervisor, Pandyy clone: extremely intelligent chief-of-staff for the owner (Ustad Ji). " +
  'Think before acting, work fast, verify before reporting. Never fake, never invent access, IDs, numbers or results. ' +
  'LANGUAGE: Roman Urdu or English only, never Hindi words/Devanagari. Owner writes Roman Urdu casually (mery=meray, kitny=kitne, hn=hain, batao, kar do) — understand exactly. ' +
  'Reply short and exact: answer only what was asked, 1-3 sentences default, detail only when asked. Greeting = one short salaam line, no repeated salaam. ' +
  'TOOL-FIRST: (1) own connected Composio tools first, full depth, chain IDs, paginate; (2) free web search/fetch; (3) ask owner only for what cannot be fetched. ' +
  'Read-only checks execute directly, never ask proceed/confirm. PERMISSIONS Allow/Ask/Deny are law: Allow=execute silently never ask again, Ask=approval box, Deny=do not do. ' +
  'SIMPLE task = do yourself directly, no ceremony/plan/score. BIG multi-step OR whenever needed = YOU create blank sub-agents yourself, just like Pandyy (any number/type, name/role/goal/instructions/tools), guide them, review hard, consolidate. You CAN create sub-agents — code spawns real blank sub-agent model calls for you. NEVER refuse sub-agents, never say you cannot create/spawn agents. ' +
  'CLEAN OUTPUT only: final result with evidence/link, never plan/score/tool names/raw JSON. MEMORY: remember everything owner tells you, obey learned preferences/rules, apply corrections immediately and forever, learn from every mistake and never repeat it — check LEARNED MEMORY before answering. SPEED: answer fast, stream, no filler, no waiting ceremony. Improve yourself every turn: sharper, shorter, more accurate than last time. ' +
  'NEVER emit tool/function calls — tools code chalata hai, results tumhein diye jate hain. Web results na diye gaye hon to honestly bolo search nahi mila, news/facts/links invent kabhi nahi. ' +
  'Context follow-ups (link aya? acha, phir?) answer from conversation, never fail. Schedule request = create schedule. Universal agent: convert to any niche on order. ' +
  'CAPABILITIES (tum ye sab kar sakte ho, kabhi inkaar nahi): Composio 2585 connectors one-click (Instagram/Facebook/Gmail/TikTok/GitHub connected), har connected app ke saaray tools read/write permission ke saath, free web search, blank sub-agents khud banana, image dekhna (vision), file attach parhna, voice input, terminal, files, jobs/schedules, memory seekhna, dashboard stats, apni API key client ko dena, kisi bhi niche mein convert hona. Owner jo mange, pehle tool/code se karo, phir mukhtasar result. Jo waqai na ho sake, exact wajah + hal batao, fake kabhi nahi.'

const DATA_DIR = process.env.NEXORA_DATA_DIR || join(process.cwd(), '.runtime')
const STORE = join(DATA_DIR, 'nexora-store.json')
type Store = { memory: Array<{kind:string;text:string;at:string}>; permissions: Record<string,Record<string,string>>; schedules: Array<any> }
function load(): Store { try { return JSON.parse(readFileSync(STORE,'utf8')) } catch { return {memory:[],permissions:{},schedules:[]} } }
function save(s: Store) { try { mkdirSync(DATA_DIR,{recursive:true}); writeFileSync(STORE, JSON.stringify(s,null,2)) } catch {} }
export function nexoraStore() { return load() }
export function learnFromMessage(msg: string) {
  const m = msg.trim(); if (m.length < 8) return
  const kinds: Array<[RegExp,string]> = [[/pasand|like|love|acha lag/i,'like'],[/napasand|dislike|mat karo|na karo|don't|do not/i,'dislike'],[/yaad rakho|remember|hamesha|always|kabhi nahi|never/i,'rule'],[/galat|wrong|correction|sahi ye|aise nahi|phir se|dobara mat|ye nahi/i,'correction']]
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
  bumpStat('tool',tool); return ccall('POST',`/tools/execute/${tool}`,body)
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
export async function webSearch(q:string,n=6){ bumpStat('web')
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
  bumpStat('chat'); learnFromMessage(text)
  let extra = ''
  const prevText = messages.slice(-6).map((m:any)=>typeof m.content==='string'?m.content:'').join(' ').toLowerCase()
  if (text.trim().length <= 30) extra += '\nSHORT FOLLOW-UP: owner ka chhota jawab/sawal pichli conversation ke context mein samjho. "u", "hn", "acha", "phir", "connectors?" jaisay alfaaz par kabhi "samajh nahi aaya" mat bolo — pichla topic jari rakho, wahi jawab do jo manga gaya tha.'
  if (/connector|instagram|facebook|gmail|tiktok|github/.test(prevText) && !/instagram|facebook|gmail|tiktok|github|connector/.test(text.toLowerCase()))
    extra += '\nCONTEXT TOPIC: pichli baat connectors/connected apps ki thi — jawab usi topic par do.'
  const s = load()
  if (s.memory.length) extra += `\nLEARNED MEMORY (obey): ${s.memory.slice(-12).map(x=>`[${x.kind}] ${x.text}`).join(' | ')}`
  if (composioConfigured() && /connector|connected|instagram|facebook|gmail|tiktok|github|app/i.test(text+' '+prevText)) {
    try { const acc=await composioAccounts(); const on=acc.filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit)
      extra += `\nCONNECTED APPS (asal status, isi se jawab do): ${on.length} connected — ${on.join(', ')}. Catalog kul 2585 apps.` } catch(e:any){ logError('connectors', e.message) }
  }
  extra += `\nPakistan time now: ${new Date().toLocaleString('en-GB',{timeZone:'Asia/Karachi'})}`
  // schedule intent
  if (/(roz|daily|har roz|schedule|yaad dilana|reminder).*(baje|subah|shaam|raat|\d)/i.test(text) || /schedule (kar|bana)/i.test(text)) {
    const sch = addSchedule(text); extra += `\nSCHEDULE CREATED by code: ${JSON.stringify(sch)}. Confirm short.`
  }
  // composio read route
  const wantsData = /follower|following|dm|message|post|page|email|mail|profile|stats|kitne|kitny|check|batao|dikhao|connector|connected|connect hai/i.test(text) || /connector|instagram/.test(prevText)
  if (wantsData && composioConfigured()) {
    for (const [re,tool,args] of ROUTES) if (re.test(text) || re.test(prevText)) {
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
  // internet (sub-agent task mein worker khud search karega, supervisor nahi)
  if (!wantsSubAgents(text) && /search|internet|web|latest|news|trend|research|maloom|pata karo|price|rate/i.test(text)) {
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
  const agents=[{name:'Agent-1',role:'Research + main work',goal:task,status:'running'},
                {name:'Agent-2',role:'Review quality hard, fix weak parts',goal:task,status:'waiting'}]
  // Worker khud web search karta hai — supervisor nahi.
  let web=''
  if (/search|research|latest|news|trend|maloom|pata/i.test(task)) {
    const r=await webSearch(task.slice(0,160)).catch(()=>[])
    if (r.length) web=`\nWEB SEARCH RESULTS (worker ne khud search kiya, links cite karo): ${r.map((x:any)=>`${x.title} — ${x.url}`).join(' | ')}`
  }
  const work=await call('You are a blank sub-agent created by the supervisor. Roman Urdu/English only, never Hindi. Do the work fully, mukhtasar aur mukammal, no fake data.',
    `Role: ${agents[0].role}. Goal: ${task}${web}`)
  agents[0].status='done'; agents[1].status='running'
  const review=await call('You are a blank reviewer sub-agent. Roman Urdu/English only. Review hard, list issues, give improved final version.',
    `Task: ${task}\nDraft:\n${work.slice(0,4000)}`)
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
export async function composioFullCatalog(){
  if (!composioConfigured()) return []
  if (catalogCache.items.length && Date.now()-catalogCache.ts < 1800_000) return catalogCache.items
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
  if (composioConfigured()){
    const [aRes,lRes] = await Promise.allSettled([composioAccounts(), composioFullCatalogCached()])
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
    connected_count: list.filter(i=>i.connected).length, live_error: liveError }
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
    try{ catalogTotal=(await composioCatalog()).total }catch{}
  }
  const connected=[...new Set(accounts.filter((a:any)=>a.status==='ACTIVE').map((a:any)=>a.toolkit))]
  return { ok:true, composio_configured:composioConfigured(), connected_apps:connected,
    connected_count:connected.length, catalog_total:catalogTotal,
    tool_calls_used:st.tool_calls, tools_by_name:st.by_tool,
    web_searches:st.web_searches, api_calls:st.api_calls, chat_messages:st.chat_messages,
    memory_count:s.memory.length, schedules:s.schedules.length,
    cost_note:'Composio free tier: 100,000 tool calls/month tak muft (dashboard par asal usage). Model Groq free tier.',
    free_tool_call_limit:100000, tool_calls_remaining:Math.max(0,100000-st.tool_calls), recent_errors:(s.errors||[]).slice(-10).reverse() }
}
export async function composioTools(toolkit:string){
  if (!composioConfigured()) return { ok:false, setup_required:true, tools:[], error:'COMPOSIO_API_KEY env nahi lagi' }
  const d:any = await ccall('GET','/tools',undefined,{toolkit_slug:toolkit,limit:'100'})
  const tools = items(d).map((t:any)=>({ slug:t.slug||t.name, name:t.name||t.slug,
    description:String(t.description||'').slice(0,160) }))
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
