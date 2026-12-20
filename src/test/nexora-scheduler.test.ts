import { describe, it, expect, beforeAll } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Scheduler screening fixes (2026-12-20): preset/edit timing, weekly
// repeat, burst collapse, are-u-sure includes('') duplicate guard.
let brain: any

beforeAll(async () => {
  process.env.NEXORA_DATA_DIR = mkdtempSync(join(tmpdir(), 'nexora-sched-test-'))
  delete process.env.DATABASE_URL
  delete process.env.REDIS_URL
  brain = await import('@/server/nexora-brain')
})

describe('parseSchedule presets/cron', () => {
  it('every 15m / 1h / 6h presets parse to interval', () => {
    expect(brain.parseSchedule('every 15m').interval_min).toBe(15)
    expect(brain.parseSchedule('every 1h').interval_min).toBe(60)
    expect(brain.parseSchedule('every 6h').interval_min).toBe(360)
  })

  it('daily cron repeats 1 day, weekly cron repeats 7 days', () => {
    const daily = brain.parseSchedule('0 9 * * *')
    expect(daily.next_run).toBeTruthy()
    expect(daily.repeat_days).toBe(1)
    const weekly = brain.parseSchedule('0 9 * * 1')
    expect(weekly.next_run).toBeTruthy()
    expect(weekly.repeat_days).toBe(7)
    // Weekly next run Monday 09:00 PKT = 04:00 UTC
    const d = new Date(weekly.next_run)
    expect(d.getUTCDay()).toBe(1)
    expect(d.getUTCHours()).toBe(4)
  })

  it('custom cron */15 and 0 */6 parse', () => {
    expect(brain.parseSchedule('*/15 * * * *').interval_min).toBe(15)
    expect(brain.parseSchedule('0 */6 * * *').interval_min).toBe(360)
  })

  it('garbage schedule does not parse', () => {
    expect(brain.parseSchedule('jab dil kare').next_run).toBeNull()
    expect(brain.parseSchedule('99 99 * * *').next_run).toBeNull()
  })
})

describe('addSchedule / updateSchedule timing (preset + edit asar)', () => {
  it('schedule_display preset wins over prompt words', () => {
    const sch = brain.addSchedule('rozana report banao', {
      name: 'Report',
      schedule_display: 'every 30m',
    })
    expect(sch.interval_min).toBe(30)
    expect(sch.next_run).toBeTruthy()
  })

  it('edit schedule changes next_run/interval asal mein', () => {
    const sch = brain.addSchedule('ping example.com', {
      schedule_display: 'every 30m',
    })
    const before = sch.next_run
    const updated = brain.updateSchedule(sch.id, { schedule: '0 9 * * 1' })
    expect(updated.schedule_display).toBe('0 9 * * 1')
    expect(updated.interval_min).toBe(0)
    expect(updated.repeat_days).toBe(7)
    expect(updated.next_run).not.toBe(before)
  })

  it('name-only edit (same schedule string) timing nahi hilata', () => {
    const sch = brain.addSchedule('ping example.com', {
      schedule_display: 'every 30m',
    })
    const before = sch.next_run
    const updated = brain.updateSchedule(sch.id, {
      name: 'Naya naam',
      schedule: 'every 30m',
    })
    expect(updated.name).toBe('Naya naam')
    expect(updated.next_run).toBe(before)
  })
})

describe('nextRunAfterRun burst collapse', () => {
  it('daily job 5 din soya: ek run, next future slot, missed counted', () => {
    const now = Date.now()
    const sch = {
      next_run: new Date(now - 5 * 86400_000).toISOString(),
      recurring: true,
      interval_min: 0,
      repeat_days: 1,
    }
    const adv = brain.nextRunAfterRun(sch, now)
    expect(Date.parse(adv.next_run)).toBeGreaterThan(now)
    expect(Date.parse(adv.next_run) - now).toBeLessThanOrEqual(86400_000)
    expect(adv.missed).toBe(5)
    expect(adv.active).toBe(true)
  })

  it('weekly job next slot 7 din baad wali, rozana nahi', () => {
    const now = Date.now()
    const sch = {
      next_run: new Date(now - 3600_000).toISOString(),
      recurring: true,
      interval_min: 0,
      repeat_days: 7,
    }
    const adv = brain.nextRunAfterRun(sch, now)
    expect(Date.parse(adv.next_run) - now).toBeGreaterThan(6 * 86400_000)
  })

  it('interval job overdue: next = now + interval', () => {
    const now = Date.now()
    const sch = {
      next_run: new Date(now - 65 * 60_000).toISOString(),
      recurring: true,
      interval_min: 5,
      repeat_days: 0,
    }
    const adv = brain.nextRunAfterRun(sch, now)
    expect(Date.parse(adv.next_run)).toBe(now + 5 * 60_000)
    expect(adv.missed).toBe(13)
  })

  it('one-shot job run ke baad inactive', () => {
    const now = Date.now()
    const adv = brain.nextRunAfterRun(
      { next_run: new Date(now - 1000).toISOString(), recurring: false, interval_min: 0 },
      now,
    )
    expect(adv.active).toBe(false)
  })
})

