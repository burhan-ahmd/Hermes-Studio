/**
 * AgentStatusStrip — top telemetry bar for the nexora-white theme.
 *
 * Shows: brand mark | session context | active model | latency | connection status
 * Visible only when [data-theme='nexora-white'] is active (controlled via CSS).
 */
import { useQuery } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'

type ConnectionStatus = {
  status: 'connected' | 'enhanced' | 'partial' | 'disconnected'
  activeModel: string
  hermesUrl: string
  chatReady: boolean
}

async function fetchStatus(): Promise<ConnectionStatus> {
  const res = await fetch('/api/connection-status', {
    signal: AbortSignal.timeout(4000),
  })
  if (!res.ok) throw new Error('fetch failed')
  return res.json() as Promise<ConnectionStatus>
}

function StatusPip({ status }: { status: ConnectionStatus['status'] | undefined }) {
  const color =
    status === 'enhanced' || status === 'connected'
      ? '#22d3ee'
      : status === 'partial'
        ? '#fbbf24'
        : '#f87171'
  return (
    <span
      className="inline-block rounded-full shrink-0"
      style={{
        width: 6,
        height: 6,
        background: color,
        boxShadow: `0 0 6px ${color}88`,
      }}
    />
  )
}

function truncateModel(model: string): string {
  if (!model) return '—'
  // Strip common prefixes for display
  return model.replace(/^(accounts\/|fireworks\/|openai\/|anthropic\/|meta-llama\/)/i, '')
}

export function AgentStatusStrip() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  const { data, isLoading } = useQuery({
    queryKey: ['hermes', 'connection-status'],
    queryFn: fetchStatus,
    refetchInterval: 20_000,
    retry: false,
    staleTime: 15_000,
  })

  // Derive session label from route
  const sessionLabel = (() => {
    const m = pathname.match(/^\/chat\/(.+)$/)
    if (m) return m[1].slice(0, 12)
    if (pathname === '/new') return 'new'
    return null
  })()

  const model = truncateModel(data?.activeModel ?? '')
  const statusLabel =
    isLoading ? 'PROBING' :
    data?.status === 'enhanced' ? 'ENHANCED' :
    data?.status === 'connected' ? 'ONLINE' :
    data?.status === 'partial' ? 'PARTIAL' :
    'OFFLINE'

  return (
    <div className="agent-status-strip" aria-hidden="true">
      {/* Brand */}
      <span
        className="flex items-center gap-1.5 shrink-0 select-none"
        style={{ color: '#0284c7', fontWeight: 600, letterSpacing: '0.12em' }}
      >
        <span style={{ fontSize: 13, lineHeight: 1 }}>◈</span>
        <span style={{ fontSize: 10.5 }}>HERMES OS</span>
      </span>

      {/* Separator */}
      <span style={{ color: '#cbd5e1', fontSize: 16, lineHeight: 1, userSelect: 'none' }}>│</span>

      {/* Session */}
      {sessionLabel ? (
        <span style={{ color: '#64748b', fontSize: 10 }}>
          SESSION <span style={{ color: '#0f766e' }}>{sessionLabel}</span>
        </span>
      ) : (
        <span style={{ color: '#94a3b8', fontSize: 10 }}>NO ACTIVE SESSION</span>
      )}

      {/* Grow */}
      <span className="flex-1" />

      {/* Model */}
      {model !== '—' && (
        <span style={{ color: '#4f46e5', fontSize: 10, maxWidth: 180 }} className="truncate">
          {model}
        </span>
      )}

      {/* Separator */}
      <span style={{ color: '#cbd5e1', fontSize: 16, lineHeight: 1, userSelect: 'none' }}>│</span>

      {/* Status */}
      <span className="flex items-center gap-1.5">
        <StatusPip status={data?.status} />
        <span style={{ color: data?.status === 'connected' || data?.status === 'enhanced' ? '#0d9488' : '#d97706', fontSize: 10 }}>
          {statusLabel}
        </span>
      </span>
    </div>
  )
}
