// A side talk's topic (next's « about … » beside its name): what it is about, in a few words, written by the same
// cheap naming call as the sessions' titles (titles.ts llmTitles) and kept by the same rule: micro-steps never rename
// it, only a real switch of subject does (stableTitle). Asked once the talk has something to name (the words it was
// opened on, or its first message), then again only after a few more turns: never on every message.
import { llmTitles, stableTitle } from './titles.ts'

export interface Topical {
  id: string
  /** Beside a session rather than weevboss. */
  session?: string
  quote?: string
  where?: string
  turns: { who: 'you' | 'boss'; text: string; kind?: string }[]
  topic?: string
  /** How many turns the talk had when its topic was last asked. */
  topicTurns?: number
}

/** Turns between two askings: two exchanges. */
export const TOPIC_EVERY = 4
const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/** Is it time to (re)name it? First as soon as there is something to name, then every few turns. */
export function needsTopic(t: Topical): boolean {
  const said = t.turns.filter((x) => !x.kind)
  if (!t.topic) return !!t.quote || said.some((x) => x.who === 'you')
  return said.length >= (t.topicTurns ?? 0) + TOPIC_EVERY
}

/** Its topic now: the previous one unless the subject clearly changed. Null when the naming call fails (kept as it was). */
export async function nextTopic(t: Topical, workdir: string): Promise<{ topic: string; topicTurns: number } | null> {
  const said = t.turns.filter((x) => !x.kind)
  const first = t.quote ?? said.find((x) => x.who === 'you')?.text ?? ''
  try {
    const [r] = await llmTitles([{
      id: t.id, tool: t.session ? 'session side talk' : 'weevboss side talk', where: t.where ?? (t.session ? 'session' : 'weevboss'), previousTitle: t.topic,
      debut: clip(t.quote ? `« ${first} »` : first, 600),
      recents: said.slice(-6).map((x) => `${x.who === 'you' ? 'user' : t.session ? 'agent' : 'weevboss'}: ${clip(x.text, 300)}`),
    }], workdir)
    if (!r?.title) return null
    return { topic: stableTitle(t.topic, r.title, r.topicChanged), topicTurns: said.length }
  } catch {
    return null
  }
}
