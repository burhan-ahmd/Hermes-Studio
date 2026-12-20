import { HugeiconsIcon } from '@hugeicons/react'
import { BrainIcon, PencilEdit02Icon, Search01Icon } from '@hugeicons/core-free-icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { toast } from '@/components/ui/toast'

type Entry = { id: string; kind: string; text: string; at?: string; updated_at?: string }
const KINDS = [
  { id: 'all', label: 'All' },
  { id: 'correction', label: 'Mistakes / Corrections' },
  { id: 'rule', label: 'Rules' },
  { id: 'like', label: 'Likes' },
  { id: 'dislike', label: 'Dislikes' },
  { id: 'fact', label: 'Facts' },
  { id: 'preference', label: 'Preferences' },
]
const KIND_STYLE: Record<string, string> = {
  correction: '#dc2626', rule: '#6d28d9', like: '#059669',
  dislike: '#d97706', fact: '#2563eb', preference: '#0891b2',
}
async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...init })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.ok === false) throw new Error(d.error || `Request failed (${r.status})`)
  return d
}
const btn = 'rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-all hover:opacity-85 active:scale-[.98] disabled:opacity-50'
const card = { border: '1px solid var(--theme-border)', backgroundColor: 'var(--theme-card)', boxShadow: 'var(--theme-shadow-1)' } as const
const input = { border: '1px solid var(--theme-border)', backgroundColor: 'var(--theme-card)', color: 'var(--theme-text)' } as const

