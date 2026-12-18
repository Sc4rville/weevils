// What counts as a result, where it stands, and the ```results block weevboss writes (shared/results.ts).
import { expect, it } from 'vitest'
import type { ForYouItem } from './foryou.ts'
import { digestOrder, isResult, parseResultsBlock, resultState, unseenResults, RESULT_WINDOW_MS } from './results.ts'

const item = (over: Partial<ForYouItem>): ForYouItem => ({ id: 'x', kind: 'session', tone: 'result', at: 1, who: 'session', text: '', ...over })

it('results are the work that came back: a session report, a picture, a post, a proposal, a milestone; never a mail, a talk, a tip', () => {
  for (const kind of ['session', 'media', 'boss', 'proposals', 'milestone'] as const) expect(isResult(item({ kind }))).toBe(true)
  for (const kind of ['mail', 'talk', 'improve', 'stat', 'insight', 'alert'] as const) expect(isResult(item({ kind }))).toBe(false)
  // The auto band's live offers are not work that came back.
  expect(isResult(item({ kind: 'proposals', live: true }))).toBe(false)
})

it('where a result stands: a question or a choice waits on the person, a cut or a session at work is not finished, the rest is done', () => {
  expect(resultState(item({}))).toBe('done')
  expect(resultState(item({ tone: 'question' }))).toBe('waiting')
  expect(resultState(item({ kind: 'boss', tone: 'neutral', actions: [{ id: 'a', label: 'Merge' }] }))).toBe('waiting')
  expect(resultState(item({ decisions: [{ id: 'd', question: 'Which?', kind: 'one', options: [] } as never] }))).toBe('waiting')
  expect(resultState(item({ tone: 'alert' }))).toBe('unfinished')
  expect(resultState(item({}), true)).toBe('unfinished')
})

it('unseen results, newest first; seen ones and old news stay out', () => {
  const now = 10 * RESULT_WINDOW_MS
  const list = [item({ id: 'a', at: now - 5 }), item({ id: 'b', at: now - 1 }), item({ id: 'c', at: now - 2, seen: true }), item({ id: 'd', at: now - RESULT_WINDOW_MS - 1 }), item({ id: 'e', kind: 'mail', at: now })]
  expect(unseenResults(list, now).map((i) => i.id)).toEqual(['b', 'a'])
})

it('a ```results block: one id per line, an optional title after a bar, bullets and repeats forgiven, junk left out', () => {
  expect(parseResultsBlock('s:abc\n- b:12 | Tonight’s report\n\n# note\ns:abc\nnot an id at all!\n• v:9')).toEqual([{ id: 's:abc' }, { id: 'b:12', title: 'Tonight’s report' }, { id: 'v:9' }])
})

it('a digest reads what waits on the person first, then what is done, then what is not finished', () => {
  const rows = [{ id: 1, state: 'done' as const, at: 5 }, { id: 2, state: 'unfinished' as const, at: 9 }, { id: 3, state: 'waiting' as const, at: 1 }, { id: 4, state: 'done' as const, at: 7 }]
  expect(digestOrder(rows).map((r) => r.id)).toEqual([3, 4, 1, 2])
})
it('preview and uncertain installation results do not become done in the digest', () => {
 for (const fixStatus of ['preview','preparing','unknown'] as const) expect(resultState(item({fixStatus}))).toBe('unfinished')
 expect(resultState(item({fixStatus:'running'}))).toBe('done')
})
