import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { usePageTitle } from '@/hooks/use-page-title'

// Nexora-style Connectors: yahan se koi bhi app Composio se connect karo.
const APPS = [
  ['instagram','Instagram','Social','Post, carousel, reel, DM, insights'],
  ['facebook','Facebook','Social','Page posts, comments, insights'],
  ['tiktok','TikTok','Social','Video, profile stats'],
  ['youtube','YouTube','Social','Upload, comments, stats'],
  ['pinterest','Pinterest','Social','Pins, boards, analytics'],
  ['threads','Threads','Social','Posts, mentions (own Meta app)'],
  ['twitter','X / Twitter','Social','Posts, search (own X app)'],
  ['gmail','Gmail','Google','Read, send, reply, drafts'],
  ['googlecalendar','Google Calendar','Google','Events, scheduling'],
  ['googledrive','Google Drive','Google','Files, folders, sharing'],
  ['googlesheets','Google Sheets','Google','Read/write sheets'],
  ['whatsapp','WhatsApp Business','Messaging','Business API messaging'],
  ['telegram','Telegram','Messaging','Bot messages'],
  ['slack','Slack','Work','Messages, channels'],
  ['notion','Notion','Work','Pages, databases'],
  ['github','GitHub','Dev','Repos, issues, PRs'],
  ['shopify','Shopify','Commerce','Store products/orders'],
  ['wordpress','WordPress','CMS','Posts and pages'],
  ['linkedin','LinkedIn','Social','Posts and profile'],
  ['hubspot','HubSpot','CRM','Contacts, deals'],
  ['airtable','Airtable','Data','Records, bases'],
  ['discord','Discord','Messaging','Server messages'],
  ['reddit','Reddit','Social','Posts, comments'],
] as const

export const Route = createFileRoute('/connectors')({
  ssr: false,
  component: function ConnectorsRoute() {
    usePageTitle('Connectors')
    const [q, setQ] = useState('')
    const [connected, setConnected] = useState<Array<string>>([])
    const [configured, setConfigured] = useState<boolean | null>(null)
    const [msg, setMsg] = useState('')
    const [perms, setPerms] = useState<Record<string, any>>({})
    const load = async () => {
      try { const r = await fetch('/api/nexora/status'); const d = await r.json()
        setConnected(d.connected || []); setConfigured(Boolean(d.composio_configured)); setPerms(d.permissions || {})
      } catch { setConfigured(false) }
    }
    useEffect(() => { load() }, [])
    const connect = async (slug: string) => {
      setMsg('Connect link ban raha hai…')
      try { const r = await fetch('/api/nexora/status', { method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ action: 'connect', toolkit: slug, callback_url: location.origin + '/connectors' }) })
        const d = await r.json()
        if (d.redirect_url) { location.href = d.redirect_url; return }
        setMsg(d.error || 'Connect nahi ho saka')
      } catch { setMsg('Connect nahi ho saka') }
    }
    const setPerm = async (slug: string, value: string) => {
      setPerms(p => ({ ...p, [slug]: { ...(p[slug]||{}), write: value } }))
      await fetch('/api/nexora/status', { method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ action: 'permission', toolkit: slug, permission: 'write', value }) }).catch(()=>{})
    }
    const shown = APPS.filter(a => (a[1]+a[2]).toLowerCase().includes(q.toLowerCase()))
    return (
      <div className="h-full overflow-y-auto p-4 md:p-6" style={{background:'#f7f9fc'}}>
        <h1 className="text-2xl font-bold" style={{color:'#0f172a'}}>Connectors</h1>
        <p className="mt-1 text-sm" style={{color:'#64748b'}}>Koi bhi app yahan se connect karo — supervisor usi app mein kaam karega. Internet access on hai.</p>
        {configured === false && <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">Composio key abhi server env mein nahi lagi (COMPOSIO_API_KEY Render Environment mein lagani hai). Catalog dikh raha hai, Connect key ke baad chalega.</div>}
        {msg && <div className="mt-3 rounded-xl bg-white border p-3 text-sm">{msg}</div>}
        <input value={q} onChange={e=>setQ(e.target.value)} placeholder="App search karo…" className="mt-4 w-full max-w-md rounded-xl border bg-white px-4 py-2.5 text-sm outline-none focus:ring-2" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {shown.map(([slug,name,cat,desc]) => { const on = connected.includes(slug); return (
            <div key={slug} className="rounded-2xl bg-white border p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <img src={`https://logos.composio.dev/api/${slug}`} alt="" className="size-10 rounded-xl" onError={e=>{(e.target as HTMLImageElement).style.display='none'}} />
                <div><div className="font-semibold text-sm" style={{color:'#0f172a'}}>{name}</div>
                <div className="text-xs" style={{color:'#64748b'}}>{cat}</div></div>
                {on && <span className="ml-auto text-xs font-semibold text-teal-700 bg-teal-50 rounded-full px-2 py-1">Connected</span>}
              </div>
              <p className="mt-2 text-xs" style={{color:'#64748b'}}>{desc}</p>
              <div className="mt-3 flex items-center gap-2">
                <button onClick={()=>connect(slug)} className="rounded-xl px-3 py-2 text-xs font-semibold text-white" style={{background:'#0d9488'}}>{on?'Reconnect':'Connect'}</button>
                <select value={perms[slug]?.write || 'ask'} onChange={e=>setPerm(slug,e.target.value)} className="rounded-xl border px-2 py-2 text-xs" title="Write permission">
                  <option value="allow">Write: Allow</option><option value="ask">Write: Ask</option><option value="deny">Write: Deny</option>
                </select>
              </div>
            </div>) })}
        </div>
      </div>
    )
  },
})
