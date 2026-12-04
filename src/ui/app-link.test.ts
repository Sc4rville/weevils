// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { appLink } from './living-link'

describe('links weevboss writes to a place in the app', () => {
  it('opens a session or For you, nothing else', () => {
    expect(appLink('/#s=431a560f')).toEqual({ kind: 'session', id: '431a560f' })
    expect(appLink(`http://${location.host}/#foryou`)).toEqual({ kind: 'foryou' })
    expect(appLink('https://elsewhere.example/#s=431a560f')).toBeUndefined()
    expect(appLink('/p/report/x')).toBeUndefined()
    expect(appLink('/#boss')).toBeUndefined()
    // weevboss's own action links: only the known ones, on this app.
    expect(appLink('/#do=github')).toEqual({ kind: 'do', action: 'github' })
    expect(appLink('/#do=later')).toEqual({ kind: 'do', action: 'later' })
    expect(appLink('/#do=codex')).toEqual({ kind: 'do', action: 'codex' })
    expect(appLink('/#do=rm')).toBeUndefined()
    expect(appLink('https://elsewhere.example/#do=github')).toBeUndefined()
    // The onboarding's links and its examples to try (server/onboarding.ts), nothing else.
    expect(appLink('/#do=tour')).toEqual({ kind: 'do', action: 'tour' })
    expect(appLink('/#do=push')).toEqual({ kind: 'do', action: 'push' })
    expect(appLink('/#do=try.notes')).toEqual({ kind: 'do', action: 'try.notes' })
    expect(appLink('/#do=try.rmrf')).toBeUndefined()
    expect(appLink('/#do=toured')).toBeUndefined()
    // Each onboarding step's « skip » (server/onboarding.ts); the drip's old answers are gone.
    expect(appLink('/#do=skip.phone')).toEqual({ kind: 'do', action: 'skip.phone' })
    expect(appLink('/#do=skip.rm')).toBeUndefined()
    expect(appLink('/#do=want.projects')).toBeUndefined()
    expect(appLink('/#do=github.x')).toBeUndefined()
    // Claude's sign-in on another machine of yours.
    expect(appLink('/#do=claude.desk-2')).toEqual({ kind: 'do', action: 'claude.desk-2' })
    expect(appLink('/#do=claude.')).toBeUndefined()
    expect(appLink('/#do=claude.a/b')).toBeUndefined()
    // npm's sign-in by link.
    expect(appLink('/#do=npm')).toEqual({ kind: 'do', action: 'npm' })
  })
  it('a sign-in page that asks for a code: the link carries both, an https page and a short code only', () => {
    expect(appLink('/#open=https%3A%2F%2Fgithub.com%2Flogin%2Fdevice&copy=AB12-CD34')).toEqual({ kind: 'open', url: 'https://github.com/login/device', code: 'AB12-CD34' })
    expect(appLink('/#open=javascript%3Aalert(1)&copy=AB12-CD34')).toBeUndefined()
    expect(appLink('https://elsewhere.example/#open=https%3A%2F%2Fgithub.com%2Flogin%2Fdevice&copy=AB12-CD34')).toBeUndefined()
  })
  it('an answer under a blocking question in weevboss\'s thread: a dialog\'s option or a decision\'s choice, nothing else', () => {
    expect(appLink('/#ans=s/a1b2c3d4e5/1')).toEqual({ kind: 'answer', answer: { to: 'session', session: 'a1b2c3d4e5', choice: '1' } })
    expect(appLink('/#ans=s/a1b2c3d4e5/opt%3A1%20%28enter%29')).toEqual({ kind: 'answer', answer: { to: 'session', session: 'a1b2c3d4e5', choice: 'opt:1 (enter)' } })
    expect(appLink('/#ans=d/q-7/domain/c1')).toEqual({ kind: 'answer', answer: { to: 'decision', item: 'q-7', decision: 'domain', choice: 'c1' } })
    expect(appLink('/#ans=s/a1b2c3d4e5')).toBeUndefined()
    expect(appLink('/#ans=d/q-7/domain')).toBeUndefined()
    expect(appLink('/#ans=s/../1')).toBeUndefined()
    expect(appLink('/#ans=x/a1b2c3d4e5/1')).toBeUndefined()
    expect(appLink('/#ans=s/a1b2c3d4e5/%E0%A4%A')).toBeUndefined()
    expect(appLink('https://elsewhere.example/#ans=s/a1b2c3d4e5/1')).toBeUndefined()
  })
})
