// A session's last words end on a « ? » or a request: is it a real question for the human? Only then does it show the
// question mark and a « reply » card, reworded as one clear sentence. Haiku decides; when in doubt (or unreachable): no.

import { ASK_MAX, cleanAsk, clip } from '../shared/asks.ts'
import { haiku } from './fast.ts'
import { readerLang, user, withLang } from './i18n.ts'
import M from './i18n/asks.ts'

export interface AskInput {
  session: string
  where: string
  /** The end of the agent's last message. */
  message: string
  /** The sentence the local detector took for a question. */
  said: string
}

/**
 * The question reworded as one short sentence in the language the person reads weevils in, or null: not a real
 * question for the human. Throws when Haiku is unreachable.
 */
export async function judgeAsk(i: AskInput): Promise<string | null> {
  const l = readerLang()
  const out = await haiku(withLang(l, () => M[l].prompt(user(), i.session, i.where, i.message.slice(-1500))), 45_000)
  const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)) as { real?: unknown; question?: unknown }
  const q = typeof j.question === 'string' ? cleanAsk(j.question) : ''
  return j.real === true && q ? clip(q, ASK_MAX) : null
}
