# Nexora persistence (free, round4)
Memory/stats/API keys/permissions/schedules/errors ek store mein hain.
Render free filesystem redeploy par reset hota hai. Permanent ke liye ek free env set karo (Render > Environment), code ready hai:
1. **Upstash Redis free** (recommended): upstash.com free DB banao, `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` paste karo.
2. **REDIS_URL**: koi bhi Redis (Upstash/Redis Cloud free) ka URL.
3. **NEXORA_DATA_DIR**: Render persistent disk path (paid disk, sirf agar ho).
Verify: `/api/nexora/stats` mein `persistence` field — `upstash-kv-rest`/`redis-url` aaye to permanent hai, `local-file-ephemeral` aaye to env abhi nahi laga.
