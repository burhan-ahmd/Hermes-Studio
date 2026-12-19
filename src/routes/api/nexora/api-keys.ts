import { createFileRoute } from '@tanstack/react-router'
import { listApiKeys, generateApiKey, revokeApiKey } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/api-keys')({
  server: { handlers: {
    GET: async () => Response.json({ ok:true, keys:listApiKeys() }),
    POST: async ({ request }) => {
      const b:any = await request.json().catch(()=>({}))
      if (b.action==='revoke') return Response.json({ ok:revokeApiKey(String(b.id||'')), keys:listApiKeys() })
      const k = generateApiKey(b.name || 'Client key')
      return Response.json({ ok:true, ...k, note:'Ye key sirf ek dafa dikh rahi hai — copy kar lein. Server par hashed store hai.' })
    },
  } },
})
