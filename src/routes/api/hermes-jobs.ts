/**
 * Jobs API proxy — forwards to Hermes FastAPI /api/jobs
 */
import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '../../server/auth-middleware'
import {
  HERMES_API,
  HERMES_UPGRADE_INSTRUCTIONS,
  ensureGatewayProbed,
  getCapabilities,
} from '../../server/gateway-capabilities'
import { createCapabilityUnavailablePayload } from '@/lib/feature-gates'
import { nexoraStore, addSchedule } from '../../server/nexora-brain'
const portableJobs=()=>nexoraStore().schedules.map((x:any)=>({id:x.id,name:x.name||x.text.slice(0,60),prompt:x.text,schedule:x.schedule_display?{display:x.schedule_display}:{},schedule_display:x.schedule_display||x.text,enabled:x.active!==false,state:x.active===false?'paused':'scheduled',created_at:x.created,run_count:x.runs||0,next_run_at:x.next_run||null,last_run_at:x.last_run||null}))

export const Route = createFileRoute('/api/hermes-jobs')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAuthenticated(request)) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
          })
        }
        await ensureGatewayProbed()
        if (!getCapabilities().jobs) {
          return new Response(
            JSON.stringify({ ok: true, portable: true, items: portableJobs(), jobs: portableJobs() }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        const url = new URL(request.url)
        const params = url.searchParams.toString()
        const target = `${HERMES_API}/api/jobs${params ? `?${params}` : ''}`
        const res = await fetch(target)
        return new Response(res.body, {
          status: res.status,
          headers: { 'Content-Type': 'application/json' },
        })
      },
      POST: async ({ request }) => {
        if (!isAuthenticated(request)) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
          })
        }
        await ensureGatewayProbed()
        if (!getCapabilities().jobs) {
          const b:any = await request.json().catch(() => ({}))
          const sch = addSchedule(String(b.prompt || b.name || 'Schedule'), { name: String(b.name||''), schedule_display: String(b.schedule||'') })
          return new Response(JSON.stringify({ ok: true, portable: true, job: portableJobs().find((j:any)=>j.id===sch.id) }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        const body = await request.text()
        const res = await fetch(`${HERMES_API}/api/jobs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        })
        return new Response(await res.text(), {
          status: res.status,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    },
  },
})
