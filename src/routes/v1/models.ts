import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/v1/models')({
  server: { handlers: {
    GET: async ({ request }) => {
      const key = process.env.NEXORA_API_KEY
      if (!key) return Response.json({ error: { message: 'NEXORA_API_KEY env not set' } }, { status: 503 })
      if ((request.headers.get('authorization') || '') !== `Bearer ${key}`)
        return Response.json({ error: { message: 'Invalid API key' } }, { status: 401 })
      return Response.json({ object: 'list', data: [{ id: 'nexora', object: 'model', owned_by: 'nexora-hermes-studio' }] })
    },
  } },
})
