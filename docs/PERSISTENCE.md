# Nexora persistence — sirf Render (Ustad Ji order, Upstash nahi)

- **Render free Postgres** (`nexora-db`, render.yaml blueprint): memory, stats,
  API keys, permissions, schedules, sessions — `nexora_kv` table, DATABASE_URL auto.
- **Expiry honest:** free Postgres **30 din** baad expire hota hai, 14 din grace,
  phir Render delete kar deta hai. 1GB cap, backups nahi. Expiry se pehle naya
  free DB bana kar data migrate karna hoga, ya paid ($6/mo) — paid faisla Ustad Ji ka.
- **Render disk:** sirf paid service par ($0.25/GB-mo) — nahi lagaya.
- **Render Key Value free:** 25MB in-memory, restart par data gaya — persistence nahi.
- Blueprint sync: Render dashboard > Blueprint > Sync par database banta hai.
  Verify: `/api/nexora/stats` persistence=`render-postgres`.
