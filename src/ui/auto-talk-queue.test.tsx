// @vitest-environment happy-dom
// Talking a task over: a question sent while the previous one is answered is never refused. Both are on their way at
// once, each with its own stand-in in the order sent, each gone when its own reply lands.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Optimizer, OptimizerTalkReply } from '../../shared/api'
import { useTalks, type Talks } from './auto-talk'

const replies = vi.hoisted(() => [] as { text: string; done: (r: OptimizerTalkReply) => void }[])
const api = vi.hoisted(() => ({
  talkOptimizer: vi.fn((_id: string, text: string) => new Promise<OptimizerTalkReply>((done) => replies.push({ text, done }))),
  acceptOptimizer: vi.fn(async () => ({})),
  refuseOptimizer: vi.fn(async () => ({})),
}))
vi.mock('../api', () => ({ api, ApiError: class extends Error {} }))
vi.mock('./app-context', () => ({ useApp: () => ({ refresh: () => {} }) }))

let current: Talks, root: Root, host: HTMLDivElement
function Probe({ items }: { items: Optimizer[] }) {
  current = useTalks(items)
  return null
}
const task: Optimizer = { id: 'o', title: 'Tests', why: '', repo: null, kind: 'tests', heavy: false, state: 'proposed', createdAt: 1, rev: 0, talk: [] }
const line = (who: 'user' | 'auto', text: string, at: number) => ({ who, text, at })

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  replies.length = 0
  vi.clearAllMocks()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<Probe items={[task]} />))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

it('two questions back to back: both sent, both shown in order, each removed when its own reply lands', async () => {
  let first!: Promise<boolean>, second!: Promise<boolean>
  await act(async () => {
    first = current.send('o', 'only the e2e tests')
    second = current.send('o', 'and at night')
  })
  expect(api.talkOptimizer.mock.calls.map((c) => c[1])).toEqual(['only the e2e tests', 'and at night'])
  expect(current.asking.get('o')!.map((q) => q.text)).toEqual(['only the e2e tests', 'and at night'])
  expect(current.busy.has('o')).toBe(true)
  // ✓ waits while a question is on its way.
  expect(current.answer(task, true)).toBe(false)
  const one = { ...task, rev: 1, talk: [line('user', 'only the e2e tests', 2), line('auto', 'Only the e2e tests now.', 3)] }
  await act(async () => replies[0].done({ reply: 'Only the e2e tests now.', item: one, changed: ['title'] }))
  expect(await first).toBe(true)
  expect(current.asking.get('o')!.map((q) => q.text)).toEqual(['and at night'])
  expect(current.busy.has('o')).toBe(true)
  const two = { ...one, talk: [...one.talk, line('user', 'and at night', 4), line('auto', 'Yes, at night.', 5)] }
  await act(async () => replies[1].done({ reply: 'Yes, at night.', item: two, changed: [] }))
  expect(await second).toBe(true)
  expect(current.asking.has('o')).toBe(false)
  expect(current.busy.has('o')).toBe(false)
  expect(current.item(task).talk!.map((l) => l.text)).toEqual(['only the e2e tests', 'Only the e2e tests now.', 'and at night', 'Yes, at night.'])
  expect(api.talkOptimizer).toHaveBeenCalledTimes(2)
})

it('two questions with the same words are two stand-ins, each removed by its own reply', async () => {
  await act(async () => {
    void current.send('o', 'again')
    void current.send('o', 'again')
  })
  const keys = current.asking.get('o')!.map((q) => q.key)
  expect(keys).toHaveLength(2)
  expect(new Set(keys).size).toBe(2)
  await act(async () => replies[0].done({ reply: 'Once.', changed: [] }))
  expect(current.asking.get('o')!.map((q) => q.key)).toEqual([keys[1]])
  await act(async () => replies[1].done({ reply: 'Twice.', changed: [] }))
  expect(current.asking.has('o')).toBe(false)
})