export function MemoryBrowserScreen() {
  const qc = useQueryClient()
  const [kind, setKind] = useState('all')
  const [search, setSearch] = useState('')
  const [newText, setNewText] = useState('')
  const [newKind, setNewKind] = useState('rule')
  const [editId, setEditId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editKind, setEditKind] = useState('fact')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const q = useQuery({ queryKey: ['memory', 'learned'], queryFn: () => api('/api/memory') })
  const entries: Entry[] = q.data?.memory ?? []
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: entries.length }
    for (const e of entries) c[e.kind] = (c[e.kind] || 0) + 1
    return c
  }, [entries])
  const shown = entries.filter(e =>
    (kind === 'all' || e.kind === kind) &&
    (!search.trim() || e.text.toLowerCase().includes(search.trim().toLowerCase())))
  const refresh = () => qc.invalidateQueries({ queryKey: ['memory'] })

  async function run(fn: () => Promise<any>, ok: string) {
    setBusy(true)
    try { await fn(); await refresh(); toast(ok, { type: 'success' }) }
    catch (e: any) { toast(e.message || 'Failed', { type: 'warning' }) }
    finally { setBusy(false) }
  }
  const add = () => newText.trim() && run(async () => {
    await api('/api/memory', { method: 'POST', body: JSON.stringify({ text: newText.trim(), kind: newKind }) })
    setNewText('')
  }, 'Memory saved — Nexora ab ye yaad rakhega')
  const saveEdit = () => editId && run(async () => {
    await api('/api/memory', { method: 'PATCH', body: JSON.stringify({ id: editId, text: editText.trim(), kind: editKind }) })
    setEditId(null)
  }, 'Memory updated')
  const remove = (e: Entry) => {
    if (!window.confirm('Ye memory delete kar dein? Nexora ye bhool jayega.')) return
    run(() => api('/api/memory', { method: 'DELETE', body: JSON.stringify({ id: e.id }) }), 'Memory deleted')
  }
  function exportMemory(format: 'json' | 'md') {
    const data = format === 'json'
      ? JSON.stringify({ exported_at: new Date().toISOString(), total: entries.length, memory: entries }, null, 2)
      // Multiline text continuation indent se — roundtrip par bogus facts nahi bante.
      : `# Nexora Memory (${entries.length})\n\n` + entries.map(e => `- [${e.kind}] ${e.text.replace(/\r?\n/g, '\n  ')}`).join('\n') + '\n'
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type: 'text/plain' }))
    a.download = `nexora-memory-${new Date().toISOString().slice(0, 10)}.${format}`
    a.click(); URL.revokeObjectURL(a.href)
    toast('Memory exported', { type: 'success' })
  }
  async function importFile(file: File) {
    const text = await file.text()
    let list: any[] = []
    try {
      const parsed = JSON.parse(text)
      list = Array.isArray(parsed) ? parsed : (parsed.memory || parsed.entries || [])
    } catch {
      // MD roundtrip: heading skip (bogus fact tha), '- [kind] text' asal entry,
      // indent wali line pichli entry ki continuation, baqi plain lines fact.
      list = []
      for (const raw of text.split(/\r?\n/)) {
        if (/^\s{2,}\S/.test(raw) && list.length) { list[list.length - 1].text += '\n' + raw.trim(); continue }
        const line = raw.trim()
        if (!line || /^#{1,6}\s/.test(line)) continue
        const m = line.match(/^-\s+\[(rule|correction|like|dislike|fact|preference)\]\s*(.*)$/i)
        if (m) { if (m[2].trim()) list.push({ kind: m[1].toLowerCase(), text: m[2].trim() }); continue }
        const plain = line.replace(/^-\s+/, '').trim()
        if (plain.length > 3 && !/^nexora memory \(\d+\)$/i.test(plain)) list.push({ kind: 'fact', text: plain })
      }
    }
    if (!list.length) { toast('File mein memory nahi mili', { type: 'warning' }); return }
    run(async () => {
      const r = await api('/api/memory', { method: 'POST', body: JSON.stringify({ action: 'import', entries: list }) })
      toast(`${r.added} memories imported, ${r.skipped} skipped`, { type: 'success' })
    }, 'Import done')
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto" style={{ backgroundColor: 'var(--theme-bg)', color: 'var(--theme-text)' }}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5 md:py-8">
        <div className="flex items-start gap-3.5">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl text-white" style={{ background: 'var(--theme-grad)' }}>
            <HugeiconsIcon icon={BrainIcon} size={22} strokeWidth={1.7} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold tracking-tight">Memory</h1>
            <p className="mt-0.5 text-[13px]" style={{ color: 'var(--theme-muted)' }}>
              Jo Nexora ne aap se seekha hai — rules, pasand, aur mistakes jin se wo improve karta hai. Har chat mein ye memory istemal hoti hai.
            </p>
          </div>
          <div className="shrink-0 rounded-2xl px-3.5 py-2 text-center" style={card}>
            <div className="text-lg font-bold leading-none">{entries.length}</div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--theme-muted)' }}>Memories</div>
          </div>
        </div>

        <div className="mt-5 rounded-2xl p-4" style={card}>
          <div className="text-[13px] font-semibold">Add memory</div>
          <textarea value={newText} onChange={e => setNewText(e.target.value)} rows={2}
            placeholder="e.g. Hamesha Roman Urdu mein jawab do / Flagship model kabhi use mat karo"
            className="mt-2.5 w-full resize-none rounded-xl px-3.5 py-2.5 text-sm outline-none transition-shadow focus:ring-2 focus:ring-violet-500/40" style={input} />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <select value={newKind} onChange={e => setNewKind(e.target.value)}
              className="rounded-xl px-3 py-2 text-[13px] font-medium outline-none" style={input}>
              {KINDS.slice(1).map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
            <button disabled={busy || !newText.trim()} onClick={add} className={btn + ' text-white'} style={{ background: 'var(--theme-grad)' }}>Save memory</button>
            <span className="mx-1 hidden h-5 w-px sm:block" style={{ backgroundColor: 'var(--theme-border)' }} />
            <button disabled={busy} onClick={() => fileRef.current?.click()} className={btn} style={input}>Import</button>
            <button disabled={!entries.length} onClick={() => exportMemory('json')} className={btn} style={input}>Export JSON</button>
            <button disabled={!entries.length} onClick={() => exportMemory('md')} className={btn} style={input}>Export MD</button>
            <input ref={fileRef} type="file" accept=".json,.md,.txt" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = '' }} />
          </div>
        </div>

        <div className="relative mt-5">
          <HugeiconsIcon icon={Search01Icon} size={16} strokeWidth={1.7}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--theme-muted)' }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search memory…"
            className="w-full rounded-2xl py-2.5 pl-10 pr-3.5 text-sm outline-none transition-shadow focus:ring-2 focus:ring-violet-500/40" style={input} />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {KINDS.map(k => (
            <button key={k.id} onClick={() => setKind(k.id)}
              className="rounded-full px-3 py-1.5 text-xs font-semibold transition-all active:scale-[.97]"
              style={kind === k.id
                ? { background: 'var(--theme-grad)', color: '#fff' }
                : { ...input, color: 'var(--theme-muted)' }}>
              {k.label} · {counts[k.id] || 0}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-2.5 pb-8">
          {q.isLoading ? <div className="rounded-2xl p-8 text-center text-sm" style={{ ...card, color: 'var(--theme-muted)' }}>Loading memory…</div>
          : q.error ? <div className="rounded-2xl p-8 text-center text-sm text-red-600" style={card}>{(q.error as Error).message}</div>
          : shown.length === 0 ? (
            <div className="rounded-2xl p-10 text-center" style={card}>
              <div className="text-sm font-semibold">Abhi koi memory nahi</div>
              <p className="mx-auto mt-1 max-w-sm text-[13px]" style={{ color: 'var(--theme-muted)' }}>
                Chat mein "yaad rakho…" keh dein, ya upar se khud add karein. Correction dein ge to Nexora mistake yaad karke dobara nahi karega.
              </p>
            </div>
          ) : shown.map(e => (
            <div key={e.id} className="rounded-2xl p-4 transition-shadow hover:shadow-md" style={card}>
              {editId === e.id ? (
                <div>
                  <textarea value={editText} onChange={ev => setEditText(ev.target.value)} rows={3} autoFocus
                    className="w-full resize-none rounded-xl px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-violet-500/40" style={input} />
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <select value={editKind} onChange={ev => setEditKind(ev.target.value)}
                      className="rounded-xl px-3 py-2 text-[13px] font-medium outline-none" style={input}>
                      {KINDS.slice(1).map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
                    </select>
                    <button disabled={busy || !editText.trim()} onClick={saveEdit} className={btn + ' text-white'} style={{ background: 'var(--theme-grad)' }}>Save</button>
                    <button disabled={busy} onClick={() => setEditId(null)} className={btn} style={input}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white"
                    style={{ backgroundColor: KIND_STYLE[e.kind] || '#6b7280' }}>
                    {KINDS.find(k => k.id === e.kind)?.label.split(' ')[0] || e.kind}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-relaxed">{e.text}</p>
                    {e.at && <p className="mt-1 text-[11px]" style={{ color: 'var(--theme-muted)' }}>
                      {new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      {e.updated_at ? ' · edited' : ''}
                    </p>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button title="Edit" disabled={busy}
                      onClick={() => { setEditId(e.id); setEditText(e.text); setEditKind(e.kind) }}
                      className="flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--theme-hover)]" style={{ color: 'var(--theme-muted)' }}>
                      <HugeiconsIcon icon={PencilEdit02Icon} size={15} strokeWidth={1.7} />
                    </button>
                    <button title="Delete" disabled={busy} onClick={() => remove(e)}
                      className="flex size-8 items-center justify-center rounded-lg text-base transition-colors hover:bg-red-50 hover:text-red-600" style={{ color: 'var(--theme-muted)' }}>×</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
