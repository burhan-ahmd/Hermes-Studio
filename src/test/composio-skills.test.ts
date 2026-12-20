import { describe, expect, it } from 'vitest'
import { parseComposioSkillPlan, composioSkillNote, skillUseCase } from '../server/nexora-brain'

describe('Composio skills (COMPOSIO_SEARCH_TOOLS plan)', () => {
  it('parses skill plan + pitfalls from nested search response', () => {
    const plan = parseComposioSkillPlan({ successful: true, data: { results: [{
      primary_tool_slugs: ['SLACK_FIND_CHANNELS', 'SLACK_SEND_MESSAGE'],
      related_tool_slugs: ['SLACK_FIND_USERS'],
      difficulty: 'easy',
      recommended_plan_steps: ['Resolve the channel ID first.', 'Send with the resolved ID.'],
      known_pitfalls: ['Channel name instead of ID returns channel_not_found.'],
      session_id: 'abc123',
    }] } })
    expect(plan.primary).toEqual(['SLACK_FIND_CHANNELS', 'SLACK_SEND_MESSAGE'])
    expect(plan.steps).toHaveLength(2)
    expect(plan.pitfalls[0]).toContain('channel_not_found')
    expect(plan.sessionId).toBe('abc123')
    const note = composioSkillNote(plan)
    expect(note).toContain('COMPOSIO SKILL PLAN')
    expect(note).toContain('1. Resolve the channel ID first.')
  })
  it('no skill coverage = empty plan, no invented note', () => {
    const plan = parseComposioSkillPlan({ data: { primary_tool_slugs: [] } })
    expect(composioSkillNote(plan)).toBe('')
  })
  it('use case strips personal identifiers, names the app', () => {
    const uc = skillUseCase('email bhejo john@example.com ko "secret text"', ['gmail'])
    expect(uc).not.toContain('john@example.com')
    expect(uc).not.toContain('secret text')
    expect(uc).toContain('using gmail')
  })
})
