import { describe, expect, it } from 'vitest'
import { parseComposioSkillPlan, composioSkillNote, skillUseCase, skillChain, chainedValue } from '../server/nexora-brain'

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
  it('skill chain keeps plan order, only listed tools of that toolkit, ends in write', () => {
    const plan = parseComposioSkillPlan({ data: { primary_tool_slugs: ['FACEBOOK_GET_CURRENT_USER_PAGES','FACEBOOK_CREATE_PHOTO_POST','INSTAGRAM_CREATE_MEDIA_CONTAINER'] } })
    const tools = [{slug:'FACEBOOK_CREATE_PHOTO_POST'},{slug:'FACEBOOK_GET_CURRENT_USER_PAGES'}]
    expect(skillChain(plan,'facebook',tools).map((t:any)=>t.slug))
      .toEqual(['FACEBOOK_GET_CURRENT_USER_PAGES','FACEBOOK_CREATE_PHOTO_POST'])
    const readOnly = parseComposioSkillPlan({ data: { primary_tool_slugs: ['GMAIL_FETCH_EMAILS','GMAIL_GET_PROFILE'] } })
    expect(skillChain(readOnly,'gmail',[{slug:'GMAIL_FETCH_EMAILS'},{slug:'GMAIL_GET_PROFILE'}])).toEqual([])
    expect(skillChain(null,'gmail',tools)).toEqual([])
  })
  it('chained value resolves page/container ids and sha from prior steps', () => {
    expect(chainedValue('page_id',[{data:{data:[{id:'12345'}]}}])).toBe('12345')
    expect(chainedValue('creation_id',[{data:{id:'cont_9'}}])).toBe('cont_9')
    expect(chainedValue('sha',[{data:{sha:'abc123'}}])).toBe('abc123')
    expect(chainedValue('page_id',[{data:{name:'x'}}])).toBeUndefined()
  })
})
