import { describe, it, expect, beforeAll } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  formatNextRun,
  formatRunTimestamp,
  getLastRunStatus,
  getOutputPreview,
  normalizeJob,
  normalizeJobOutputs,
  normalizeJobs,
} from '@/lib/jobs-api'

// Jobs bug trio (2026-12-20): run-history replace crash,
// Next overdue/active/paused contradiction, Last run unknown.
let portable: any
let brain: any

beforeAll(async () => {
  process.env.NEXORA_DATA_DIR = mkdtempSync(join(tmpdir(), 'nexora-jobs-test-'))
  delete process.env.DATABASE_URL
  delete process.env.REDIS_URL
  portable = await import('@/server/portable-job')
  brain = await import('@/server/nexora-brain')
})

const NOW = Date.parse('2026-12-20T12:00:00.000Z')
const past = new Date(NOW - 3600_000).toISOString()
const future = new Date(NOW + 3600_000).toISOString()

describe('run history crash: content kabhi undefined nahi', () => {
  it('entry bina content ke bhi string content deti hai', () => {
    const outputs = normalizeJobOutputs({
      outputs: [{ filename: 'run-1.txt', timestamp: past }, {}, null, 'plain'],
    })
    for (const output of outputs) {
      expect(typeof output.content).toBe('string')
      expect(() => getOutputPreview(output.content)).not.toThrow()
    }
    expect(outputs[3].content).toBe('plain')
  })

  it('result/output/text alias aur object content safe hai', () => {
    const outputs = normalizeJobOutputs({
      history: [
        { result: 'ping ok' },
        { output: { http: 200 } },
        { text: undefined },
      ],
    })
    expect(outputs[0].content).toBe('ping ok')
    expect(outputs[1].content).toContain('200')
    expect(outputs[2].content).toBe('')
  })

  it('getOutputPreview undefined/null/object par crash nahi', () => {
    expect(getOutputPreview(undefined)).toBe('')
    expect(getOutputPreview(null)).toBe('')
    expect(getOutputPreview({ a: 1 })).toContain('a')
  })

  it('portable outputs: last_result ho to entry, warna khaali', () => {
    expect(
      portable.portableJobOutputs({ runs: 2, last_run: past, last_result: 'ok' }),
    ).toEqual([
      expect.objectContaining({ filename: 'run-2.txt', content: 'ok', size: 2 }),
    ])
    // Legacy: timestamp missing lekin result hai — history phir bhi dikhe
    expect(portable.portableJobOutputs({ last_result: 'ok' })).toHaveLength(1)
    expect(portable.portableJobOutputs({})).toEqual([])
    expect(portable.portableJobOutputs(null)).toEqual([])
  })
})

describe('state contradiction: active/paused/completed ek sach', () => {
  it('gateway job enabled missing ho to paused NAHI banta', () => {
    const job = normalizeJob({
      id: 'g1',
      name: 'Ping',
      prompt: 'ping example.com',
      state: 'scheduled',
      next_run_at: future,
    })
    expect(job.state).toBe('scheduled')
    expect(job.enabled).toBe(true)
    expect(formatNextRun(job, NOW)).toBe('in 1h')
  })

  it('active + past next_run = due now, overdue/paused nahi', () => {
    const job = normalizeJob({ id: 'a', active: true, next_run: past })
    expect(job.state).toBe('scheduled')
    expect(formatNextRun(job, NOW)).toBe('due now')
  })

  it('paused job: Next paused, chahe date past ho', () => {
    const job = normalizeJob({ id: 'p', active: false, next_run: past })
    expect(job.state).toBe('paused')
    expect(job.enabled).toBe(false)
    expect(formatNextRun(job, NOW)).toBe('paused')
  })

  it('completed one-shot paused/overdue nahi, completed hai', () => {
    const job = normalizeJob({
      id: 'c',
      active: false,
      done: true,
      next_run: past,
      last_run: past,
      last_result: '⏰ Reminder: pani',
    })
    expect(job.state).toBe('completed')
    expect(job.next_run_at).toBeNull()
    expect(formatNextRun(job, NOW)).toBe('completed')
  })

  it('portable mapper bhi wahi state deta hai', () => {
    const done = portable.portableJob(
      { id: 'c', text: 'ek dafa', active: false, done: true, next_run: past },
      NOW,
    )
    expect(done.state).toBe('completed')
    expect(done.enabled).toBe(false)
    expect(done.next_run_at).toBeNull()

    const paused = portable.portableJob(
      {
        id: 'p',
        text: 'ping',
        schedule_display: 'every 15m',
        active: false,
        interval_min: 15,
        recurring: true,
        next_run: past,
      },
      NOW,
    )
    expect(paused.state).toBe('paused')
    expect(paused.enabled).toBe(false)
  })

  it('portable active recurring legacy overdue repair se future next', () => {
    const job = portable.portableJob(
      {
        id: 'l',
        text: 'ping example.com',
        schedule_display: 'every 15m',
        active: false,
        done: true,
        interval_min: 0,
        recurring: false,
        next_run: past,
      },
      NOW,
    )
    expect(job.state).toBe('scheduled')
    expect(job.enabled).toBe(true)
    expect(Date.parse(job.next_run_at)).toBeGreaterThan(NOW)
  })
})

