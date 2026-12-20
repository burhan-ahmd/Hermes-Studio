/**
 * Jobs API proxy — forwards individual job operations to Hermes FastAPI
 */
import { createFileRoute } from '@tanstack/react-router'
import { nexoraStore, deleteScheduleConfirmed, updateScheduleConfirmed, runScheduleNow, ensureHydrated, parseSchedule } from '../../server/nexora-brain'
import { portableJob as pJob, portableJobOutputs } from '../../server/portable-job'
const pFind=(id:string)=>nexoraStore().schedules.find((x:any)=>x.id===id)
const pJson=(o:any,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{'Content-Type':'application/json'}})
import { isAuthenticated } from '../../server/auth-middleware'
import {
  HERMES_API,
  HERMES_UPGRADE_INSTRUCTIONS,
  ensureGatewayProbed,
  getCapabilities,
} from '../../server/gateway-capabilities'

export const Route = createFileRoute('/api/hermes-jobs/$jobId')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        if (!isAuthenticated(request)) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
          })
        }
        await ensureGatewayProbed()
        if (!getCapabilities().jobs) {
          await ensureHydrated()
          const job=pJob(pFind(params.jobId))
          if(new URL(request.url).searchParams.get('action')==='output'){ return pJson({ok:true,portable:true,outputs:portableJobOutputs(pFind(params.jobId))}) }
          return job?pJson({ok:true,portable:true,job}):pJson({error:'job not found'},404)
        }
        const url = new URL(request.url)
        // Support sub-actions: /api/hermes-jobs/:id/output, /pause, /resume, /run
        const subPath = url.searchParams.get('action') || ''
        const limit = url.searchParams.get('limit')
        const target = subPath
          ? `${HERMES_API}/api/jobs/${params.jobId}/${subPath}${limit ? `?limit=${encodeURIComponent(limit)}` : ''}`
          : `${HERMES_API}/api/jobs/${params.jobId}`
        const res = await fetch(target)
        return new Response(await res.text(), {
          status: res.status,
          headers: { 'Content-Type': 'application/json' },
        })
      },
      POST: async ({ request, params }) => {
        if (!isAuthenticated(request)) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
          })
        }
        await ensureGatewayProbed()
        if (!getCapabilities().jobs) {
          const action=new URL(request.url).searchParams.get('action')||''
          if(action==='pause'||action==='resume'){ const r=await updateScheduleConfirmed(params.jobId,{action}); const job=pJob(r.schedule); return !job?pJson({error:'job not found'},404):pJson({ok:r.persisted,portable:true,persisted:r.persisted,mode:r.mode,detail:r.persisted?undefined:`DB save confirm nahi hua (${r.error||r.mode})`,job},r.persisted?200:503) }
          if(action==='run'){ const ran=await runScheduleNow(params.jobId); return ran?pJson({ok:true,portable:true,ran,job:pJob(pFind(params.jobId))}):pJson({error:'job not found'},404) }
          return pJson({error:'unknown action'},400)
        }
        const url = new URL(request.url)
        const action = url.searchParams.get('action') || ''
        const body = await request.text()
        const target = action
          ? `${HERMES_API}/api/jobs/${params.jobId}/${action}`
          : `${HERMES_API}/api/jobs/${params.jobId}`
        const res = await fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body || undefined,
        })
        return new Response(await res.text(), {
          status: res.status,
          headers: { 'Content-Type': 'application/json' },
        })
      },
      PATCH: async ({ request, params }) => {
        if (!isAuthenticated(request)) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
          })
        }
        await ensureGatewayProbed()
        if (!getCapabilities().jobs) {
          const b:any=await request.json().catch(()=>({}))
          if(typeof b.schedule==='string'&&b.schedule.trim()&&!parseSchedule(b.schedule).next_run)
            return pJson({ok:false,portable:true,detail:`Schedule samajh nahi aaya: "${b.schedule}". 'every 30m' ya '0 9 * * *' jaisa likhein.`},400)
          const r=await updateScheduleConfirmed(params.jobId,b)
          const job=pJob(r.schedule)
          return !job?pJson({error:'job not found'},404):pJson({ok:r.persisted,portable:true,persisted:r.persisted,mode:r.mode,detail:r.persisted?undefined:`DB save confirm nahi hua (${r.error||r.mode})`,job},r.persisted?200:503)
        }
        const body = await request.text()
        const res = await fetch(`${HERMES_API}/api/jobs/${params.jobId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body,
        })
        return new Response(await res.text(), {
          status: res.status,
          headers: { 'Content-Type': 'application/json' },
        })
      },
      DELETE: async ({ request, params }) => {
        if (!isAuthenticated(request)) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
          })
        }
        await ensureGatewayProbed()
        if (!getCapabilities().jobs) {
          const r=await deleteScheduleConfirmed(params.jobId)
          return !r.deleted?pJson({error:'job not found'},404):pJson({ok:r.persisted,portable:true,persisted:r.persisted,mode:r.mode,detail:r.persisted?undefined:`DB save confirm nahi hua (${r.error||r.mode}) — restart par job wapas aa sakta hai.`,deleted:pJob(r.deleted)},r.persisted?200:503)
        }
        const res = await fetch(`${HERMES_API}/api/jobs/${params.jobId}`, {
          method: 'DELETE',
        })
        return new Response(await res.text(), {
          status: res.status,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    },
  },
})