describe('findExistingSchedule are-u-sure guard', () => {
  it('domain wala same-interval job milta hai', () => {
    const sch = brain.addSchedule('har 5 minute example.com ping karo job complete batao')
    const parsed = brain.parseSchedule('har 5 minute example.com ping karo')
    expect(brain.findExistingSchedule('har 5 minute example.com ping karo', parsed)?.id).toBe(sch.id)
  })

  it('domain na ho to koi bhi same-interval job VERIFIED nahi banta', () => {
    brain.addSchedule('har 7 minute kuch aur kaam karo bilkul alag')
    const parsed = brain.parseSchedule('har 7 minute doosra mukhtalif kaam hai ye')
    expect(
      brain.findExistingSchedule('har 7 minute doosra mukhtalif kaam hai ye', parsed),
    ).toBeNull()
  })

  it('same text repeat par existing milta hai (duplicate nahi banta)', () => {
    const text = 'har 11 minute pani peene ki yaad dilana'
    const sch = brain.addSchedule(text)
    const parsed = brain.parseSchedule(text)
    expect(brain.findExistingSchedule(text, parsed)?.id).toBe(sch.id)
  })
})

describe('addScheduleConfirmed local mode honest confirm', () => {
  it('persisted true with local-file mode (DB claim nahi)', async () => {
    const r = await brain.addScheduleConfirmed('har 13 minute test ping example.org')
    expect(r.persisted).toBe(true)
    expect(r.mode).toBe('local-file-ephemeral')
    expect(r.schedule.next_run).toBeTruthy()
  })
})

describe('legacy live bug: Next overdue + paused again + second ping', () => {
  it('preset job done/paused/overdue repair: active, interval, future next', () => {
    const now = Date.now()
    const legacy = {
      id: 'legacy1',
      text: 'Ping example.com job complete batao',
      schedule_display: 'every 15m',
      active: false,
      done: true,
      interval_min: 0,
      recurring: false,
      repeat_days: 0,
      next_run: new Date(now - 3600_000).toISOString(),
      runs: 1,
    }
    const fixed = brain.repairScheduleTiming({ ...legacy }, now)
    expect(fixed.active).toBe(true)
    expect(fixed.done).toBe(false)
    expect(fixed.interval_min).toBe(15)
    expect(Date.parse(fixed.next_run)).toBeGreaterThan(now)
  })

  it('user ka khud pause kiya job repair par paused hi rehta hai', () => {
    const now = Date.now()
    const fixed = brain.repairScheduleTiming(
      {
        id: 'legacy2',
        text: 'Ping example.com',
        schedule_display: 'every 15m',
        active: false,
        interval_min: 0,
        recurring: false,
        next_run: new Date(now - 3600_000).toISOString(),
      },
      now,
    )
    expect(fixed.active).toBe(false)
    expect(fixed.interval_min).toBe(15)
  })

  it('resume overdue legacy job: future next, dobara paused nahi hoga', () => {
    const sch = brain.addSchedule('Ping example.net job complete', {
      schedule_display: 'every 15m',
    })
    // Legacy halat simulate karo
    sch.active = false
    sch.done = true
    sch.interval_min = 0
    sch.recurring = false
    sch.next_run = new Date(Date.now() - 7200_000).toISOString()
    const resumed = brain.updateSchedule(sch.id, { action: 'resume' })
    expect(resumed.active).toBe(true)
    expect(resumed.done).toBe(false)
    expect(resumed.interval_min).toBe(15)
    expect(Date.parse(resumed.next_run)).toBeGreaterThan(Date.now())
    // Run ke baad bhi active rahega (second ping aayega)
    const adv = brain.nextRunAfterRun(resumed, Date.now())
    expect(adv.active).toBe(true)
  })
})
