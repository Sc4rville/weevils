import { afterEach, describe, expect, it, vi } from 'vitest'
import { devilMessages, devilSend, devilWorking } from './devil.ts'
import M from './i18n/devil.ts'

type Chat = { role: string; content: string }

/** A model behind an OpenAI-style streaming API: each call waits until the test finishes it with its answer. */
function model() {
  const calls: { messages: Chat[]; finish: (text: string) => void }[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
    let finish!: (text: string) => void
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        finish = (text) => {
          c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`))
          c.close()
        }
      },
    })
    calls.push({ messages: (JSON.parse(init.body) as { messages: Chat[] }).messages, finish })
    return new Response(body, { status: 200 })
  }))
  return calls
}

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5))
  expect(ok()).toBe(true)
}

const thread = (ids: string[]) => devilMessages().filter((m) => ids.some((id) => m.id.startsWith(id))).sort((a, b) => a.at - b.at).map((m) => [m.role, m.text])

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.DEVIL_API_URL
})

describe('devil mode — a message sent while the previous one is answered', () => {
  it('waits its turn: both answered, in the order sent, each once, neither refused', async () => {
    process.env.DEVIL_API_URL = 'http://model.test/v1'
    const calls = model()
    const bump = vi.fn()
    const first = await devilSend('first question?', [], bump)
    const second = await devilSend('second question?', [], bump)
    expect(devilWorking()).toBe(true)
    // The second line shows at once; its answer waits for the first.
    expect(devilMessages().some((m) => m.role === 'user' && m.text === 'second question?')).toBe(true)
    await until(() => calls.length === 1)
    await new Promise((r) => setTimeout(r, 20))
    expect(calls).toHaveLength(1)
    expect(devilMessages().some((m) => m.id === second.id)).toBe(false)
    calls[0].finish('Answer one.')
    await until(() => calls.length === 2)
    expect(devilWorking()).toBe(true)
    // The second goes out with the first answer in its context.
    expect(calls[1].messages.slice(-3)).toEqual([{ role: 'user', content: 'first question?' }, { role: 'assistant', content: 'Answer one.' }, { role: 'user', content: 'second question?' }])
    calls[1].finish('Answer two.')
    await until(() => !devilWorking())
    const ids = [first.id, second.id].map((id) => id.split('-').slice(0, 2).join('-'))
    expect(thread(ids)).toEqual([['user', 'first question?'], ['assistant', 'Answer one.'], ['user', 'second question?'], ['assistant', 'Answer two.']])
    expect(devilMessages().find((m) => m.id === first.id)!.text).toBe('Answer one.')
    expect(devilMessages().find((m) => m.id === second.id)!.text).toBe('Answer two.')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('with no model set up, each message still gets its own line in the thread, in order', async () => {
    const a = await devilSend('one', [], () => undefined)
    const b = await devilSend('two', [], () => undefined)
    await until(() => !devilWorking())
    const ids = [a.id, b.id].map((id) => id.split('-').slice(0, 2).join('-'))
    expect(thread(ids)).toEqual([['user', 'one'], ['assistant', M.en.notReady], ['user', 'two'], ['assistant', M.en.notReady]])
  })

  it('an empty message is still refused', async () => {
    await expect(devilSend('   ', [], () => undefined)).rejects.toThrow(M.en.empty)
  })
})
