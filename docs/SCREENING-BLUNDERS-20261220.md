# Nexora Screening — Blunders / Mistakes Points (2026-12-20)
5 agents screening: connectors, scheduler, sequence, supervisor, main/side+settings+memory. Live browser screening parent ke paas chal rahi hai; ye file code-evidence points save karti hai, har agent result par update hogi.

## 2/5 Job Scheduler — PARTIAL PASS
- DB save fire-and-forget: `nexora-brain.ts:57-59` remoteSet catch kha jata hai, DB fail par bhi model "asal save" bolta hai. Confirm awaited nahi.
- BUG high: client `use-chat-stream.ts:29` sirf source nexora-subagent accept karta hai; schedule + supervisor SSE events drop. Instant follow-up nahi, sirf 4s history poll bachata hai. Message sirf main chat mein hardcoded.
- Wake par immediate runDueSchedules nahi, pehla tick 20s baad. Daily job >1 din soya to har 20s burst spam catch-up.
- Hydrate race: wake ke foran baad job bane to purani DB schedules lost ho sakti hain.
- Are-u-sure verify: domain na mile to includes('') hamesha true, koi bhi same-interval job VERIFIED ban jata hai.
- No lock: overlapping ticks duplicate ping+message. Jobs UI cron preset kabhi nahi chalega, schedule edit be-asar. Scheduler tests nahi.
- PASS: chat se asal job, har 5 minute ping parse+HTTP GET, missed runs collapse.

## Baqi agents
- 1/5 Connectors: done
- 3/5 Sequence: done
- 4/5 Supervisor: done
- 5/5 Main/Side+Settings+Memory: done

## 3/5 Sequence + Duplicate — FAIL points
- BUG-1 sab se bara: SSE result client par drop (use-chat-stream.ts:29 sirf nexora-subagent, server supervisor/schedule bhejta hai, nexora-subagent kahin publish nahi). Result sirf 4s poll se.
- BUG-2 over-dedup: server same user text 15s block (asal repeat Acha gayab), display user 120s collapse, assistant same text hamesha collapse — dusri task ka same ack kabhi nazar nahi.
- BUG-3 bina-time message top par (utils.ts ts=0), streaming placeholder top phenk sakta hai, history API RangeError crash risk.
- Teen inconsistent timestamp sorts, seconds ts jump. Non-bg done bina id/timestamp.
- PASS: server ack pehle result baad gate, ID-dedup mazboot.

## 1/5 Connectors — P0 invent raaste
- Grounding check bilkul nahi: model username/number likhe code rokta nahi.
- Following list kabhi fetch nahi, guard username[:=] aate hi off, phrasing bypass.
- Sub-agent path par tools nahi chalte, sirf web — connector sawal = saf invent.
- Tool failure successful:false ko real data / WRITE EXECUTED label, fake success code sikhata hai.
- Prompt static jhoot 2585 connected kabhi inkaar nahi, confident exact dabao hallucination.
- Routing miss = bina data jawab, ek waqt ek platform doosra invent.
- P1: Gmail drafts raw JSON leak, secret filter kamzor, tool data system-role prompt injection, /v1 key = poora owner access, read permission enforce nahi, demo-client fallback.

## 5/5 Main/Side + Settings + Memory
- P1 Settings do systems: chat dialog purane providers, select revert brain asar zero.
- P1 Groq select asal model guarantee nahi, badge jhoot chal raha hai fallback par bhi.
- P1 Memory hydrate race delete resurrect/add gum.
- P2 Side Clear doosri chats pending delete, Redis messages wapas aa sakte, rename mita deta.
- P2 header title manual rename ignore, Main rename flicker, naam case inconsistent.
- P2 header popover mein Main bhi, search New Chat side nahi banata.
- P2 manual provider select be-asar, model dropdown duplicate, error ghalat jagah.
- P2 Memory MD roundtrip bogus fact, khaali forget saari memory delete footgun.
- PASS Main permanent, side auto-rename, New asal side, Clear scoped, Memory cards asal.

## 4/5 Supervisor Orchestration
- P0 result SSE drop source mismatch, side chat result 30s tak late.
- Short task draft banao/story lagao direct bg agent nahi. Greeting Assalamualaikum Ustad Ji par bg agent.
- Attachment ack se pehle 60s thinking.
- Worker supervisor prompt, ack/promise result ban sakta, validation nahi.
- wantsSubAgents par Composio tools nahi, sirf web.
- Fallback ack hardcoded, timeout abort nahi quota kharch, write timeout baad bhi execute.
- Agent naam leak space wala/sub-agent/direct path/status API.
- Parallel waiting ek boolean, dusra send pehla abort race, results out-of-order topic reference nahi.

