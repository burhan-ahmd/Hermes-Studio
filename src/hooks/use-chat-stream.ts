import { useEffect, useRef, useState } from 'react'
import { useChatStore } from '../stores/chat-store'

// Nexora background sub-agent follow-up: server /api/chat-events par result
// khud bhejta hai, ye hook usay chat mein foran dikhata hai (supervisor free).
export function useChatStream(opts: {
  sessionKey?: string
  enabled?: boolean
  onReconnect?: () => void
  onSilentTimeout?: (ms: number) => void
  onUserMessage?: (message: any, source?: string) => void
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
        if (data?.source !== 'nexora-subagent') return
        processEvent({ type: 'message', message: data.message, sessionKey: data.sessionKey || 'main', transport: 'chat-events' } as any)
        cbRef.current.onUserMessage?.(data.message, data.source)
      } catch {}
    })
    return () => es.close()
  }, [opts.enabled, opts.sessionKey, processEvent])
  return { connectionState, lastError: null as string | null, reconnect: () => {} }
}
