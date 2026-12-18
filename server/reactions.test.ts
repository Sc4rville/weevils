import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Message } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import { ExplicitReactions, REACTIONS as R, isEmoji, isStateReaction, messageReaction, withBossReactions, withSessionReactions } from './reactions.ts'

const ask = (o: Partial<Ask>): Ask => ({ id: 'r1', text: 't', quote: 'q', src: 'u1', from: 'user', at: 1, kind: 'task', status: 'open', dispatches: [], progressAt: 1, ...o })
const sent = (session: string) => [{ session, at: 1 }]
const st = (m: Record<string, string>) => (id: string) => m[id] as never
const user = (id: string, at = 1): Message => ({ id, role: 'user', text: 'x', at })
const reply = (id: string, at = 2): Message => ({ id, role: 'assistant', text: 'y', at })

describe('reactions, from real state', () => {
  it('one ask: seen, sent, working, waiting, done, answered, ignored', () => {
    expect(messageReaction([ask({})], st({}))).toBe(R.seen)
    expect(messageReaction([ask({ status: 'dispatched', dispatches: sent('s') })], st({ s: 'idle' }))).toBe(R.sent)
    expect(messageReaction([ask({ status: 'dispatched', dispatches: sent('s') })], st({ s: 'working' }))).toBe(R.working)
    expect(messageReaction([ask({ status: 'dispatched', dispatches: sent('s') })], st({ s: 'needs_user' }))).toBe(R.waiting)
    expect(messageReaction([ask({ status: 'done' })], st({}))).toBe(R.done)
    expect(messageReaction([ask({ status: 'done', kind: 'question' })], st({}))).toBe(R.answered)
    expect(messageReaction([ask({ status: 'dropped' })], st({}))).toBe(R.ignored)
    expect(messageReaction([], st({}))).toBeUndefined()
  })
  it('several asks: the step all of them reached; a question to you wins; dropped ones aside', () => {
    const s = st({ a: 'working', b: 'idle', c: 'needs_user' })
    expect(messageReaction([ask({ status: 'done' }), ask({ status: 'dispatched', dispatches: sent('a') })], s)).toBe(R.working)
    expect(messageReaction([ask({ status: 'dispatched', dispatches: sent('a') }), ask({ status: 'dispatched', dispatches: sent('b') })], s)).toBe(R.sent)
    expect(messageReaction([ask({ status: 'done' }), ask({ status: 'dispatched', dispatches: sent('c') })], s)).toBe(R.waiting)
    expect(messageReaction([ask({ status: 'done' }), ask({ status: 'dropped' })], s)).toBe(R.done)
    expect(messageReaction([ask({ status: 'done', kind: 'question' }), ask({ status: 'done' })], s)).toBe(R.done)
  })
  it("weevboss's thread: a connected agent's message (a ChatGPT bubble) gets its 👀 at once, then its request's state", () => {
    const chatgpt = { id: 'g1', role: 'orchestrator' as const, author: 'ChatGPT', text: 'Send weevboss on it', at: 5 } // i18n-ignore
    const msgs = [user('u1'), reply('a1'), chatgpt]
    const outside = (m: { author?: string }) => m.author === 'ChatGPT'
    expect(withBossReactions(msgs, { asks: [], sessionStatus: st({}), working: true, outside }).map((m) => m.reaction)).toEqual([undefined, undefined, R.seen])
    expect(withBossReactions(msgs, { asks: [ask({ src: 'g1', status: 'dispatched', dispatches: sent('s') })], sessionStatus: st({ s: 'working' }), working: false, outside }).at(-1)?.reaction).toBe(R.working)
    // Without `outside`, only the person's own messages carry one.
    expect(withBossReactions(msgs, { asks: [], sessionStatus: st({}), working: true }).at(-1)?.reaction).toBeUndefined()
  })
  it("weevboss's thread: asks found by their message (whole or in parts), 👀 while received, state wins over explicit", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'react-'))
    const explicit = new ExplicitReactions(path.join(dir, 'r.json'))
    const msgs = [user('u1'), reply('a1'), user('u2-t', 3), reply('a2', 4), user('u3', 5)]
    const asks = [ask({ src: 'u1', status: 'done' }), ask({ src: 'u2', status: 'dispatched', dispatches: sent('s') })]
    const out = withBossReactions(msgs, { asks, sessionStatus: st({ s: 'working' }), working: true, explicit })
    expect(out.map((m) => m.reaction)).toEqual([R.done, undefined, R.working, undefined, R.seen])
    // Stopped by the person after it: no 👀 left behind, the « Stopped » line says what happened.
    const stopped = withBossReactions([...msgs, { id: 'stop:6', role: 'event', text: '', at: 6, stopped: true }], { asks, sessionStatus: st({ s: 'working' }), working: false, pendingSince: 5 })
    expect(stopped.map((m) => m.reaction)).toEqual([R.done, undefined, R.working, undefined, undefined, undefined])
    // …even when the request ledger already holds it as a request not started yet.
    const held = withBossReactions([...msgs, { id: 'stop:6', role: 'event', text: '', at: 6, stopped: true }], { asks: [...asks, ask({ src: 'u3' })], sessionStatus: st({ s: 'working' }), working: false })
    expect(held.at(-2)?.reaction).toBeUndefined()
    // An explicit one shows where the state says nothing (no request was made of that message, 👀 aside)…
    explicit.set('u3', '🎉')
    expect(new ExplicitReactions(path.join(dir, 'r.json')).get('u3')).toBe('🎉')
    const again = withBossReactions(msgs, { asks, sessionStatus: st({ s: 'working' }), working: false, pendingSince: 5, explicit })
    expect(again.map((m) => m.reaction)).toEqual([R.done, undefined, R.working, undefined, '🎉'])
    // …never over it (2026-11-30: a reaction that was not true to the real state).
    explicit.set('u2-t', '🎉')
    expect(withBossReactions(msgs, { asks, sessionStatus: st({ s: 'working' }), working: false, explicit })[2].reaction).toBe(R.working)
    explicit.set('u3', '')
    expect(withBossReactions(msgs, { asks, sessionStatus: st({}), working: false, explicit })[4].reaction).toBeUndefined()
  })
  it("a request sent to a session reads 🛠️ from that session's real work, not 📤, once it worked on it", () => {
    const msgs = [user('u1')]
    const asks = [ask({ src: 'u1', status: 'dispatched', dispatches: sent('pc-session') })]
    // Unknown here (another machine's session missing from the lookup): 📤. Known and idle after working on it: ☑️.
    expect(withBossReactions(msgs, { asks, sessionStatus: st({}), working: false })[0].reaction).toBe(R.sent)
    expect(withBossReactions(msgs, { asks, sessionStatus: st({ 'pc-session': 'idle' }), activeAt: () => 10 * 60_000, working: false })[0].reaction).toBe(R.finished)
  })
  it('the state vocabulary is weevils’ own: never set by hand', () => {
    for (const e of ['📤', '🛠️', '🛠', '✅', '❓', '👀', '☑️']) expect(isStateReaction(e)).toBe(true)
    for (const e of ['👍', '🎉', '🙏']) expect(isStateReaction(e)).toBe(false)
  })
  it("weevboss's thread: a message waiting on you says which session asks (the thread links to it)", () => {
    const msgs = [user('u1'), reply('a1')]
    const asks = [ask({ src: 'u1', status: 'dispatched', dispatches: sent('s1') })]
    const waiting = withBossReactions(msgs, { asks, sessionStatus: st({ s1: 'needs_user' }), working: false })
    expect(waiting[0]).toMatchObject({ reaction: R.waiting, waitingOn: 's1' })
    expect(withBossReactions(msgs, { asks, sessionStatus: st({ s1: 'working' }), working: false })[0].waitingOn).toBeUndefined()
  })
  it("a session's thread: only the latest message you (or another author) wrote, while it works or asks you", () => {
    const msgs: Message[] = [user('u1'), reply('a1'), { id: 'o1', role: 'orchestrator', author: 'weevboss', text: 'z', at: 3 }]
    expect(withSessionReactions(msgs, { status: 'working' }).map((m) => m.reaction)).toEqual([undefined, undefined, R.working])
    expect(withSessionReactions(msgs, { status: 'needs_user' }).at(-1)!.reaction).toBe(R.waiting)
    expect(withSessionReactions(msgs, { status: 'idle' }).some((m) => m.reaction)).toBe(false)
  })
  it('an explicit reaction is one emoji, never text', () => {
    for (const e of ['👍', '✅', '🛠️', '👍🏽', '🇫🇷', '👨‍💻']) expect(isEmoji(e)).toBe(true)
    for (const e of ['ok', 'done ✅', '1', '', '👍👍👍👍👍👍👍👍👍👍👍']) expect(isEmoji(e)).toBe(false)
  })

  it('a request verified done (a landed commit as evidence): its message carries the win, once per request', () => {
    const verified = ask({ id: 'r7', src: 'u1', status: 'done', closedAt: 50, closedBy: 'auto', dispatches: [{ session: 's', at: 1, evidence: 'abc1234' }] })
    const closedByHand = ask({ id: 'r8', src: 'u2', status: 'done', closedAt: 60, dispatches: sent('s') })
    const out = withBossReactions([user('u1'), user('u2', 2)], { asks: [verified, closedByHand], sessionStatus: st({}), working: false })
    expect(out[0].win).toEqual({ id: 'done:r7', kind: 'done', at: 50 })
    expect(out[1].reaction).toBe(R.done)
    expect(out[1].win).toBeUndefined()
  })
})
