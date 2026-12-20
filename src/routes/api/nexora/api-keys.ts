import { createFileRoute } from '@tanstack/react-router'
import { isAuthenticated } from '../../../server/auth-middleware'
import { listApiKeys, generateApiKey, revokeApiKey } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/api-keys')({
  server: { handlers: {
    GET: async ({ request }) => isAuthenticated(request) ? Response.json({ ok:true, keys:listApiKeys() }) : Response.json({ ok:false, error:'Unauthorized' }, { status:401 }),
    POST: async ({ request }) => {
      if (!isAuthenticated(request)) return Response.json({ ok:false, error:'Unauthorized' }, { status:401 })
      const b:any = await request.json().catch(()=>({}))
      if (b.action==='revoke') return Response.json({ ok:revokeApiKey(String(b.id||'')), keys:listApiKeys() })
      const k = generateApiKey(b.name || 'Client key')
      return Response.json({ ok:true, ...k, note:'Ye key sirf ek dafa dikh rahi hai — copy kar lein. Server par hashed store hai.' })
    },
  } },
})
