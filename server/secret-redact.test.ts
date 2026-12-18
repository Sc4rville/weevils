import { describe, expect, it } from 'vitest'
import { redactsFor, SecretVault } from './secret-redact.ts'

describe('secrets masked before an answer leaves', () => {
  it('swaps the secrets of conversation words for markers the copy control can redeem', () => {
    const v = new SecretVault()
    const body = { sessions: [{ id: 's1', title: 'Password: keep', attention: 'ok' }], main: [{ id: 'm1', text: 'Your password: Tr4d3r!2026', role: 'assistant' }] }
    const out = v.redact(body)
    const text = out.main[0].text
    expect(text).not.toContain('Tr4d3r!2026')
    const id = /\[\[secret:([a-z0-9]+)\]\]/.exec(text)![1]
    expect(v.get(id)).toBe('Tr4d3r!2026')
    // Only the words of conversations: a title or an id stays as it is, and the original answer is untouched.
    expect(out.sessions[0].title).toBe('Password: keep')
    expect(out.sessions).toBe(body.sessions)
    expect(body.main[0].text).toBe('Your password: Tr4d3r!2026')
    // The same value, the same marker.
    expect(v.redact(body).main[0].text).toBe(text)
  })

  it('masks plainly what has no copy control: a post, a question, a preview', () => {
    const v = new SecretVault()
    const gh = 'gh' + 'p_' + 'abcdefghijklmnopqrstuvwxyz0123456789' // made up, assembled so no scanner takes it for a leak
    const out = v.redact({ items: [{ id: 'b1', text: 'Your password: Tr4d3r!2026' }], sessions: [{ attention: `Use token: ${gh}?` }] })
    expect(out.items[0].text).toBe('Your password: ••••••••')
    expect(out.sessions[0].attention).toBe('Use token: ••••••••?')
  })

  it('forgets the oldest secrets past its size', () => {
    const v = new SecretVault(2)
    const a = v.put('first-secret-1'), b = v.put('second-secret-2'), c = v.put('third-secret-3')
    expect(v.get(a)).toBeUndefined()
    expect([v.get(b), v.get(c)]).toEqual(['second-secret-2', 'third-secret-3'])
  })

  it('masks only what a browser reads of a conversation', () => {
    expect(redactsFor('GET', '/api/sessions/abc', true)).toBe(true)
    expect(redactsFor('GET', '/api/snapshot?x=1', true)).toBe(true)
    expect(redactsFor('GET', '/api/foryou', true)).toBe(true)
    expect(redactsFor('GET', '/api/sessions/abc', false)).toBe(false)
    expect(redactsFor('POST', '/api/sessions/abc/send', true)).toBe(false)
    expect(redactsFor('GET', '/api/secret/abcd1234', true)).toBe(false)
    expect(redactsFor('GET', '/api/prefs', true)).toBe(false)
  })
})

it('masks durable interrupted inline partials before browser snapshots, retaining their exact private source',()=>{
 const original={sideTalks:[{inlineOperations:[{attempts:[{partial:'Your password: Tr4d3r!2026'}]}]}]}
 const masked=new SecretVault().redact(original)
 expect(masked.sideTalks[0].inlineOperations[0].attempts[0].partial).toBe('Your password: ••••••••')
 expect(original.sideTalks[0].inlineOperations[0].attempts[0].partial).toBe('Your password: Tr4d3r!2026')
})
