import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { withLang } from './i18n.ts'
import { BlockingAsks, FIRST_START_MS, MAX_WAIT_MS, QUIET_MS, SETTLE_MS, answerHref, blockingPush, blockingText, type Blocking } from './blocking-asks.ts'

const NOW = Date.UTC(2026, 11, 1, 12)
let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocking-asks-')) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const npm: Blocking = { key: 'q:n1', kind: 'session', live: true, session: 'a1b2c3d4e5', title: 'Pli notes', question: 'Publish version 1.2 to npm?', choices: [{ id: '1', label: 'Yes' }, { id: '2', label: 'No' }], at: NOW }
const logo: Blocking = { key: 'a:f9e8d7c6:1', kind: 'session', session: 'f9e8d7c6b5', title: 'Landing page', question: 'Which logo do you prefer, the round one or the square one?', at: NOW }
const dec: Blocking = { key: 'd:q1:domain', kind: 'decision', item: 'q1', decision: 'domain', title: 'Shop', question: 'Buy shop.example for $12 a year?', choices: [{ id: 'c1', label: 'Buy it' }, { id: 'c2', label: 'Not now' }], at: NOW }

/** A ledger past its very first start (where questions already open are the baseline). */
function started() {
  const b = new BlockingAsks(dir)
  b.observe([], NOW - 1000)
  return b
}

describe('which questions get a line, and when', () => {
  it('a lone question waits a little for company, then is written once', () => {
    const b = started()
    b.observe([npm], NOW)
    expect(b.due(NOW + QUIET_MS - 1)).toBeNull()
    const batch = b.due(NOW + QUIET_MS)
    expect(batch?.map((x) => x.key)).toEqual(['q:n1'])
    b.wrote('m1', batch!, NOW + QUIET_MS)
    // Still open: never written again, even across a restart of the server.
    b.observe([npm], NOW + QUIET_MS + 5000)
    expect(b.due(NOW + 10 * MAX_WAIT_MS)).toBeNull()
    const again = new BlockingAsks(dir)
    again.observe([npm], NOW + 20 * MAX_WAIT_MS)
    expect(again.due(NOW + 30 * MAX_WAIT_MS)).toBeNull()
  })

  it('several within a short time are one message; a steady trickle still goes out after MAX_WAIT_MS', () => {
    const b = started()
    b.observe([npm], NOW)
    b.observe([npm, logo], NOW + 30_000)
    expect(b.due(NOW + 60_000)).toBeNull()
    expect(b.due(NOW + 30_000 + QUIET_MS)?.map((x) => x.key)).toEqual(['q:n1', 'a:f9e8d7c6:1'])
    const c = started()
    c.observe([npm], NOW)
    c.observe([npm, logo], NOW + 40_000)
    c.observe([npm, logo, dec], NOW + 80_000)
    expect(c.due(NOW + MAX_WAIT_MS)?.length).toBe(3)
  })

  it('a question answered before its line was due is never written; one that comes back later is', () => {
    const b = started()
    b.observe([npm], NOW)
    b.observe([], NOW + 10_000)
    expect(b.due(NOW + MAX_WAIT_MS)).toBeNull()
    b.observe([npm], NOW + MAX_WAIT_MS)
    expect(b.due(NOW + MAX_WAIT_MS + QUIET_MS)?.map((x) => x.key)).toEqual(['q:n1'])
  })

  it('holds in Pause and Standby, and writes what is still open once the pace is back', () => {
    const b = started()
    b.observe([npm, logo], NOW)
    expect(b.due(NOW + MAX_WAIT_MS, false)).toBeNull()
    b.observe([logo], NOW + MAX_WAIT_MS + 1000)
    expect(b.due(NOW + MAX_WAIT_MS + 2000, true)?.map((x) => x.key)).toEqual(['a:f9e8d7c6:1'])
  })

  it('on the very first start, a question already old is the baseline, a fresh one is news', () => {
    const b = new BlockingAsks(dir)
    b.observe([{ ...logo, at: NOW - FIRST_START_MS - 1 }, npm], NOW)
    expect(b.due(NOW + QUIET_MS)?.map((x) => x.key)).toEqual(['q:n1'])
  })

  it('takes the latest words of a question still waiting (its choices may come later)', () => {
    const b = started()
    b.observe([{ ...npm, choices: undefined }], NOW)
    b.observe([npm], NOW + 1000)
    expect(b.due(NOW + 1000 + QUIET_MS)?.[0].choices).toHaveLength(2)
  })
})

