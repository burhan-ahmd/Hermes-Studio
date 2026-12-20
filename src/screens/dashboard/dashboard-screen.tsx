import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ReactNode } from 'react'
import type { HermesSession } from '@/server/hermes-api'
import type { ActivityDay } from '@/lib/dashboard-stats'
import { cn } from '@/lib/utils'

// Dashboard ke tamam counters ek hi payload (/api/nexora/stats) se aate
// hain — pehle top tiles sessions-summary se (tokenCount hardcoded 0) aur
// neeche wala card alag counter se tha, is liye numbers aapas mein
// contradict karte thay. Loading/fail par '—', fake 0 kabhi nahi.
type DashboardStats = {
  connected_count?: number
  connected_apps?: Array<string>
  composio_configured?: boolean
  catalog_total?: number | null
  tool_calls_used?: number
  tools_by_name?: Record<string, number>
  web_searches?: number
  /** Sirf apni Nexora API key se aayi calls (model calls nahi) */
  api_calls?: number
  /** Processed chat turns (bumpStat) */
  chat_turns?: number
  memory_count?: number
  cost_note?: string
  free_tool_call_limit?: number
  tool_calls_remaining?: number
  recent_errors?: Array<{ at: string; source: string; message: string }>
  sessions_total?: number
  messages_total?: number
  tokens_total?: number
  tokens_source?: 'provider' | 'estimated'
  activity_14d?: Array<ActivityDay>
}

function useDashboardStats() {
  return useQuery({
    queryKey: ['nexora', 'stats'],
    queryFn: async (): Promise<DashboardStats> => {
      const r = await fetch('/api/nexora/stats')
      if (!r.ok) throw new Error(`stats ${r.status}`)
      return r.json()
    },
    staleTime: 15_000, refetchInterval: 30_000,
  })
}

