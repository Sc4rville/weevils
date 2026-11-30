import { beforeEach, describe, expect, it, vi } from 'vitest'

const titles = vi.hoisted(() => vi.fn())
vi.mock('./titles.ts', async (real) => ({ ...(await real<typeof import('./titles.ts')>()), llmTitles: titles }))
const { needsTopic, nextTopic, TOPIC_EVERY } = await import('./side-talk-topic.ts')

const you = (text: string) => ({ who: 'you' as const, text })
const boss = (text: string) => ({ who: 'boss' as const, text })

describe('side talk topic', () => {
  beforeEach(() => titles.mockReset())
  it('asks once there is something to name, then only every few turns', () => {
    expect(needsTopic({ id: 'a', turns: [] })).toBe(false)
    expect(needsTopic({ id: 'a', quote: 'the landing hand', turns: [] })).toBe(true)
    expect(needsTopic({ id: 'a', turns: [you('why is it slow?')] })).toBe(true)
    const named = { id: 'a', topic: 'Landing page speed', topicTurns: 2, turns: [you('a'), boss('b'), you('c')] }
    expect(needsTopic(named)).toBe(false)
    expect(needsTopic({ ...named, turns: Array.from({ length: 2 + TOPIC_EVERY }, (_, i) => (i % 2 ? boss('x') : you('y'))) })).toBe(true)
  })
  it('keeps the old topic unless the subject clearly changed', async () => {
    const talk = { id: 'a', topic: 'Landing page speed', turns: [you('a'), boss('b'), you('c'), boss('d')] }
    titles.mockResolvedValueOnce([{ id: 'a', title: 'Checking the hero image', now: '', topicChanged: false }])
    expect(await nextTopic(talk, '/tmp/x')).toEqual({ topic: 'Landing page speed', topicTurns: 4 })
    titles.mockResolvedValueOnce([{ id: 'a', title: 'Pricing for teams', now: '', topicChanged: true }])
    expect(await nextTopic(talk, '/tmp/x')).toEqual({ topic: 'Pricing for teams', topicTurns: 4 })
    titles.mockRejectedValueOnce(new Error('down'))
    expect(await nextTopic(talk, '/tmp/x')).toBeNull()
  })
  it('names a new talk from the words it was opened on', async () => {
    titles.mockResolvedValueOnce([{ id: 'b', title: 'The landing hand', now: '', topicChanged: false }])
    expect(await nextTopic({ id: 'b', quote: 'the hand on the landing', turns: [] }, '/tmp/x')).toEqual({ topic: 'The landing hand', topicTurns: 0 })
    expect(titles.mock.calls[0][0][0].debut).toContain('the hand on the landing')
  })
})
