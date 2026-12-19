import { createFileRoute } from '@tanstack/react-router'
import { verifyApiKey, apiKeyConfigured } from '../../server/nexora-brain'
export const Route = createFileRoute('/v1/models')({
  server: { handlers: {
    GET: async ({ request }) => {
      if (!apiKeyConfigured()) return Response.json({ error: { message: 'No API key yet — Settings > API Keys se generate karein' } }, { status: 503 })
      if (!verifyApiKey(request.headers.get('authorization')))
        return Response.json({ error: { message: 'Invalid API key' } }, { status: 401 })
      return Response.json({ object: 'list', data: [{ id: 'nexora', object: 'model', owned_by: 'nexora-hermes-studio' }] })
    },
  } },
})
