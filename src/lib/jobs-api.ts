/**
 * Jobs API client — talks to Hermes FastAPI /api/jobs endpoints.
 *
 * Shape contract (2026-12-20 fix): do sources hain — portable Nexora
 * scheduler (`next_run`/`last_run`/`active`/`done`) aur Hermes gateway
 * (`next_run_at`/`last_run_at`/`enabled`/`state`) — aur purane/legacy
 * records mein fields missing bhi ho sakte hain. UI kabhi raw shape par
 * bharosa nahi karti: har job/output yahin normalize hota hai taake
 *  - run history `content.replace` undefined par crash na ho,
 *  - `enabled` undefined hone se active job "paused" na dikhe,
 *  - completed one-shot "paused + Next overdue" contradiction na bane,
 *  - last_run_success evidence (status/result) se derive ho, hamesha
 *    "Last run unknown" na rahe.
 */

const HERMES_API = '/api/hermes-jobs'

export type JobState = 'scheduled' | 'paused' | 'completed'

export type HermesJob = {
  id: string
  name: string
  prompt: string
  schedule: Record<string, unknown>
  schedule_display?: string
  enabled: boolean
  state: JobState
  next_run_at?: string | null
  last_run_at?: string | null
  last_run_success?: boolean | null
  created_at?: string
  updated_at?: string
  deliver?: Array<string>
  skills?: Array<string>
  repeat?: { times?: number; completed?: number }
  run_count?: number
  /** Failed delivery attempts tracked since v0.8.0 */
  delivery_failures?: number
  /** Shell script run before the main prompt (v0.8.0) */
  pre_run_script?: string
}

export type JobOutput = {
  filename: string
  timestamp: string
  content: string
  size: number
}

// ---- coercion helpers (raw API data kabhi trust nahi) ----

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {}
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  if (value && typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }
  return ''
}

function asStringArray(value: unknown): Array<string> | undefined {
  if (Array.isArray(value)) {
    const items = value.map(asText).filter(Boolean)
    return items.length ? items : undefined
  }
  if (typeof value === 'string' && value.trim())
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  return undefined
}

/** ISO string, epoch seconds/ms, ya garbage — hamesha ISO ya null. */
export function normalizeTimestamp(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  const ms =
    typeof value === 'number'
      ? value < 1e12
        ? value * 1000
        : value
      : Date.parse(asText(value))
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString()
}

