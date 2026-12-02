// A reply's quote (WhatsApp-like): the first words of the message it answers, on the reply, only when that says
// something the thread's order does not. The link itself is the server's (shared/api.ts Message.replyTo, read from the
// turn that wrote the reply); this file only decides where showing it adds information.
import type { Message, ReplyTo } from '../../shared/api.ts'
import { userCaption } from './format.ts'

export interface Quote {
  /** The message answered, as the thread has it (absent: out of the list, quoted only). */
  id?: string
  text: string
}

/**
 * The replies that show their quote: another message of yours came between the one it answers and it (or that one is
 * out of the list), or a reply to another message came in between; and it is not the next reply to the same message.
 */
export function quotedReplies(messages: readonly Message[]): Map<string, Quote> {
  const out = new Map<string, Quote>()
  const at = new Map<string, number>()
  messages.forEach((m, i) => { if (m.role === 'user') at.set(m.id, i) })
  let lastUser = -1
  let previous: string | undefined
  messages.forEach((m, i) => {
    if (m.role === 'user') {
      lastUser = i
      previous = undefined
      return
    }
    const r: ReplyTo | undefined = m.replyTo
    if (!r || m.role !== 'assistant') return
    const j = at.get(r.id)
    // Right under it: your last message, with no reply to another one in between.
    const follows = j !== undefined && j === lastUser && (previous === undefined || previous === r.id)
    if (!follows && r.id !== previous) {
      const text = j !== undefined ? userCaption(messages[j].text) : r.text ?? ''
      if (text.trim()) out.set(m.id, { ...(j !== undefined ? { id: r.id } : {}), text: text.replace(/\s+/g, ' ').trim() })
    }
    previous = r.id
  })
  return out
}

/** The words being written (weevboss's draft): quoted when your messages wait under the one it answers. */
export function draftQuote(messages: readonly Message[], to: ReplyTo | undefined, waiting: number): Quote | null {
  if (!to || waiting <= 0) return null
  const m = messages.find((x) => x.role === 'user' && x.id === to.id)
  const text = (m ? userCaption(m.text) : to.text ?? '').replace(/\s+/g, ' ').trim()
  return text ? { ...(m ? { id: m.id } : {}), text } : null
}
