import { describe, expect, it } from 'vitest'
import { igParticipantIds, igOwnId, igUsernameOf, resolvedParticipantsNote, isApprovalPhrase } from '../server/nexora-brain'

describe('Instagram last conversation naam + reply approval (2026-12-21 screenshot)', () => {
  it('participant IDs conversation + messages se nikalte hain', () => {
    const conv = { data: { data: [{ id: 'c1', updated_time: '2026-12-20T12:19:00Z', participants: { data: [{ id: '17841472124196045' }, { id: '1320644763179801' }] } }] } }
    const msgs = { data: { data: [{ id: 'm1', from: { id: '1320644763179801' }, message: 'Helloo bhai' }] } }
    expect(igParticipantIds(conv, msgs)).toEqual(['17841472124196045', '1320644763179801'])
  })
  it('own id aur username resolve note mein doosra participant naam', () => {
    expect(igOwnId({ data: { id: '17841472124196045', username: 'watchgearx' } })).toBe('17841472124196045')
    expect(igUsernameOf({ data: { data: { username: 'some.user' } } })).toBe('some.user')
    const note = resolvedParticipantsNote([
      { id: '17841472124196045', username: 'watchgearx' },
      { id: '1320644763179801', username: 'some.user' },
    ], '17841472124196045')
    expect(note).toContain('SAB SE LAST CONVERSATION KA NAAM exact yahi hai: @some.user')
  })
  it('resolve fail ho to naam invent band, exact limit', () => {
    const note = resolvedParticipantsNote([{ id: '99', error: '403' }], '')
    expect(note).toContain('naam invent mat karo')
    expect(note).not.toContain('KA NAAM exact')
  })
  it('"Approval dy diya, send krdo" approval phrase hai, loop band', () => {
    expect(isApprovalPhrase('Approval dy diya, send krdo')).toBe(true)
    expect(isApprovalPhrase('allow karo')).toBe(true)
    expect(isApprovalPhrase('Isi ko reply send kro "helloooo"')).toBe(false)
  })
})