const FAIL_TEXT =
  /\(fail|run fail|task run fail|job complete \(fail|⚠️.*fail/i

/**
 * Last run ka result evidence se: explicit boolean > status
 * ('ok'/'error'/HTTP code) > result text ke fail markers > result
 * maujood hai to success. Koi evidence na ho to null (honest unknown) —
 * lekin sirf tab, jab waqai kuch record hi nahi.
 */
export function deriveLastRunSuccess(raw: Record<string, any>): boolean | null {
  const explicit =
    raw.last_run_success ?? raw.lastRunSuccess ?? raw.last_success
  if (typeof explicit === 'boolean') return explicit
  const status = raw.last_status ?? raw.lastStatus ?? raw.last_run_status
  if (typeof status === 'number' && Number.isFinite(status))
    return status < 400
  if (typeof status === 'string' && status.trim()) {
    const s = status.trim().toLowerCase()
    if (['ok', 'success', 'succeeded', 'completed', 'done'].includes(s))
      return true
    if (['error', 'failed', 'fail', 'failure'].includes(s)) return false
    if (s === 'running' || s === 'pending') return null
    const code = Number(s)
    if (Number.isFinite(code) && code > 0) return code < 400
  }
  const result = asText(
    raw.last_result ?? raw.lastResult ?? raw.last_output ?? raw.result,
  )
  if (result.trim()) return !FAIL_TEXT.test(result)
  return null
}

/** Raw job (portable ya gateway shape) → ek hi consistent HermesJob. */
export function normalizeJob(rawInput: unknown): HermesJob {
  const raw = asRecord(rawInput)
  const prompt = asText(raw.prompt ?? raw.text ?? raw.task)
  const scheduleRecord = asRecord(raw.schedule)
  const scheduleDisplay =
    asText(
      raw.schedule_display ??
        raw.scheduleDisplay ??
        scheduleRecord.display ??
        (typeof raw.schedule === 'string' ? raw.schedule : ''),
    ).trim() ||
    (typeof raw.interval_min === 'number' && raw.interval_min > 0
      ? `every ${raw.interval_min}m`
      : undefined)

  // State ek hi jagah decide hota hai: done/completed > paused > scheduled.
  // `enabled`/`active` missing ho to paused NAHI maano (purana bug:
  // `!job.enabled` se har gateway job paused dikhta tha).
  const rawState = asText(raw.state ?? raw.status).trim().toLowerCase()
  const isCompleted =
    raw.done === true ||
    rawState === 'completed' ||
    rawState === 'done' ||
    rawState === 'finished'
  const isPaused =
    !isCompleted &&
    (rawState === 'paused' ||
      rawState === 'disabled' ||
      raw.enabled === false ||
      raw.active === false)
  const state: JobState = isCompleted
    ? 'completed'
    : isPaused
      ? 'paused'
      : 'scheduled'

  const runCountRaw = raw.run_count ?? raw.runs ?? raw.runCount
  const runCount =
    typeof runCountRaw === 'number' && Number.isFinite(runCountRaw)
      ? runCountRaw
      : undefined

  return {
    id: asText(raw.id),
    name: asText(raw.name) || prompt.slice(0, 60),
    prompt,
    schedule: scheduleDisplay
      ? { ...scheduleRecord, display: scheduleDisplay }
      : scheduleRecord,
    schedule_display: scheduleDisplay,
    enabled: state === 'scheduled',
    state,
    // Completed job ka koi next run nahi — purani overdue date UI tak
    // jaayegi to "Next: overdue" contradiction banta hai.
    next_run_at: isCompleted
      ? null
      : normalizeTimestamp(raw.next_run_at ?? raw.next_run ?? raw.nextRunAt),
    last_run_at: normalizeTimestamp(
      raw.last_run_at ?? raw.last_run ?? raw.lastRunAt,
    ),
    last_run_success: deriveLastRunSuccess(raw),
    created_at: normalizeTimestamp(raw.created_at ?? raw.created) ?? undefined,
    updated_at: normalizeTimestamp(raw.updated_at ?? raw.updated) ?? undefined,
    deliver: asStringArray(raw.deliver ?? raw.delivery),
    skills: asStringArray(raw.skills),
    repeat:
      raw.repeat && typeof raw.repeat === 'object'
        ? (raw.repeat as HermesJob['repeat'])
        : undefined,
    run_count: runCount,
    delivery_failures:
      typeof raw.delivery_failures === 'number'
        ? raw.delivery_failures
        : undefined,
    pre_run_script: asText(raw.pre_run_script) || undefined,
  }
}

export function normalizeJobs(payload: unknown): Array<HermesJob> {
  const record = asRecord(payload)
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record.jobs)
      ? record.jobs
      : Array.isArray(record.items)
        ? record.items
        : []
  return list.map(normalizeJob).filter((job) => job.id)
}

/** Ek run-history entry — content hamesha string, crash impossible. */
export function normalizeJobOutput(rawInput: unknown, index = 0): JobOutput {
  if (typeof rawInput === 'string') {
    return {
      filename: `run-${index + 1}.txt`,
      timestamp: '',
      content: rawInput,
      size: rawInput.length,
    }
  }
  const raw = asRecord(rawInput)
  const content = asText(
    raw.content ?? raw.result ?? raw.output ?? raw.text ?? raw.message,
  )
  const sizeRaw = raw.size
  return {
    filename: asText(raw.filename ?? raw.name) || `run-${index + 1}.txt`,
    timestamp:
      normalizeTimestamp(
        raw.timestamp ?? raw.ran_at ?? raw.last_run ?? raw.created_at ?? raw.at,
      ) ?? '',
    content,
    size:
      typeof sizeRaw === 'number' && Number.isFinite(sizeRaw)
        ? sizeRaw
        : content.length,
  }
}

export function normalizeJobOutputs(payload: unknown): Array<JobOutput> {
  const record = asRecord(payload)
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record.outputs)
      ? record.outputs
      : Array.isArray(record.items)
        ? record.items
        : Array.isArray(record.history)
          ? record.history
          : Array.isArray(record.runs)
            ? record.runs
            : []
  return list.map((entry, index) => normalizeJobOutput(entry, index))
}

// ---- display state (UI + tests ek hi sach bolte hain) ----

export function isJobPaused(job: HermesJob): boolean {
  return job.state === 'paused'
}

export function isJobCompleted(job: HermesJob): boolean {
  return job.state === 'completed'
}

/**
 * Next label kabhi state se takraata nahi: completed/paused pehle,
 * active + past next_run = "due now" (server wake par chalega),
 * "overdue" shabd active job ke saath contradiction lagta tha.
 */