// Online badge ka asal source — hero aur Model card ek hi query share
// karte hain. Pehle hero mein "Online" hardcoded tha.
function useConnectionStatus() {
  return useQuery({
    queryKey: ['hermes', 'connection-status'],
    queryFn: async () => {
      const res = await fetch('/api/connection-status', { signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error(`connection-status ${res.status}`)
      return res.json() as Promise<{ status: string; chatReady: boolean }>
    },
    staleTime: 5_000, refetchInterval: 10_000, retry: 3,
  })
}

// ── Helpers ──────────────────────────────────────────────────────

function timeAgo(ts: number): string {
  const diff = Date.now() / 1000 - ts
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}


// Nexora/Composio stats: connected apps, tools used, cost, conversations.
// Values wohi payload jo top tiles use karte hain — ek number, ek sach.
function NexoraStatsCard({ d }: { d: DashboardStats }) {
  const tiles: Array<[string, string, string]> = [
    ['Connected Apps', String(d.connected_count ?? '—'), (d.connected_apps || []).join(', ') || (d.composio_configured ? 'koi app connect nahi' : 'Composio key env mein nahi lagi')],
    ['Catalog Apps', String(d.catalog_total ?? '—'), 'one-click attach'],
    ['Tool Calls Used', String(d.tool_calls_used ?? '—'), d.free_tool_call_limit ? `${d.tool_calls_remaining} / ${d.free_tool_call_limit} free baqi` : ''],
    ['Web Searches', String(d.web_searches ?? '—'), 'internet tool'],
    // api_calls sirf apni Nexora API key wali calls hain, model calls nahi —
    // label scope wazeh kehta hai taake 0 chat activity se contradict na kare.
    ['Own API Calls', String(d.api_calls ?? '—'), 'Nexora API key se aayi calls'],
    // Stored messages ka asal total (top "Messages" tile wala hi number);
    // processed turns alag cheez hai, sub mein wazeh likha hai.
    ['Chat Messages', String(d.messages_total ?? '—'), d.chat_turns !== undefined ? `stored messages · ${d.chat_turns} turns processed` : 'stored messages'],
    ['Memory', String(d.memory_count ?? '—'), 'seekhi hui baatein'],
    // Provider billing yahan meter nahi hoti — hardcoded $0 fake tha.
    ['Cost', '—', 'provider billing yahan meter nahi hoti'],
  ]
  return (
    <GlassCard title="Connectors & Usage" accentColor="#6d28d9">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="rounded-2xl border p-3" style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-card)' }}>
            <div className="flex items-center gap-2"><span className="grid size-6 place-items-center rounded-lg text-[11px] font-bold text-white" style={{ background: 'linear-gradient(135deg,#6d28d9,#2563eb)' }}>✦</span><span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--theme-muted)' }}>{label}</span></div>
            <div className="mt-1.5 text-2xl font-extrabold" style={{ color: 'var(--theme-text)' }}>{value}</div>
            <div className="mt-0.5 break-words text-[11px] leading-snug" title={sub} style={{ color: 'var(--theme-muted)' }}>{sub}</div>
          </div>
        ))}
      </div>
      {d.tools_by_name && Object.keys(d.tools_by_name).length > 0 && (
        <div className="mt-3 text-xs" style={{ color: 'var(--theme-muted)' }}>
          Tools used: {Object.entries(d.tools_by_name).map(([k, v]: any) => `${k} ×${v}`).join(' · ')}
        </div>
      )}
      {d.cost_note && <div className="mt-1 text-[11px]" style={{ color: 'var(--theme-muted)' }}>{d.cost_note}</div>}
          {(d.recent_errors||[]).length ? (<div className="mt-4"><div className="mb-1 text-[11px] font-semibold uppercase tracking-wide" style={{ color: '#dc2626' }}>⚠ Recent Errors (Activity)</div>{(d.recent_errors||[]).slice(0,5).map((e:any,i:number)=>(<div key={i} className="break-all rounded-lg px-2 py-1 text-[11px]" title={e.message} style={{ background: 'rgba(220,38,38,.07)', color: 'var(--theme-text)' }}>{new Date(e.at).toLocaleTimeString()} · {e.source}: {e.message}</div>))}</div>) : null}
      {d.free_tool_call_limit ? (<div className="mt-4"><div className="mb-1 flex justify-between text-[11px] font-semibold" style={{ color: 'var(--theme-muted)' }}><span>Composio free usage</span><span>{d.tool_calls_used} / {d.free_tool_call_limit}</span></div><div className="h-2.5 overflow-hidden rounded-full" style={{ background: 'var(--theme-border)' }}><div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, ((d.tool_calls_used||0)/d.free_tool_call_limit)*100)}%`, background: 'linear-gradient(90deg,#6d28d9,#2563eb)' }} /></div></div>) : null}
</GlassCard>
  )
}

// ── Glass Card ───────────────────────────────────────────────────

function GlassCard({
  title,
  titleRight,
  accentColor,
  noPadding,
  className,
  children,
}: {
  title?: string
  titleRight?: ReactNode
  accentColor?: string
  noPadding?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'relative flex flex-col overflow-hidden rounded-xl border transition-colors',
        className,
      )}
      style={{
        background: 'var(--theme-card)',
        borderColor: 'var(--theme-border)',
      }}
    >
      {accentColor && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: `linear-gradient(90deg, ${accentColor}, ${accentColor}50, transparent)`,
          }}
        />
      )}
      {title && (
        <div className="flex items-center justify-between px-5 pt-4 pb-0">
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted">
            {title}
          </h3>
          {titleRight}
        </div>
      )}
      <div className={cn('flex-1', noPadding ? '' : 'px-5 pb-4 pt-3')}>
        {children}
      </div>
    </div>
  )
}

function EnhancedBadge({ label = 'Enhanced API' }: { label?: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-700">
      {label}
    </span>
  )
}

function UnavailableWidget({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <GlassCard
      title={title}
      titleRight={<EnhancedBadge />}
      accentColor="#f59e0b"
      className="h-full"
    >
      <div className="flex h-full min-h-[180px] items-center justify-center rounded-lg border border-dashed border-[var(--theme-border)] bg-[var(--theme-card2)] px-4 text-center">
        <p className="text-sm text-muted">{description}</p>
      </div>
    </GlassCard>
  )
}

// ── System Glance (status bar) ───────────────────

function SystemGlance({
  sessions,
  connected,
  model,
  provider,
  tokens,
  cost,
}: {
  sessions: number
  connected: boolean
  model: string
  provider: string
  tokens: string
  cost: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] px-5 py-2.5 backdrop-blur-sm">
      <span
        className={cn(
          'size-2 shrink-0 rounded-full',
          connected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500',
        )}
      />
      <div className="flex flex-1 items-center gap-x-4 overflow-x-auto">
        <span className="text-xs font-medium text-ink">{model}</span>
        <span className="text-muted">·</span>
        <span className="text-xs text-neutral-500">{provider}</span>
        <span className="text-muted">·</span>
        <span className="text-xs text-neutral-500">{sessions} sessions</span>
        <span className="text-muted">·</span>
        <span className="text-xs font-bold tabular-nums text-ink">
          {tokens} tokens
        </span>
        <span className="text-muted">·</span>
        <span className="text-xs text-neutral-400">{cost}</span>
      </div>
    </div>
  )
}

// ── Metric Tile ──────────────────────────────────────────────────

function MetricTile({
  label,
  value,
  sub,
  icon,
  accentColor,
}: {
  label: string
  value: string
  sub?: string
  icon: string
  accentColor: string
}) {
  return (
    <GlassCard accentColor={accentColor}>
      <div className="flex items-start justify-between">
        <div className="flex flex-col gap-0.5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted">
            {label}
          </div>
          <div className="text-2xl font-bold tabular-nums text-ink">
            {value}
          </div>
          {sub && <div className="text-[11px] text-muted">{sub}</div>}
        </div>
        <div
          className="flex size-8 items-center justify-center rounded-lg text-base"
          style={{ background: `${accentColor}15` }}
        >
          {icon}
        </div>
      </div>
    </GlassCard>
  )
}

// ── Activity Chart ───────────────────────────────────────────────

function ActivityChart({ activity }: { activity?: Array<ActivityDay> }) {
  // Server har message ko us ke asal timestamp wale din (PKT) mein bucket
  // karta hai. Pehle poori session updatedAt wale din par girti thi aur
  // leading khaali din trim ho jate thay — sirf 0 se total tak ek fake
  // diagonal line banti thi. Ab poore 14 din, khaali din zero ke saath.
  const chartData = activity ?? []
  const hasActivity = chartData.some((d) => d.messages > 0 || d.sessions > 0)

  return (
    <GlassCard
      title="Activity"
      titleRight={<span className="text-[10px] text-muted">14 days · PKT</span>}
      accentColor="#6366f1"
      className="h-full"
    >
      {!hasActivity && (
        <div className="py-2 text-center text-xs text-neutral-400">
          {activity ? 'Last 14 days mein koi message activity nahi' : 'Activity load ho rahi hai…'}
        </div>
      )}
      <div className="h-[200px] w-full -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          {/* Dual Y-axis: messages (left, larger values) + sessions (right, smaller values).
              Without this, sessions flatlines at zero because message counts dominate
              the shared scale. */}
          <AreaChart
            data={chartData}
            margin={{ top: 8, right: 32, left: -16, bottom: 0 }}
          >
            <defs>
              <linearGradient id="g-sessions" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} />
                <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="g-messages" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22c55e" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#22c55e" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#333" opacity={0.3} />
            <XAxis
              dataKey="label"
              interval="preserveStartEnd"
              tick={{ fontSize: 10, fill: '#666' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              yAxisId="left"
              domain={[0, 'auto']}
              tick={{ fontSize: 10, fill: '#22c55e' }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={28}
            />
            <YAxis
              yAxisId="right"
              domain={[0, 'auto']}
              orientation="right"
              tick={{ fontSize: 10, fill: '#6366f1' }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={28}
            />
            <Tooltip
              contentStyle={{
                background: '#1a1a2e',
                border: '1px solid #333',
                borderRadius: '8px',
                fontSize: '11px',
              }}
              labelStyle={{ color: '#888', fontSize: '10px' }}
            />
            <Area
              yAxisId="left"
              type="linear"
              dataKey="messages"
              stroke="#22c55e"
              fill="url(#g-messages)"
              strokeWidth={1.5}
              dot={{ r: 2 }}
            />
            <Area
              yAxisId="right"
              type="linear"
              dataKey="sessions"
              stroke="#6366f1"
              fill="url(#g-sessions)"
              strokeWidth={2}
              dot={{ r: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-5 mt-2 text-[10px] text-neutral-500">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-[#6366f1]" />
          Sessions
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-[#22c55e]" />
          Messages
        </span>
      </div>
    </GlassCard>
  )
}

// ── Model Card ───────────────────────────────────────────────────

function ModelCard() {
  const configQuery = useQuery({
    queryKey: ['hermes-config'],
    queryFn: async () => {
      const res = await fetch('/api/hermes-config')
      if (!res.ok) return null
      return res.json() as Promise<Record<string, unknown>>
    },
    staleTime: 30_000,
  })
  const connectionQuery = useConnectionStatus()
  const config = configQuery.data as Record<string, unknown> | undefined
  const modelName = (config?.activeModel ?? '—') as string
  const provider = (config?.activeProvider ?? '—') as string
  const configBlock = config?.config as Record<string, unknown> | undefined
  const modelBlock = configBlock?.model as Record<string, unknown> | undefined
  const baseUrl = (modelBlock?.base_url ??
    configBlock?.base_url ??
    '') as string
  const connected = connectionQuery.data?.chatReady ?? false
  const checking = connectionQuery.isPending || (connectionQuery.isFetching && !connectionQuery.data)
  const fallbackBlock = config?.fallback_model as
    | Record<string, unknown>
    | undefined
  const fallbackModel = fallbackBlock?.model as string | undefined

  return (
    <GlassCard
      title="Model"
      titleRight={
        <span
          className={cn(
            'inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full',
            connected
              ? 'text-emerald-400 bg-emerald-500/10'
              : 'text-red-400 bg-red-500/10',
          )}
        >
          <span
            className={cn(
              'size-1.5 rounded-full',
              connected ? 'bg-emerald-500' : 'bg-red-500',
            )}
          />
          {checking ? 'Checking…' : connected ? 'Online' : 'Offline'}
        </span>
      }
      accentColor={checking ? '#f59e0b' : connected ? '#22c55e' : '#ef4444'}
      className="h-full"
    >
      <div className="space-y-2">
        <div className="flex items-center gap-3 rounded-lg p-2.5 bg-[var(--theme-card2)] border border-[var(--theme-border)]">
          <div className="flex size-7 items-center justify-center rounded-md bg-indigo-500/10 text-sm">
            🤖
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[13px] font-bold text-ink truncate">
              {typeof modelName === 'string' ? modelName : '—'}
            </div>
            <div className="text-[10px] text-muted font-mono truncate">
              {provider}
              {baseUrl ? ` · ${baseUrl}` : ''}
            </div>
          </div>
        </div>
        {fallbackModel && (
          <div className="flex items-center gap-3 rounded-lg p-2.5 bg-[var(--theme-card2)] border border-[var(--theme-border)]">
            <div className="flex size-7 items-center justify-center rounded-md bg-amber-500/10 text-sm">
              🔄
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[13px] text-ink truncate">
                {fallbackModel}
              </div>
              <div className="text-[10px] text-muted font-mono truncate">
                {(fallbackBlock?.provider as string) ?? ''}
              </div>
            </div>
          </div>
        )}
      </div>
    </GlassCard>
  )
}

// ── Skills Widget ────────────────────────────────────────────────

function SkillsWidget() {
  const skillsQuery = useQuery({
    queryKey: ['hermes-skills'],
    queryFn: async () => {
      const res = await fetch(
        '/api/skills?tab=installed&limit=8&summary=search',
      )
      if (!res.ok) return []
      const data = await res.json()
      return (data?.skills ?? []) as Array<Record<string, unknown>>
    },
    staleTime: 30_000,
  })

  const skills = skillsQuery.data ?? []

  return (
    <GlassCard
      title="Skills"
      titleRight={
        <span className="text-[10px] text-muted">
          {skills.length} installed
        </span>
      }
      accentColor="#f59e0b"
    >
      {skills.length === 0 ? (
        <div className="text-xs text-neutral-400 py-4 text-center">
          No skills installed
        </div>
      ) : (
        <div className="space-y-1.5">
          {skills.slice(0, 6).map((skill, i) => (
            <div
              key={String(skill.name ?? i)}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-[var(--theme-card2)] transition-colors"
            >
              <span className="text-xs">📦</span>
              <span className="text-xs font-medium text-ink truncate flex-1">
                {String(skill.name ?? 'Unnamed')}
              </span>
              {skill.enabled !== false && (
                <span className="size-1.5 rounded-full bg-emerald-500/60" />
              )}
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  )
}

// ── Quick Action ─────────────────────────────────────────────────

function QuickAction({
  label,
  icon,
  onClick,
  accentColor,
  disabled,
  badge,
}: {
  label: string
  icon: string
  onClick: () => void
  accentColor: string
  disabled?: boolean
  badge?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'relative overflow-hidden flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition-all',
        'border-[var(--theme-border)] bg-[var(--theme-card)] text-left',
        disabled
          ? 'cursor-not-allowed opacity-60'
          : 'hover:border-[var(--theme-accent-border)] hover:scale-[1.01] active:scale-[0.99]',
      )}
    >
      <div
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-sm"
        style={{ background: `${accentColor}18` }}
      >
        {icon}
      </div>
      <span
        className="min-w-0 flex-1 text-xs font-semibold"
        style={{ color: 'var(--theme-text)' }}
      >
        {label}
      </span>
      {badge ? (
        <span className="ml-auto shrink-0 rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-amber-700">
          {badge}
        </span>
      ) : null}
      <div
        className="absolute bottom-0 left-0 right-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, ${accentColor}, transparent)`,
        }}
      />
    </button>
  )
}

