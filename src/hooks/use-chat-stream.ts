import { useEffect, useRef, useState } from 'react'
import { useChatStore } from '../stores/chat-store'

// Nexora background sub-agent follow-up: server /api/chat-events par result
// khud bhejta hai, ye hook usay chat mein foran dikhata hai (supervisor free).
export function useChatStream(opts: {
  sessionKey?: string
  enabled?: boolean
  onReconnect?: () => void
  onSilentTimeout?: (ms: number) => void
  onUserMessage?: (message: any, source?: string, sessionKey?: string) => void
  onApprovalRequest?: (approval: Record<string, unknown>) => void
  onCompactionStart?: () => void
  onCompactionEnd?: () => void
  onCompaction?: (...args: Array<any>) => void
  onDone?: (...args: Array<any>) => void
}) {
  const [connectionState, setConnectionState] = useState<'connected'|'connecting'|'disconnected'|'error'>('connecting')
  const processEvent = useChatStore((s) => s.processEvent)
  const cbRef = useRef(opts); cbRef.current = opts
  useEffect(() => {
    if (opts.enabled === false || !opts.sessionKey) return
    const es = new EventSource(`/api/chat-events?sessionKey=${encodeURIComponent(opts.sessionKey)}`)
    es.onopen = () => setConnectionState('connected')
    es.onerror = () => setConnectionState('error')
    es.addEventListener('message', (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data)
        // Server asal mein ye teen sources bhejta hai: supervisor result,
        // schedule job complete, sub-agent. Sirf subagent accept karne se
        // baqi do drop ho jate thay, sirf history poll bachata tha.
        if (!['nexora-subagent', 'nexora-supervisor', 'nexora-schedule'].includes(data?.source)) return
        if (!data.message || typeof data.message !== 'object') return
        // Dusri chat ka result is chat mein nahi: session match lazmi
        // (bus filter ke ilawa replay/race par bhi guard).
        const eventSessionKey =
          typeof data.sessionKey === 'string' && data.sessionKey
            ? data.sessionKey
            : 'main'
        if (eventSessionKey !== opts.sessionKey) return
        processEvent({ type: 'message', message: data.message, sessionKey: eventSessionKey, transport: 'chat-events' } as any)
        cbRef.current.onUserMessage?.(data.message, data.source, eventSessionKey)
      } catch {}
    })
    return () => es.close()
  }, [opts.enabled, opts.sessionKey, processEvent])
  return { connectionState, lastError: null as string | null, reconnect: () => {} }
}
