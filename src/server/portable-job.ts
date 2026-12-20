/**
 * Portable (Nexora scheduler) record → Jobs UI/API shape.
 *
 * Ek hi mapper dono route files ke liye (pehle do alag one-liner copies
 * theen jo drift ho sakti theen). State hamesha consistent:
 *  - done one-shot  → state 'completed', enabled false, next_run_at null
 *    (pehle 'paused' + purani date = "Next: overdue" contradiction)
 *  - user-paused    → state 'paused', enabled false
 *  - active         → state 'scheduled', enabled true
 * last_run_success hamesha emit hota hai, evidence se derive karke
 * (pehle field hi nahi aata tha → UI par hamesha "Last run unknown").
 */
import { repairScheduleTiming } from './nexora-brain'

const FAIL_TEXT = /\(fail|run fail|task run fail|job complete \(fail/i

export function portableLastRunSuccess(x: any): boolean | null {
  const status = x?.last_status
  if (typeof status === 'number' && Number.isFinite(status))
    return status < 400
  if (typeof status === 'string' && status.trim()) {
    const s = status.trim().toLowerCase()
    if (['ok', 'success', 'succeeded', 'completed', 'done'].includes(s))
      return true
    if (['error', 'failed', 'fail', 'failure'].includes(s)) return false
    if (s === 'running' || s === 'pending') return null
  }
  const result = String(x?.last_result ?? '')
  if (result.trim()) return !FAIL_TEXT.test(result)
  // Run record hai lekin result/status nahi (legacy ya crash mid-run):
  // success invent nahi karte, honest null.
  return null
}

export function portableJob(x: any, now = Date.now()) {
  if (!x || typeof x !== 'object') return null
  // Legacy timing repair pehle: recurring done job dobara active +
  // future next; user ka pause kiya job paused hi rehta hai.
  repairScheduleTiming(x, now)
  const completed = x.done === true && x.active === false
  const paused = !completed && x.active === false
  const state = completed ? 'completed' : paused ? 'paused' : 'scheduled'
  const prompt = String(x.text ?? '')
  const scheduleDisplay =
    String(x.schedule_display ?? '').trim() ||
    (typeof x.interval_min === 'number' && x.interval_min > 0
      ? `every ${x.interval_min}m`
      : '')
  return {
    id: String(x.id ?? ''),
    name: String(x.name ?? '') || prompt.slice(0, 60),
    prompt,
    schedule: scheduleDisplay ? { display: scheduleDisplay } : {},
    // Prompt ko schedule_display bana kar bhejna edit dialog ko kharab
    // karta tha; display na ho to khaali, UI 'custom' dikhata hai.
    schedule_display: scheduleDisplay,
    enabled: state === 'scheduled',
    state,
    created_at: x.created ?? null,
    run_count: typeof x.runs === 'number' ? x.runs : 0,
    next_run_at: completed ? null : (x.next_run ?? null),
    last_run_at: x.last_run ?? null,
    last_run_success: portableLastRunSuccess(x),
  }
}

export function portableJobs(schedules: Array<any>, now = Date.now()) {
  return (Array.isArray(schedules) ? schedules : [])
    .map((x) => portableJob(x, now))
    .filter(Boolean)
}

/**
 * Run history entries — content hamesha string (UI ka
 * `content.replace(...)` undefined par crash hota tha jab entry mein
 * sirf timestamp/filename aata tha). Result record ho to entry banti
 * hai, chahe legacy record mein last_run timestamp missing ho.
 */
export function portableJobOutputs(x: any) {
  if (!x || typeof x !== 'object') return []
  const content = String(x.last_result ?? '')
  if (!x.last_run && !content.trim()) return []
  return [
    {
      filename: `run-${typeof x.runs === 'number' && x.runs > 0 ? x.runs : 1}.txt`,
      timestamp: x.last_run ?? '',
      content,
      size: content.length,
      success: portableLastRunSuccess(x),
    },
  ]
}
