import { createFileRoute } from '@tanstack/react-router'
import { nexoraStats } from '../../../server/nexora-brain'
export const Route = createFileRoute('/api/nexora/stats')({
  server: { handlers: { GET: async () => Response.json(await nexoraStats()) } },
})