// ── Session Row (minimal) ────────────────────────────────────────

function SessionRow({
  session,
  maxMessages,
  onClick,
}: {
  session: HermesSession
  maxMessages: number
  onClick: () => void
}) {
  const tokens = (session.input_tokens ?? 0) + (session.output_tokens ?? 0)
  const msgs = session.message_count ?? 0
  const tools = session.tool_call_count ?? 0
  // Bar asal message count par hai — local mode mein per-session tokens
  // record hi nahi hote (0), un par bar hamesha khaali/fake lagta tha.
  const barWidth = maxMessages > 0 ? Math.max(1, (msgs / maxMessages) * 100) : 0

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left px-4 py-2.5 rounded-lg hover:bg-[var(--theme-card2)] transition-colors group"
    >
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[13px] font-medium text-ink truncate flex-1 group-hover:text-ink">
          {session.title || session.id}
        </span>
        <span className="text-[10px] tabular-nums text-muted shrink-0">
          {session.started_at ? timeAgo(session.started_at) : ''}
        </span>
      </div>
      {(session as any).preview ? (
        <div className="truncate text-[11px] text-neutral-500 mb-1">{(session as any).preview}</div>
      ) : null}
      <div className="flex items-center gap-2 text-[10px] text-neutral-500 mb-1.5">
        {session.model && (
          <span className="font-mono px-1.5 py-0.5 rounded text-[9px] bg-indigo-500/10 text-indigo-400 font-medium">
            {session.model}
          </span>
        )}
        <span>{msgs} msgs</span>
        {session.started_at ? <span>{new Date(session.started_at * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span> : null}
        {tools > 0 && <span>{tools} tools</span>}
        {tokens > 0 && <span>{formatNumber(tokens)} tok</span>}
      </div>
      <div className="h-[3px] rounded-full w-full bg-[var(--theme-border)] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{
            width: `${barWidth}%`,
            background: 'linear-gradient(90deg, #6366f1, #a855f7)',
          }}
        />
      </div>
    </button>
  )
}