export function formatNextRun(job: HermesJob, nowMs = Date.now()): string {
  if (job.state === 'completed') return 'completed'
  if (job.state === 'paused') return 'paused'
  if (!job.next_run_at) return 'not set'
  const dueMs = Date.parse(job.next_run_at)
  if (!Number.isFinite(dueMs)) return 'not set'
  const diffMs = dueMs - nowMs
  if (diffMs <= 0) return 'due now'
  if (diffMs < 60_000) return 'in < 1m'
  if (diffMs < 3_600_000) return `in ${Math.round(diffMs / 60_000)}m`
  if (diffMs < 86_400_000) return `in ${Math.round(diffMs / 3_600_000)}h`
  return new Date(dueMs).toLocaleDateString()
}

export function formatRunTimestamp(value?: string | null): string {
  if (!value) return 'Never run'
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return 'Unknown time'
  return new Date(ms).toLocaleString()
}

export function getLastRunStatus(job: HermesJob): {
  label: string
  color: string
} {
  if (job.last_run_success === true)
    return { label: 'Last run succeeded', color: 'var(--theme-success)' }
  if (job.last_run_success === false)
    return { label: 'Last run failed', color: 'var(--theme-danger)' }
  // Timestamp na ho lekin runs record hon to "Never run" jhoot hai.
  if (job.last_run_at || (job.run_count ?? 0) > 0)
    return { label: 'Last run unknown', color: 'var(--theme-muted)' }
  return { label: 'Never run', color: 'var(--theme-muted)' }
}

export function getOutputPreview(content: unknown): string {
  const normalized = asText(content).replace(/\s+/g, ' ').trim()
  if (normalized.length <= 200) return normalized
  return `${normalized.slice(0, 200).trimEnd()}…`
}

// ---- API calls ----

async function jobFromResponse(res: Response, action: string): Promise<HermesJob> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(
      asText(asRecord(body).detail) || `Failed to ${action} job: ${res.status}`,
    )
  }
  const data = await res.json().catch(() => ({}))
  return normalizeJob(asRecord(data).job ?? data)
}

export async function fetchJobs(): Promise<Array<HermesJob>> {
  const res = await fetch(`${HERMES_API}?include_disabled=true`)
  if (!res.ok) throw new Error(`Failed to fetch jobs: ${res.status}`)
  return normalizeJobs(await res.json().catch(() => ({})))
}

export async function createJob(input: {
  schedule: string
  prompt: string
  name?: string
  deliver?: Array<string>
  skills?: Array<string>
  repeat?: number
  pre_run_script?: string
}): Promise<HermesJob> {
  const res = await fetch(HERMES_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return jobFromResponse(res, 'create')
}

export async function updateJob(
  jobId: string,
  updates: Record<string, unknown>,
): Promise<HermesJob> {
  const res = await fetch(`${HERMES_API}/${jobId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  })
  return jobFromResponse(res, 'update')
}

export async function deleteJob(jobId: string): Promise<void> {
  const res = await fetch(`${HERMES_API}/${jobId}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Failed to delete job: ${res.status}`)
}

export async function pauseJob(jobId: string): Promise<HermesJob> {
  const res = await fetch(`${HERMES_API}/${jobId}?action=pause`, {
    method: 'POST',
  })
  return jobFromResponse(res, 'pause')
}

export async function resumeJob(jobId: string): Promise<HermesJob> {
  const res = await fetch(`${HERMES_API}/${jobId}?action=resume`, {
    method: 'POST',
  })
  return jobFromResponse(res, 'resume')
}

export async function triggerJob(jobId: string): Promise<HermesJob> {
  const res = await fetch(`${HERMES_API}/${jobId}?action=run`, {
    method: 'POST',
  })
  return jobFromResponse(res, 'trigger')
}

export async function fetchJobOutput(
  jobId: string,
  limit = 10,
): Promise<Array<JobOutput>> {
  const res = await fetch(`${HERMES_API}/${jobId}?action=output&limit=${limit}`)
  if (!res.ok) throw new Error(`Failed to fetch output: ${res.status}`)
  return normalizeJobOutputs(await res.json().catch(() => ({})))
}

export type RunEvent = {
  event: string
  run_id: string
  timestamp: number
  // tool events
  name?: string
  input?: string
  output?: string
  // message events
  delta?: string
  // run completion
  error?: string
  usage?: { input_tokens: number; output_tokens: number; total_tokens: number }
}

/**
 * Start an ad-hoc agent run via /v1/runs.
 * Returns the run_id to subscribe to events at /api/hermes-runs/:runId/events.
 */
export async function startRun(prompt: string): Promise<string> {
  const res = await fetch('/api/hermes-runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: prompt }),
  })
  if (!res.ok) throw new Error(`Failed to start run: ${res.status}`)
  const data = await res.json()
  return data.run_id as string
}