describe('an answered question says so in its line', () => {
  it('once it stays away SETTLE_MS; a flicker is not an answer', () => {
    const b = started()
    b.observe([npm, logo], NOW)
    b.wrote('m1', b.due(NOW + QUIET_MS)!, NOW + QUIET_MS)
    const t = NOW + QUIET_MS
    expect(b.observe([logo], t + 1000)).toEqual([])
    expect(b.observe([npm, logo], t + 5000)).toEqual([])
    expect(b.observe([logo], t + 6000)).toEqual([])
    const changed = b.observe([logo], t + 6000 + SETTLE_MS)
    expect(changed).toHaveLength(1)
    expect(changed[0]).toMatchObject({ id: 'm1', settled: ['q:n1'] })
    expect(b.observe([logo], t + 7000 + SETTLE_MS)).toEqual([])
  })
})

describe('the words', () => {
  it('one live question: who waits (a link to it), the question, its answers to tap', () => {
    const text = blockingText([npm])
    expect(text).toBe('The session [Pli notes](/#s=a1b2c3d4e5) needs you: Publish version 1.2 to npm? [Yes](/#ans=s/a1b2c3d4e5/1) · [No](/#ans=s/a1b2c3d4e5/2)')
    expect(blockingPush([npm])).toBe('The session Pli notes needs you: Publish version 1.2 to npm? Yes · No')
  })

  it('a question with no choice to tap is the question alone: the session\'s link is where to answer', () => {
    expect(blockingText([logo])).toBe('The session [Landing page](/#s=f9e8d7c6b5) needs you: Which logo do you prefer, the round one or the square one?')
  })

  it('in French: one plain line, the session as a link, the question, nothing else', () => {
    const fr: Blocking = { ...logo, title: 'Le Mage du SEA', question: 'Ton voisin parlera à son assistant de facturation par WhatsApp, Telegram ou une appli à lui ?' }
    expect(withLang('fr', () => blockingText([fr]))).toBe('La session [Le Mage du SEA](/#s=f9e8d7c6b5) a besoin de toi : Ton voisin parlera à son assistant de facturation par WhatsApp, Telegram ou une appli à lui ?')
  })

  it('a For you decision links For you and answers in one tap', () => {
    expect(blockingText([dec])).toBe('A choice for you in [For you](/#foryou) (Shop): Buy shop.example for $12 a year? [Buy it](/#ans=d/q1/domain/c1) · [Not now](/#ans=d/q1/domain/c2)')
    expect(blockingText([{ ...dec, choices: undefined }])).toContain('Tick your answer in [For you](/#foryou).')
  })

  it('a proposal page: its name opens it, the line says how many options wait, never its long why', () => {
    const page: Blocking = { key: 'p:pitch:1', kind: 'page', title: 'Anti-fragile weevils', question: 'A long why that would make the line a wall of text.', path: '/p/proposal/pitch', options: 9, at: NOW }
    expect(blockingText([page])).toBe('Your choice on the page [Anti-fragile weevils](/p/proposal/pitch): 9 options to tick.')
    expect(withLang('fr', () => blockingText([{ ...page, options: 1 }]))).toBe('À toi de choisir sur la page [Anti-fragile weevils](/p/proposal/pitch) : une option à cocher.')
    expect(blockingText([page, logo]).split('\n')[1]).toBe('- [Anti-fragile weevils](/p/proposal/pitch): 9 options to tick')
    expect(blockingText([page], ['p:pitch:1'])).toBe('✓ Your choice went out from the page [Anti-fragile weevils](/p/proposal/pitch).')
  })

  it('several: a short list; answered ones say so and lose their answer links', () => {
    expect(blockingText([npm, logo]).split('\n')).toEqual([
      '2 questions are waiting for you:',
      '- [Pli notes](/#s=a1b2c3d4e5): Publish version 1.2 to npm? [Yes](/#ans=s/a1b2c3d4e5/1) · [No](/#ans=s/a1b2c3d4e5/2)',
      '- [Landing page](/#s=f9e8d7c6b5): Which logo do you prefer, the round one or the square one?',
    ])
    const half = blockingText([npm, logo], ['q:n1'])
    expect(half).toContain('- [Pli notes](/#s=a1b2c3d4e5): Publish version 1.2 to npm? (answered ✓)')
    expect(half).not.toContain('#ans=')
    expect(blockingText([npm, logo], ['q:n1', 'a:f9e8d7c6:1']).split('\n')[0]).toBe('✓ The 2 questions that waited for you are answered:')
    expect(blockingText([npm], ['q:n1'])).toBe('✓ The session [Pli notes](/#s=a1b2c3d4e5) has its answer: Publish version 1.2 to npm?')
  })

  it('an answer link never breaks its Markdown, whatever the choice id or the label', () => {
    const odd: Blocking = { ...npm, choices: [{ id: 'opt:1 (enter)', label: 'Yes [and] don’t ask again\nfor npm' }] }
    const text = blockingText([odd])
    expect(text).toContain('[Yes and don’t ask again for npm](/#ans=s/a1b2c3d4e5/opt%3A1%20%28enter%29)')
    expect(decodeURIComponent(answerHref(odd, 'opt:1 (enter)').split('/').at(-1)!)).toBe('opt:1 (enter)')
  })
})
