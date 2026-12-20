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
import { nexoraStore, addScheduleConfirmed, ensureHydrated, parseSchedule } from '../../server/nexora-brain'
import { portableJobs as mapPortableJobs } from '../../server/portable-job'
const portableJobs=()=>mapPortableJobs(nexoraStore().schedules)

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
          await ensureHydrated()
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
          const prompt = String(b.prompt || b.name || 'Schedule')
          const display = String(b.schedule || '')
          // Preset/custom schedule parse na ho to fake job nahi, saaf error.
          if ((display && !parseSchedule(display).next_run) || (!display && !parseSchedule(prompt).next_run))
            return new Response(JSON.stringify({ ok: false, portable: true, detail: `Schedule samajh nahi aaya: "${display || prompt}". 'every 30m' ya '0 9 * * *' jaisa likhein.` }), { status: 400, headers: { 'Content-Type': 'application/json' } })
          const { schedule: sch, persisted, mode, error } = await addScheduleConfirmed(prompt, { name: String(b.name||''), schedule_display: display })
          return new Response(JSON.stringify({ ok: persisted, portable: true, persisted, mode, detail: persisted ? undefined : `Job bana lekin DB save confirm nahi hua (${error || mode}) — restart par ja sakta hai.`, job: portableJobs().find((j:any)=>j.id===sch.id) }), { status: persisted ? 200 : 503, headers: { 'Content-Type': 'application/json' } })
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
