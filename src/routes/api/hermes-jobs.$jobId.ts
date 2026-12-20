/**
 * Jobs API proxy — forwards individual job operations to Hermes FastAPI
 */
import { createFileRoute } from '@tanstack/react-router'
import { nexoraStore, deleteSchedule, updateSchedule, runScheduleNow } from '../../server/nexora-brain'
const pJob=(x:any)=>x?{id:x.id,name:x.name||x.text.slice(0,60),prompt:x.text,schedule:x.schedule_display?{display:x.schedule_display}:{},schedule_display:x.schedule_display||x.text,enabled:x.active!==false,state:x.active===false?'paused':'scheduled',created_at:x.created,run_count:x.runs||0,next_run_at:x.next_run||null,last_run_at:x.last_run||null}:null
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
          const job=pJob(pFind(params.jobId))
          if(new URL(request.url).searchParams.get('action')==='output'){ const x=pFind(params.jobId); return pJson({ok:true,portable:true,outputs:x?.last_run?[{ran_at:x.last_run,runs:x.runs||0}]:[]}) }
          return job?pJson({ok:true,portable:true,job}):pJson({error:'job not found'},404)
        }
        const url = new URL(request.url)
        // Support sub-actions: /api/hermes-jobs/:id/output, /pause, /resume, /run
        const subPath = url.searchParams.get('action') || ''
        const target = subPath
          ? `${HERMES_API}/api/jobs/${params.jobId}/${subPath}${url.search}`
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
          if(action==='pause'||action==='resume'){ const job=pJob(updateSchedule(params.jobId,{action})); return job?pJson({ok:true,portable:true,job}):pJson({error:'job not found'},404) }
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
          const job=pJob(updateSchedule(params.jobId,b))
          return job?pJson({ok:true,portable:true,job}):pJson({error:'job not found'},404)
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
          const gone=deleteSchedule(params.jobId)
          return gone?pJson({ok:true,portable:true,deleted:pJob(gone)}):pJson({error:'job not found'},404)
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