## Round 2 (13:38 PKT, 5 agents + supervisor queries) — Agent 3 Scheduler DONE
- Tests 18/18 pass. Local tree mein kuch fixes pehle se (preset parse, SSE accept, wake tick, lock, burst collapse); live lag sakta hai.
- P1 history crash reproduced: hermes-jobs.$jobId.ts:28 outputs shape UI type se mismatch, jobs-screen.tsx:68 content.replace undefined.
- P1 "U sure you setup a job properly?" verify regex miss (nexora-brain.ts:725, "are u sure" chahiye) — DB check nahi, fake-confirm raasta khula.
- P1 "5 minute baad yaad dilao" intent gate miss (:755) — job banta hi nahi, model claim kar sakta hai. every 5m/har minute/90 seconds bhi miss.
- P1 Last run unknown hamesha: mappers last_run_success emit nahi karte.
- P1 legacy pause nahi tikta: repair done+recurring ko dobara active kar deta hai.
- P2 Run-now pehle ad-hoc run try, run API hamesha ok:true; scheduled post/report sirf LLM text "done" label; claim persist execute se pehle nahi duplicate risk; API dedup nahi chat dedup over-broad; every 0m, huge interval RangeError, 25 baje/9:99 validation nahi.
- Query results: 5-min ping job ✅ bana+run HTTP200; U-sure ❌; har 2m PING-OK ⚠️ har 2m model call quota; roz 9 report ✅ time, external bhejna nahi; yaad dilao ❌ job nahi bana.

## Round 2 — Agent 2 Connectors DONE
- Local fixes mojood (grounding, successful:false throw, listed count, sub-agent tools) lekin live verify nahi.
- P0 double write retry par; grounding bypass plain names/spelled numbers/<=10/sum-whitelist/substring handle; partial-failure fake success; purani "haan" purana write execute kar sakti hai; read path write tool bina gate chala sakta hai.
- P1 sequence completeness code-enforced nahi (4 platform gayab pass), 6th platform drop, evidence 6000 truncate; GitHub tools 500 cap; UI connected count sirf page; permissions sirf Write, Disconnect nahi, save confirm nahi; secret sanitize depth5 ke baad raw, tool data system-role injection, /v1 key full owner; demo-client fallback wrong account.
- Queries: following list invent risk baqi; 4-platform omission pass; connected count duplicate inflate; Gmail latest par web search bhi; TikTok summary truncate; disconnected known-5 clean limit nahi raw error.

## Round 2 — Agent 1 Supervisor/Sequence DONE
- Fixed verified: SSE sources, ack-gate result baad, id-dedup (Acha do dafa dono), sort naya end par, thinking clear, tests 35/35.
- P1 parallel ek hi streaming slot: pehla done doosre ka ack/thinking mita deta hai (harness proof).
- P1 fake follow-up promise validation bypass: lamba/English "I will check and let you know shortly" pass.
- P1 agent naam leak variants: Agent One/pehla agent/Worker agent; strip adhoora jumla torta hai.
- P1 hardcoded ack attachment+timeout fallback; ack 2.5s tak supervisor free nahi.
- P1 parallel results topic reference nahi, ulta order confusion.
- P2 schedule result hamesha Main; side realtime buffer ignore; Are-u-sure bg ack wada impression.

## Round 2 — Agent 5 UI/Main-Side DONE
- Main naam PASS permanent; side auto-rename PASS; Clear scoped mostly PASS.
- P0 desktop ChatPanel New chat message seedha Main mein (threadId main).
- P1 New Chat entry points: search modal + command palette last session, context-alert /new 404; refresh Main nahi last session; Clear confirm nahi, DELETE fire-forget, API default main wipe footgun.
- P1 Dashboard hero Online hardcoded, tokens hamesha 0 cost fabricated $0 inconsistent, offline par 0 sessions jhoot.
- P2 empty chat scroll, mobile header safe-area nahi, collapsed sidebar Main gayab, session timestamp ID dikhta hai, themes stale text.

## Round 2 — Agent 4 Settings/Memory/Profiles/Auth DONE
- P0 open signup full owner access (role check kahin nahi); hydrate race owner wipe/takeover; sessions restart par khatam.
- P1 legacy Providers screen 127.0.0.1 browser se, API Keys ghalat universe .env fake save, connected models hardcoded 1 each, manual mismatch/empty key/plaintext key/SSRF, select persist swallow, alibaba-test endpoint ab bhi asal call kar sakta hai guard nahi.
- P1 memory persist confirm nahi, learn cap 200 import 500 kaat deta hai, sirf top-20 prompt, toggles decorative.
- P1 profiles ephemeral restart gayab, default trap/rename error, sidebar User hardcoded baqi, profile model fake.
- Queries: model konsa chal raha invent risk; Alibaba select fake claim risk; memory sawal khud memory ban jata hai; bhool jao safe lekin content forget nahi; profile naam invent/mismatch.

## Round 2 Overall Priority
P0: open signup owner access; ChatPanel new-chat Main pollute; connectors double-write + stale-haan write + read-path write gate.
P1: scheduler history crash/verify-intent gate; supervisor parallel slot + promise bypass + agent leak; sequence completeness; dashboard fake online/tokens; settings legacy/API keys; memory persist/cap; profiles ephemeral/User.
Note: local tree mein kai fixes pehle se hain, live deploy/phone verify baqi — local PASS ko live done na samjha jaye.
