// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resetNotices } from './notice-store'
import type { Session } from '../../shared/api.ts'
const calls = vi.hoisted(() => ({ key: vi.fn(async (_id: string, _key: string) => {}) }))
vi.mock('../api', () => ({ api: calls }))
const { SessionQuestion } = await import('./session-question')
let root: Root
let host: HTMLDivElement
beforeEach(() => {
  resetNotices()
  calls.key.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
const session = (tool: 'codex' | 'claude', over: Partial<Session> = {}) => ({ id: 's1', tool, status: 'needs_user', attention: 'Autoriser cette commande ?', choices: [{ id: 'token:0', label: 'autoriser cette commande' }, { id: 'token:1', label: 'refuser' }], ...over }) as Session
const choiceButtons = () => [...host.querySelectorAll<HTMLButtonElement>('.ask-line button.choice')]
it.each(['claude', 'codex'] as const)('%s: one ordinary line, the question then its answers as links; a tap sends one validated choice', async (tool) => {
  await act(async () => root.render(<SessionQuestion session={session(tool)} onError={() => {}} />))
  expect(choiceButtons().map((b) => b.textContent)).toEqual(['autoriser cette commande', 'refuser'])
  expect(host.querySelector('.ask-line .text')!.textContent).toBe('Autoriser cette commande ? autoriser cette commande · refuser')
  // No card: no header, no tinted band, no big type, no keyboard.
  expect(host.querySelector('.who, .tone, .ask, .choice-band, .keys, .key, pre')).toBeNull()
  const second = choiceButtons()[1]
  await act(async () => second.click())
  await act(async () => second.click())
  expect(calls.key.mock.calls).toEqual([['s1', 'choice:token:1']])
})

it('working sessions and ordinary composers never produce a line', async () => {
  for (const s of [session('codex', { status: 'working' }), session('claude', { attention: '› nn go' }), session('codex', { attention: '› Ask Codex to do anything' })]) {
    await act(async () => root.render(<SessionQuestion session={s} onError={() => {}} />))
    expect(host.textContent).toBe('')
  }
})

it('a real question shows its answers without a dismissal cross', async () => {
  await act(async () => root.render(<SessionQuestion session={session('codex')} onError={() => {}} />))
  expect(host.querySelector('.notice-close')).toBeNull()
  expect(choiceButtons()).toHaveLength(2)
  expect(calls.key).not.toHaveBeenCalled()
})

it.each(['claude', 'codex'] as const)('%s answers retire only after success; failure is retryable and the next question still appears', async (tool) => {
  const s = session(tool, { noticeId: 'one' }), errors: string[] = []
  const render = async (value = s) => act(async () => root.render(<SessionQuestion session={value} onError={e => errors.push(e)} />))
  await render()
  calls.key.mockRejectedValueOnce(new Error('offline'))
  await act(async () => choiceButtons()[0].click())
  expect(errors.filter(Boolean)).toEqual(['offline'])
  expect(choiceButtons()[0].disabled).toBe(false)
  await act(async () => choiceButtons()[0].click())
  expect(host.querySelector('.ask-line')).toBeNull()
  await render()
  expect(host.querySelector('.ask-line')).toBeNull()
  await render({ ...s, noticeId: 'two' })
  expect(host.querySelector('.ask-line')).not.toBeNull()
})

it('a translated terminal question shows what it is about in plain words, the command folded away', async () => {
  const s = session('claude', {
    attention: 'Claude wants to run a command: remove build output',
    attentionDetail: 'rm -rf build dist · Dangerous rm operation on a path outside the project',
    choices: [{ id: 'abc:0', label: 'Allow' }, { id: 'abc:1', label: 'Deny' }],
  })
  await act(async () => root.render(<SessionQuestion session={s} onError={() => {}} />))
  expect(host.querySelector('.ask-line .text')!.textContent).toBe('Claude wants to run a command: remove build output Allow · Deny')
  const fold = host.querySelector<HTMLDetailsElement>('details.ask-detail')!
  expect(fold.open).toBe(false)
  expect(host.textContent!.replace(fold.querySelector('.step-content')!.textContent!, '')).not.toMatch(/esc|enter|❯|›|\(y\)|1\.|rm -rf/i)
})

it('no block at all for a question the agent wrote in its message, or one with nothing to tap (2026-12-01)', async () => {
  const raw = '**Needs you :** tu peux lui demander quel est le mot après « taux de », et s’il veut le résumé dans le rapport ou dans l’email ?'
  const reworded = "In the 'Correcting the project report' session (shop-app), what is the word after 'taux de' (report / email)?"
  for (const over of [{ attention: reworded, ask: { kind: 'question' as const, text: raw } }, { attention: undefined, ask: { kind: 'question' as const, text: raw } }, { attention: 'Claude needs your permission to use Bash', ask: undefined }]) {
    await act(async () => root.render(<SessionQuestion session={session('claude', { ...over, choices: undefined })} onError={() => {}} />))
    expect(host.textContent).toBe('')
  }
  // A live dialog the thread does not show: its line, the question whole and plain.
  await act(async () => root.render(<SessionQuestion session={session('claude', { attention: '**Which icon** should the app use?', choices: [{ id: '1', label: 'Round leaf' }, { id: '2', label: 'Square note' }] })} onError={() => {}} />))
  expect(host.querySelector('.ask-line .text')!.textContent).toBe('Which icon should the app use? Round leaf · Square note')
})
