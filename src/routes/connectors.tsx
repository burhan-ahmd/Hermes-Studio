import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { usePageTitle } from '@/hooks/use-page-title'
import { MobilePageHeader } from '@/components/mobile-page-header'

// Connectors (Nexora style): koi bhi application one-click attach karo.
// Full Composio catalog server se aata hai (key lagi ho to 2500+ apps),
// warna curated popular apps preview + honest setup note.
type App = {
  slug: string; name: string; category: string; description: string
  logo?: string; tools_count?: number | null; managed_auth?: boolean | null
  curated?: boolean; connected?: boolean; connection_status?: string | null
  write_permission?: string
}
const PAGE = 48

export const Route = createFileRoute('/connectors')({
  ssr: false,
  component: function ConnectorsRoute() {
    usePageTitle('Connectors')
    const [apps, setApps] = useState<Array<App>>([])
    const [cats, setCats] = useState<Array<string>>([])
    const [total, setTotal] = useState(0)
    const [connectedCount, setConnectedCount] = useState(0)
    const [setup, setSetup] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [q, setQ] = useState('')
    const [cat, setCat] = useState('All')
    const [onlyConnected, setOnlyConnected] = useState(false)
    const [shown, setShown] = useState(PAGE)
    const [busy, setBusy] = useState('')
    const [msg, setMsg] = useState('')
    const [toolsFor, setToolsFor] = useState('')
    const [tools, setTools] = useState<Array<any>>([])
    const sentinel = useRef<HTMLDivElement>(null)

    const load = async () => {
      try {
        const r = await fetch('/api/nexora/catalog')
        const d = await r.json()
        setApps(d.toolkits || []); setCats(d.categories || [])
        setTotal(d.total || 0); setConnectedCount(d.connected_count || 0)
        setSetup(d.setup_required ? d.setup_message : null)
      } catch { setSetup('Catalog load nahi ho saka — refresh karein.') }
      setLoading(false)
    }
    useEffect(() => { load() }, [])
    useEffect(() => { setShown(PAGE) }, [q, cat, onlyConnected])
    useEffect(() => {
      const el = sentinel.current; if (!el) return
      const ob = new IntersectionObserver(e => { if (e[0].isIntersecting) setShown(s => s + PAGE) }, { rootMargin: '600px' })
      ob.observe(el); return () => ob.disconnect()
    }, [])

    const filtered = useMemo(() => {
      const needle = q.trim().toLowerCase()
      return apps.filter(a =>
        (cat === 'All' || a.category === cat) &&
        (!onlyConnected || a.connected) &&
        (!needle || a.slug.includes(needle) || a.name.toLowerCase().includes(needle) ||
          a.category.toLowerCase().includes(needle) || a.description.toLowerCase().includes(needle)))
    }, [apps, q, cat, onlyConnected])

    const connect = async (slug: string) => {
      setBusy(slug); setMsg('')
      try {
        const r = await fetch('/api/nexora/status', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'connect', toolkit: slug, callback_url: location.origin + '/connectors' }) })
        const d = await r.json()
        if (d.redirect_url) { location.href = d.redirect_url; return }
        setMsg(d.error || 'Connect nahi ho saka')
      } catch { setMsg('Connect nahi ho saka') }
      setBusy('')
    }
    const setPerm = async (slug: string, value: string) => {
      setApps(list => list.map(a => a.slug === slug ? { ...a, write_permission: value } : a))
      await fetch('/api/nexora/status', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'permission', toolkit: slug, permission: 'write', value }) }).catch(() => {})
    }
    const showTools = async (slug: string) => {
      if (toolsFor === slug) { setToolsFor(''); return }
      setToolsFor(slug); setTools([])
      try {
        const r = await fetch(`/api/nexora/tools?toolkit=${encodeURIComponent(slug)}`)
        const d = await r.json(); setTools(d.tools || [])
        if (!d.ok) setMsg(d.error || 'Tools load nahi hue')
      } catch { setMsg('Tools load nahi hue') }
    }

    return (
      <div className="flex h-full flex-col" style={{ background: 'var(--theme-bg)' }}>
        <MobilePageHeader title="Connectors" className="sticky top-0 z-20" />
        <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-text)' }}>Connectors</h1>
              <p className="mt-1 text-sm" style={{ color: 'var(--theme-muted)' }}>
                Koi bhi application one-click attach karein — supervisor usi app mein kaam karega. Internet access on hai.
              </p>
            </div>
            <div className="flex gap-2 text-center">
              <div className="rounded-2xl  px-4 py-2 shadow-sm border" style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-card)' }}>
                <div className="text-lg font-bold" style={{ color: 'var(--theme-text)' }}>{total || '—'}</div>
                <div className="text-[11px]" style={{ color: 'var(--theme-muted)' }}>Apps</div>
              </div>
              <div className="rounded-2xl  px-4 py-2 shadow-sm border" style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-card)' }}>
                <div className="text-lg font-bold text-teal-700">{connectedCount}</div>
                <div className="text-[11px]" style={{ color: 'var(--theme-muted)' }}>Connected</div>
              </div>
            </div>
          </div>

          {setup && <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{setup}</div>}
          {msg && <div className="mt-4 rounded-2xl border  p-3 text-sm shadow-sm" style={{ borderColor: 'var(--theme-border)', color: 'var(--theme-text)' }}>{msg}</div>}

          <div className="sticky top-0 z-10 -mx-4 px-4 py-3 md:-mx-6 md:px-6" style={{ background: 'color-mix(in srgb, var(--theme-bg) 88%, transparent)', backdropFilter: 'blur(10px)' }}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="App search karein… (Instagram, Gmail, Shopify)"
              className="w-full rounded-2xl border  px-4 py-3 text-sm shadow-sm outline-none transition focus:ring-2 focus:ring-teal-500/40"
              style={{ borderColor: 'var(--theme-border)', color: 'var(--theme-text)', background: 'var(--theme-card)' }} />
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
              {['All', ...cats].map(c => (
                <button key={c} onClick={() => setCat(c)}
                  className="shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition"
                  style={cat === c
                    ? { background: '#0d9488', color: '#fff' }
                    : { background: 'var(--theme-card)', color: 'var(--theme-muted)', border: '1px solid var(--theme-border)' }}>{c}</button>
              ))}
              <button onClick={() => setOnlyConnected(v => !v)}
                className="shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition"
                style={onlyConnected
                  ? { background: '#0f172a', color: '#fff' }
                  : { background: 'var(--theme-card)', color: 'var(--theme-muted)', border: '1px solid var(--theme-border)' }}>
                Connected only
              </button>
            </div>
          </div>

          {loading ? (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-36 animate-pulse rounded-3xl  shadow-sm" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-10 text-center text-sm" style={{ color: 'var(--theme-muted)' }}>Koi app nahi mili — search badal kar dekhein.</div>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.slice(0, shown).map(a => (
                <div key={a.slug} className="flex flex-col rounded-3xl border  p-4 shadow-sm transition hover:shadow-md"
                  style={{ borderColor: a.connected ? 'rgba(13,148,136,.35)' : 'var(--theme-border)', background: 'var(--theme-card)' }}>
                  <div className="flex items-center gap-3">
                    <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-slate-50 text-sm font-bold text-slate-500">
                      {a.name.slice(0, 1)}
                      <img src={a.logo || `https://logos.composio.dev/api/${a.slug}`} alt="" loading="lazy"
                        className="absolute inset-0 size-full object-contain p-1.5"
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold" style={{ color: 'var(--theme-text)' }}>{a.name}</div>
                      <div className="text-xs" style={{ color: 'var(--theme-muted)' }}>
                        {a.category}{a.tools_count ? ` · ${a.tools_count} tools` : ''}
                      </div>
                    </div>
                    {a.connected && <span className="ml-auto shrink-0 rounded-full bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-700">Connected</span>}
                  </div>
                  <p className="mt-2 line-clamp-2 flex-1 text-xs leading-relaxed" style={{ color: 'var(--theme-muted)' }}>
                    {a.description || 'One-click connect karein, supervisor is app ke tools use karega.'}
                    {a.managed_auth === false ? ' (own app chahiye)' : ''}
                  </p>
                  {toolsFor === a.slug && (
                    <div className="mt-2 max-h-40 overflow-y-auto rounded-2xl bg-slate-50 p-2 text-[11px]" style={{ color: 'var(--theme-muted)' }}>
                      {tools.length === 0 ? 'Tools load ho rahe hain…' : tools.map((t: any) => (
                        <div key={t.slug} className="py-0.5"><span className="font-medium" style={{ color: 'var(--theme-text)' }}>{t.slug}</span>{t.description ? ` — ${t.description}` : ''}</div>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-2">
                    <button onClick={() => connect(a.slug)} disabled={busy === a.slug}
                      className={`flex-1 rounded-2xl px-3 py-2.5 text-xs font-semibold text-white transition active:scale-[.98] disabled:opacity-60 ${a.connected ? 'bg-slate-900' : 'bg-teal-600'}`}>
                      {busy === a.slug ? 'Connect ho raha hai…' : a.connected ? 'Reconnect' : 'Connect'}
                    </button>
                    <button onClick={() => showTools(a.slug)}
                      className="rounded-2xl border px-3 py-2.5 text-xs font-medium transition hover:bg-slate-50"
                      style={{ borderColor: 'var(--theme-border)', color: 'var(--theme-muted)' }}>Tools</button>
                    <select value={a.write_permission || 'ask'} onChange={e => setPerm(a.slug, e.target.value)}
                      className="rounded-2xl border px-2 py-2.5 text-xs" style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-card)', color: 'var(--theme-text)' }} title="Write permission">
                      <option value="allow">Write: Allow</option>
                      <option value="ask">Write: Ask</option>
                      <option value="deny">Write: Deny</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div ref={sentinel} className="h-8" />
          {!loading && filtered.length > shown && (
            <div className="pb-6 text-center text-xs" style={{ color: 'var(--theme-muted)' }}>
              {shown} / {filtered.length} apps — scroll karein, aur load honge
            </div>
          )}
        </div>
        </div>
      </div>
    )
  },
})
