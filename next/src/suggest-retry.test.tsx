// @vitest-environment happy-dom
// The box asks again when its first ask comes back empty (next/src/suggest.ts ASK_AGAIN).
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { Message } from '../../shared/api.ts'

const answers: unknown[] = []
const asked: string[] = []
vi.mock('../../src/api.ts', () => ({
  api: {
    mainSuggestions: (after: string) => { asked.push(after); return Promise.resolve(answers.shift() ?? { stale: true }) },
    mainSuggestionEvent: () => Promise.resolve(undefined),
    suggestionMode: () => Promise.resolve({ on: true, mode: 'auto' }),
  },
}))
const { useReplySuggestions, ASK_AGAIN } = await import('./suggest.ts')

const thread: Message[] = [{ id: 'u1', role: 'user', text: 'hi', at: 0 }, { id: 'a1', role: 'assistant', text: 'done', at: 1 }]
let shown: string[] | undefined
function Probe() {
  shown = useReplySuggestions(thread, false, true).suggest?.items
  return null
}
afterEach(() => vi.useRealTimers())

it('asks again after a stale answer, then shows what came back', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  answers.push({ stale: true }, { after: 'a1', items: [{ kind: 'next', text: 'Show me' }] })
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  expect(shown).toBeUndefined()
  await act(async () => { await vi.advanceTimersByTimeAsync(ASK_AGAIN[0]) })
  expect(asked).toEqual(['a1', 'a1'])
  expect(shown).toEqual(['Show me'])
  act(() => root.unmount())
})
