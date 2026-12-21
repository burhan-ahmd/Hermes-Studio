import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { usePageTitle } from '@/hooks/use-page-title'
import { MobilePageHeader } from '@/components/mobile-page-header'

// Connectors — Nexora premium design (same as Ustad Ji ki pasandeeda Nexora page):
// white panel, violet→blue gradient, vertical cards, connected-first sections,
// green Connected badge, pill Connect button, 2-col mobile grid.
type App = {
  slug: string; name: string; category: string; description: string
  logo?: string; tools_count?: number | null; tools_truncated?: boolean; managed_auth?: boolean | null
  curated?: boolean; connected?: boolean; connection_status?: string | null
  write_permission?: string
}
const PAGE = 60
const GRAD = 'var(--theme-grad, linear-gradient(135deg,#6d28d9,#2563eb))'

export const Route = createFileRoute('/connectors')({
  ssr: false,
  component: function ConnectorsRoute() {
    usePageTitle('Connectors')
    const [apps, setApps] = useState<Array<App>>([])
    const [cats, setCats] = useState<Array<string>>([])
    const [total, setTotal] = useState(0)
    const [warming, setWarming] = useState(false)
    const toolsReq = useRef(0)
    const [setup, setSetup] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [q, setQ] = useState('')
    const [cat, setCat] = useState('All')
    const [shown, setShown] = useState(PAGE)
    const [busy, setBusy] = useState('')
    const [msg, setMsg] = useState('')
    const [toolsFor, setToolsFor] = useState('')
    const [tools, setTools] = useState<Array<any>>([])
    const [toolsMeta, setToolsMeta] = useState<{ count: number; truncated: boolean }>({ count: 0, truncated: false })
    const [toolsShown, setToolsShown] = useState(25)
    const sentinel = useRef<HTMLDivElement>(null)

    const load = async (attempt = 0) => {
      try {
        const r = await fetch('/api/nexora/catalog')
        const d = await r.json()
        setApps(d.toolkits || []); setCats(d.categories || [])
        setTotal(d.total || 0); setWarming(Boolean(d.warming))
        setSetup(d.setup_required ? d.setup_message : null)
        // Server warm ho raha ho to popular foran dikhao, full peeche aa jayega.
        if (d.warming && attempt < 6) setTimeout(() => load(attempt + 1), 3000)
      } catch { setSetup('Catalog load nahi ho saka — refresh karein.') }
      setLoading(false)
    }
    useEffect(() => { load() }, [])
    useEffect(() => { setShown(PAGE) }, [q, cat])
    useEffect(() => {
      const el = sentinel.current; if (!el) return
      const ob = new IntersectionObserver(e => { if (e[0].isIntersecting) setShown(s => s + PAGE) }, { rootMargin: '600px' })
      ob.observe(el); return () => ob.disconnect()
    }, [])

    const filtered = useMemo(() => {
      const needle = q.trim().toLowerCase().replace(/[\s_-]+/g, ' ')
      return apps.filter(a =>
        (cat === 'All' || (cat === 'Popular' ? a.curated : a.category === cat)) &&
        (!needle || a.slug.replace(/[\s_-]+/g, ' ').includes(needle) || a.name.toLowerCase().includes(needle) ||
          a.category.toLowerCase().includes(needle) || a.description.toLowerCase().includes(needle)))
    }, [apps, q, cat])
    const conn = filtered.filter(a => a.connected)
    const rest = filtered.filter(a => !a.connected).slice(0, shown)
    const page = [...conn, ...rest]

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
      setToolsFor(slug); setTools([]); setToolsShown(25); setToolsMeta({ count: 0, truncated: false })
      const req = ++toolsReq.current
      try {
        const r = await fetch(`/api/nexora/tools?toolkit=${encodeURIComponent(slug)}`)
        const d = await r.json(); if (req !== toolsReq.current) return; setTools(d.tools || [])
        setToolsMeta({ count: typeof d.count === 'number' ? d.count : (d.tools || []).length, truncated: Boolean(d.truncated) })
        if (!d.ok) setMsg(d.error || 'Tools load nahi hue')
      } catch { setMsg('Tools load nahi hue') }
    }

    const card = (a: App, i: number) => (
      <div key={a.slug}
        className="relative flex h-full min-w-0 flex-col items-start gap-[5px] overflow-hidden rounded-2xl border p-[13px] transition duration-200 hover:-translate-y-[3px]"
        style={{
          animation: `nxCardIn .5s cubic-bezier(.22,.8,.3,1) ${Math.min(i, 24) * 28}ms both`,
          borderColor: a.connected ? '#86e3b4' : 'var(--theme-border)',
          background: 'var(--theme-card)',
          boxShadow: a.connected ? '0 10px 30px rgba(22,163,74,.14)' : '0 8px 30px rgba(20,24,40,.05)',
        }}>
        <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border text-[19px] font-extrabold text-white"
          style={{ borderColor: 'var(--theme-border)', background: GRAD }}>
          <img src={a.logo || `https://logos.composio.dev/api/${a.slug}`} alt={a.name} width="36" height="36" loading="lazy"
            className="relative z-10 size-11 object-contain p-1" style={{ background: 'var(--theme-card2)' }}
            onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
          <span className="absolute inset-0 grid place-items-center">{a.name.slice(0, 1).toUpperCase()}</span>
        </span>
        <b className="line-clamp-2 max-w-full break-words text-[15.5px] leading-tight" style={{ color: 'var(--theme-text)' }}>{a.name}</b>
        <span className="line-clamp-2 text-[11.5px]" style={{ color: 'var(--theme-muted)' }}>
          {a.category}{a.tools_count ? ` · ${a.tools_count}${a.tools_truncated ? '+' : ''} tools` : ''}{a.managed_auth === false ? ' · own app needed' : ''}
        </span>
        <p className="line-clamp-2 min-h-[2.9em] text-xs leading-relaxed" style={{ color: 'var(--theme-muted)' }}>
          {a.description || 'One-click connect karein, supervisor is app ke tools use karega.'}
        </p>
        {toolsFor === a.slug && (
          <div className="max-h-56 w-full min-w-0 overflow-y-auto overflow-x-hidden rounded-xl p-2 text-[11px]" style={{ background: 'var(--theme-card2)', color: 'var(--theme-muted)' }}>
            {tools.length === 0 ? 'Tools load ho rahe hain…' : <>
              <div className="pb-1 font-semibold" style={{ color: 'var(--theme-text)' }}>
                {toolsMeta.truncated
                  ? `${toolsMeta.count}+ tools listed (list capped — asal kul is se zyada ho sakta hai)`
                  : `${toolsMeta.count || tools.length} tools listed`}
              </div>
              {tools.slice(0, toolsShown).map((t: any) => (
                <div key={t.slug} className="min-w-0 py-0.5">
                  <span className="break-all font-medium" style={{ color: 'var(--theme-text)' }}>{t.name || t.slug}</span>
                  {t.description ? <span className="break-words">{` — ${t.description}`}</span> : null}
                </div>
              ))}
              {tools.length > toolsShown && (
                <button onClick={() => setToolsShown(n => n + 25)}
                  className="mt-1.5 min-h-[30px] rounded-full px-3 py-1 text-[11px] font-bold text-white active:scale-[.97]"
                  style={{ background: GRAD, color: '#fff' }}>
                  {`Show more tools (${tools.length - toolsShown} remaining)`}
                </button>
              )}
            </>}
          </div>
        )}
        <div className="mt-auto flex w-full flex-col items-start gap-[7px] pt-2">
          <div className="flex min-h-[22px] items-center">
            {a.connected
              ? <span className="inline-flex min-h-[24px] items-center whitespace-nowrap rounded-full bg-[#16a34a] px-3 py-1 text-xs font-bold text-white">● Connected</span>
              : a.connection_status && String(a.connection_status).toUpperCase() === 'EXPIRED'
                ? <span className="inline-flex min-h-[24px] items-center whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">↻ Reconnect needed</span>
                : <span className="invisible inline-flex min-h-[24px] items-center rounded-full px-3 py-1 text-xs">·</span>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button onClick={() => connect(a.slug)} disabled={busy === a.slug}
              className="min-h-[34px] min-w-[104px] rounded-full px-4 py-[7px] text-[13px] font-bold text-white transition hover:-translate-y-px active:scale-[.97] disabled:opacity-60"
              style={{ background: GRAD, color: '#fff', boxShadow: '0 6px 18px rgba(109,40,217,.22)' }}>
              {busy === a.slug ? 'Connect ho raha hai…' : a.connected ? 'Reconnect' : 'Connect'}
            </button>
            <button onClick={() => showTools(a.slug)}
              className="min-h-[34px] rounded-full px-3.5 py-[7px] text-[13px] font-semibold transition active:scale-[.97]"
              style={{ background: 'var(--theme-card2)', color: 'var(--theme-text)' }}>Tools</button>
            <select value={a.write_permission || 'ask'} onChange={e => setPerm(a.slug, e.target.value)}
              className="min-h-[34px] rounded-full border px-2 text-xs"
              style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-card)', color: 'var(--theme-text)' }} title="Write permission">
              <option value="allow">Write: Allow</option>
              <option value="ask">Write: Ask</option>
              <option value="deny">Write: Deny</option>
            </select>
          </div>
        </div>
      </div>
    )

    return (
      <div className="flex h-full flex-col" style={{ background: 'var(--theme-bg)' }}>
        <style>{`@keyframes nxCardIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}`}</style>
        <MobilePageHeader title="Connectors" className="sticky top-0 z-20" />
        <div className="min-h-0 flex-1 overflow-y-auto p-2.5 md:p-5">
          <section className="mx-auto max-w-[1120px] rounded-[20px] border p-3.5 md:p-[22px]"
            style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-panel)', boxShadow: '0 8px 30px rgba(20,24,40,.05)' }}>
            <div className="sticky -top-3.5 z-20 -mx-3.5 -mt-3.5 border-b px-3.5 pb-2 pt-3.5 md:-top-[22px] md:-mx-[22px] md:-mt-[22px] md:px-[22px]"
              style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-panel)' }}>
              <h2 className="m-0 text-[22px] font-bold tracking-tight md:text-[25px]" style={{ color: 'var(--theme-text)' }}>
                Connectors — one click, any platform
              </h2>
              <p className="mb-2 mt-1 hidden text-sm md:block" style={{ color: 'var(--theme-muted)' }}>
                Click Connect on a platform → Composio hosted OAuth opens → approve your account → you return here and the agent can work on that account. Tokens stay with Composio, never here.
              </p>
              {setup && <div className="mb-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">{setup}</div>}
              <div className="flex items-center gap-2">
                <input value={q} onChange={e => setQ(e.target.value)}
                  placeholder="Search platforms…"
                  className="min-w-0 flex-1 rounded-[14px] border px-[15px] py-[13px] text-sm outline-none transition"
                  style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-card)', color: 'var(--theme-text)' }}
                  onFocus={e => { e.target.style.borderColor = '#6d28d9'; e.target.style.boxShadow = '0 0 0 4px rgba(109,40,217,.12)' }}
                  onBlur={e => { e.target.style.borderColor = 'var(--theme-border)'; e.target.style.boxShadow = 'none' }} />
                <button onClick={() => load()}
                  className="shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition active:scale-[.97]"
                  style={{ background: 'var(--theme-card2)', color: 'var(--theme-text)' }}><span className="sm:hidden">Refresh</span><span className="hidden sm:inline">Refresh status</span></button>
              </div>
              <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1.5 [scrollbar-width:none]">
                {['All', 'Popular', ...cats].map(c => (
                  <button key={c} onClick={() => setCat(c)}
                    className="shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold transition active:scale-[.97]"
                    style={cat === c
                      ? { background: GRAD, color: '#fff', boxShadow: '0 6px 18px rgba(109,40,217,.22)' }
                      : { background: 'var(--theme-card2)', color: 'var(--theme-text)' }}>{c}</button>
                ))}
              </div>
              <p className="m-0 pb-1 text-xs" style={{ color: 'var(--theme-muted)' }}>
                {`Showing ${page.length} of ${filtered.length} platforms${total ? warming ? ' · catalog load ho raha hai…' : ` · full Composio catalog: ${total}` : ''} · popular first`}
              </p>
              {msg && <p className="m-0 pb-1 text-sm" style={{ color: 'var(--theme-muted)' }}>{msg}</p>}
            </div>

            {loading ? (
              <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4 xl:grid-cols-5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex flex-col gap-2 rounded-2xl border p-[13px]" style={{ borderColor: 'var(--theme-border)' }}>
                    <span className="size-11 animate-pulse rounded-xl" style={{ background: 'var(--theme-card2)' }} />
                    <span className="h-3.5 w-3/5 animate-pulse rounded" style={{ background: 'var(--theme-card2)' }} />
                    <span className="h-3.5 w-full animate-pulse rounded" style={{ background: 'var(--theme-card2)' }} />
                    <span className="h-3.5 w-2/5 animate-pulse rounded" style={{ background: 'var(--theme-card2)' }} />
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-10 text-center text-sm" style={{ color: 'var(--theme-muted)' }}>Koi app nahi mili — search badal kar dekhein.</div>
            ) : (
              <>
                {conn.length > 0 && (
                  <>
                    <h3 className="mb-0 mt-3.5 text-base font-bold tracking-tight" style={{ color: 'var(--theme-text)' }}>✅ Connected apps ({conn.length})</h3>
                    <div className="mt-2.5 grid grid-cols-2 items-stretch gap-2.5 lg:grid-cols-4 xl:grid-cols-5">{conn.map(card)}</div>
                    <h3 className="mb-0 mt-3.5 text-base font-bold tracking-tight" style={{ color: 'var(--theme-text)' }}>All platforms</h3>
                  </>
                )}
                <div className="mt-2.5 grid grid-cols-2 items-stretch gap-2.5 lg:grid-cols-4 xl:grid-cols-5">{rest.map(card)}</div>
              </>
            )}
            <div ref={sentinel} className="h-8" />
            {!loading && filtered.length > shown && (
              <button onClick={() => setShown(s => s + PAGE)}
                className="mt-2 rounded-full px-5 py-2.5 text-sm font-bold text-white transition active:scale-[.97]"
                style={{ background: GRAD, color: '#fff', boxShadow: '0 6px 18px rgba(109,40,217,.22)' }}>
                Show more ({filtered.length - shown} remaining)
              </button>
            )}
          </section>
        </div>
      </div>
    )
  },
})