describe('Last run unknown: evidence se succeeded/failed', () => {
  it('portable last_result se success derive hota hai', () => {
    const ok = portable.portableJob(
      { id: '1', text: 'ping', active: true, last_run: past, last_result: '✅ job complete' },
      NOW,
    )
    expect(ok.last_run_success).toBe(true)
    expect(getLastRunStatus(normalizeJob(ok)).label).toBe('Last run succeeded')

    const bad = portable.portableJob(
      {
        id: '2',
        text: 'ping',
        active: true,
        last_run: past,
        last_status: 'error',
        last_result: '⚠️ job complete (fail): boom',
      },
      NOW,
    )
    expect(bad.last_run_success).toBe(false)
    expect(getLastRunStatus(normalizeJob(bad)).label).toBe('Last run failed')
  })

  it('HTTP status numeric: 200 success, 500 fail', () => {
    expect(
      portable.portableJob({ id: '1', text: 'x', active: true, last_status: 200 }, NOW)
        .last_run_success,
    ).toBe(true)
    expect(
      portable.portableJob({ id: '2', text: 'x', active: true, last_status: 500 }, NOW)
        .last_run_success,
    ).toBe(false)
  })

  it('gateway shape bina last_run_success ke bhi result se derive', () => {
    const job = normalizeJob({
      id: 'g',
      state: 'scheduled',
      last_run_at: past,
      last_result: 'sab theek',
    })
    expect(job.last_run_success).toBe(true)
  })

  it('runs record hon lekin timestamp na ho to Never run jhoot nahi', () => {
    const job = normalizeJob({ id: 'r', runs: 3, last_result: 'ok' })
    expect(job.last_run_at).toBeNull()
    expect(getLastRunStatus(job).label).toBe('Last run succeeded')
    const unknown = normalizeJob({ id: 'r2', runs: 3 })
    expect(getLastRunStatus(unknown).label).toBe('Last run unknown')
    const never = normalizeJob({ id: 'r3' })
    expect(getLastRunStatus(never).label).toBe('Never run')
  })

  it('invalid timestamp Invalid Date nahi dikhata', () => {
    expect(formatRunTimestamp('garbage')).toBe('Unknown time')
    expect(normalizeJob({ id: 't', last_run: 'garbage' }).last_run_at).toBeNull()
    // epoch seconds bhi samajhta hai
    expect(normalizeJob({ id: 't2', last_run: NOW / 1000 }).last_run_at).toBe(
      new Date(NOW).toISOString(),
    )
  })
})

describe('normalizeJobs payload shapes', () => {
  it('jobs/items/array teeno chalte hain, bina id wale drop', () => {
    expect(normalizeJobs({ jobs: [{ id: '1' }, {}] })).toHaveLength(1)
    expect(normalizeJobs({ items: [{ id: '2' }] })).toHaveLength(1)
    expect(normalizeJobs([{ id: '3' }])).toHaveLength(1)
    expect(normalizeJobs(null)).toEqual([])
  })

  it('schedule_display prompt nahi banta portable mapper mein', () => {
    const job = portable.portableJob(
      { id: 's', text: 'rozana lambi report banao tafseel se', active: true },
      NOW,
    )
    expect(job.schedule_display).toBe('')
    expect(job.prompt).toContain('report')
  })
})

describe('runScheduleNow paused halat barqarar rakhta hai', () => {
  it('paused recurring job manual run ke baad paused hi rehta hai', async () => {
    const sch = brain.addSchedule('pani peene ki yaad dilana', {
      schedule_display: 'every 30m',
    })
    brain.updateSchedule(sch.id, { action: 'pause' })
    const ran = await brain.runScheduleNow(sch.id)
    expect(ran).toBeTruthy()
    const after = brain.listSchedules().find((x: any) => x.id === sch.id)
    expect(after.active).toBe(false)
    expect(after.done).not.toBe(true)
    expect(after.runs).toBe(1)
    expect(after.last_status).toBe('ok')
    expect(after.last_result).toContain('Reminder')
    const mapped = portable.portableJob(after)
    expect(mapped.state).toBe('paused')
    expect(mapped.last_run_success).toBe(true)
  })
})