// ── Main Dashboard ───────────────────────────────────────────────

export function DashboardScreen() {
  const navigate = useNavigate()
  const sessionsQuery = useQuery({
    // Use a dedicated query key — NOT chatQueryKeys.sessions — to avoid
    // cache collisions with the chat sidebar which fetches fewer sessions
    // and overwrites the dashboard's larger dataset.
    // Also use the workspace proxy (/api/sessions) rather than the server-side
    // listSessions() — the latter calls the gateway via HERMES_API which is
    // only available server-side and returns nothing when called from the client.
    queryKey: ['dashboard', 'sessions'],
    queryFn: async () => {
      const res = await fetch('/api/sessions?limit=200&offset=0')
      if (!res.ok) return []
      const data = (await res.json()) as {
        sessions?: Array<Record<string, unknown>>
      }
      return (data.sessions ?? []).map((s) => {
        const ts = (v: unknown) =>
          typeof v === 'number' ? v / 1000 : typeof v === 'string' ? Date.parse(v) / 1000 : undefined
        return {
          id: (s.key ?? s.id) as string,
          title: (s.label ?? s.title ?? s.derivedTitle ?? null) as string | null,
          preview: (s.preview ?? '') as string,
          started_at: ts(s.updatedAt) ?? ts(s.createdAt) ?? ts(s.startedAt),
          message_count: ((s.message_count ?? s.messageCount) as number | undefined) ?? 0,
          tool_call_count: ((s.tool_call_count ?? s.toolCallCount) as number | undefined) ?? 0,
          input_tokens: (s.tokenCount as number | undefined) ?? 0,
          output_tokens: 0,
        }
      }) as Array<HermesSession & { preview?: string }>
    },
    staleTime: 10_000,
    refetchInterval: 30_000,
  })

  const sessions = (sessionsQuery.data ?? [])

  // Tamam counters ek hi stats payload se. Sessions list sirf Recent
  // Sessions ke liye hai; stats fail ho to sessions/messages wahan se
  // fallback, lekin tool/token fake 0 ki jagah '—' rahenge.
  const statsQuery = useDashboardStats()
  const d: DashboardStats = statsQuery.data ?? {}
  const connectionQuery = useConnectionStatus()
  const online = connectionQuery.data?.chatReady ?? false
  const checkingOnline =
    connectionQuery.isPending || (connectionQuery.isFetching && !connectionQuery.data)

  const fallback = useMemo(() => {
    let totalMessages = 0
    for (const s of sessions) totalMessages += s.message_count ?? 0
    return { totalSessions: sessions.length, totalMessages }
  }, [sessions])
  const totalSessions = d.sessions_total ?? (sessionsQuery.data ? fallback.totalSessions : undefined)
  const totalMessages = d.messages_total ?? (sessionsQuery.data ? fallback.totalMessages : undefined)

  const recentSessions = useMemo(
    () =>
      [...sessions]
        .sort((a, b) => (b.started_at ?? 0) - (a.started_at ?? 0))
        .slice(0, 6),
    [sessions],
  )

  const maxMessages = useMemo(() => {
    let max = 0
    for (const s of recentSessions) max = Math.max(max, s.message_count ?? 0)
    return max
  }, [recentSessions])

  return (
    <div className="min-h-full px-4 py-4 md:px-8 md:py-6 lg:px-10 space-y-5 pb-28">
      {/* ── Premium Hero ── */}
      <div className="relative overflow-hidden rounded-[28px] p-5 md:p-7 text-white shadow-xl" style={{ background: 'linear-gradient(135deg,#4c1d95,#6d28d9 45%,#2563eb)' }}>
        <div className="pointer-events-none absolute -right-10 -top-10 size-44 rounded-full bg-white/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-14 left-1/3 size-44 rounded-full bg-cyan-300/20 blur-2xl" />
        <div className="relative flex items-center gap-4">
          <img src="/logo-icon.png" alt="Nexora" className="size-14 md:size-16 rounded-2xl shadow-lg ring-2 ring-white/40" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[.2em] text-white/70">Assalamualaikum Ustad Ji</div>
            <h1 className="truncate text-2xl md:text-3xl font-extrabold tracking-tight">Nexora Dashboard</h1>
            <p className="text-sm text-white/80">Your AI workforce, on autopilot ✦</p>
          </div>
          <span className="ml-auto hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold"><span className={cn('size-2 rounded-full', checkingOnline ? 'bg-amber-300 animate-pulse' : online ? 'bg-emerald-300' : 'bg-red-400')} /> {checkingOnline ? 'Checking…' : online ? 'Online' : 'Offline'}</span>
        </div>
        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([['💬','New Chat','/chat/new'],['🔌','Connectors','/connectors'],['💻','Terminal','/terminal'],['🧩','Skills','/skills']] as const).map(([icon,label,to])=>(
            <button key={label} type="button" onClick={()=>navigate({to: to as any})} className="flex items-center justify-center gap-2 rounded-2xl bg-white/15 px-3 py-3 text-sm font-bold backdrop-blur transition hover:bg-white/25 active:scale-[.98]">{icon} {label}</button>
          ))}
        </div>
      </div>

      {/* ── Metrics Row ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label="Sessions"
          value={totalSessions === undefined ? '—' : formatNumber(totalSessions)}
          icon="💬"
          accentColor="#6366f1"
        />
        <MetricTile
          label="Messages"
          value={totalMessages === undefined ? '—' : formatNumber(totalMessages)}
          sub="stored messages"
          icon="✉️"
          accentColor="#22c55e"
        />
        <MetricTile
          label="Tool Calls"
          value={d.tool_calls_used === undefined ? '—' : formatNumber(d.tool_calls_used)}
          sub="asal executions"
          icon="🔧"
          accentColor="#f59e0b"
        />
        <MetricTile
          label="Tokens"
          value={
            d.tokens_total === undefined
              ? '—'
              : `${d.tokens_source === 'estimated' ? '≈' : ''}${formatNumber(d.tokens_total)}`
          }
          sub={
            d.tokens_source === 'estimated'
              ? 'estimated · provider usage record nahi hota'
              : d.tokens_source === 'provider'
                ? 'provider-reported'
                : undefined
          }
          icon="⚡"
          accentColor="#a855f7"
        />
      </div>

      <NexoraStatsCard d={d} />

      {/* ── Charts + Model + Skills ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5">
          <ActivityChart activity={d.activity_14d} />
        </div>
        <div className="lg:col-span-4">
          <ModelCard />
        </div>
        <div className="lg:col-span-3">
          <SkillsWidget />
        </div>
      </div>

      {/* ── Recent Sessions (minimal) ── */}
      <GlassCard
        title="Recent Sessions"
        titleRight={
          <button
            type="button"
            className="text-[10px] text-muted hover:text-neutral-300 transition-colors"
            onClick={() =>
              navigate({
                to: '/chat/$sessionKey',
                params: { sessionKey: 'main' },
              })
            }
          >
            View all →
          </button>
        }
        accentColor="#6366f1"
        noPadding
      >
        <div className="py-1">
          {recentSessions.length === 0 ? (
            <div className="text-xs text-neutral-400 py-8 text-center">
              No sessions yet — start a chat!
            </div>
          ) : (
            recentSessions.map((s) => (
              <SessionRow
                key={s.id}
                session={s}
                maxMessages={maxMessages}
                onClick={() =>
                  navigate({
                    to: '/chat/$sessionKey',
                    params: { sessionKey: s.id },
                  })
                }
              />
            ))
          )}
        </div>
      </GlassCard>
    </div>
  )
}
