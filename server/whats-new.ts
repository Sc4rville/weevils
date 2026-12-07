// « What's new » (docs/updates.md): never one card per update. At most one card every 7 days in « for you », written
// while the app is open (so a person back after a gap finds it on their next visit), merging everything that changed
// since the last card into 3 plain lines: the headlines (« ### … ») of docs/changelog.md dated after it, newest first.
// A fresh install starts from the changelog it came with: no card about what came before it. Nothing changed, no card.
import fs from 'node:fs'
import type { NewItem } from './foryou.ts'

export const EVERY_MS = 7 * 86_400_000
export const LINES = 3

export type Section = { date: string; headlines: string[] }
/** The newest changelog date a card (or the install) already covered, and when that card was written. */
export type WhatsNewState = { lastAt: number; through: string }

/** docs/changelog.md: « ## YYYY-MM-DD » sections, each with « ### headline » entries. */
export function parseChangelog(md: string): Section[] {
  const out: Section[] = []
  for (const line of md.split('\n')) {
    const day = /^## (\d{4}-\d{2}-\d{2})\s*$/.exec(line)
    if (day) { out.push({ date: day[1], headlines: [] }); continue }
    const h = /^### (.+?)\s*$/.exec(line)
    if (h && out.length) out.at(-1)!.headlines.push(h[1].replace(/[`*_]/g, ''))
  }
  return out.filter((s) => s.headlines.length)
}

/** What to do now: write a card (its lines, the date it covers through), start the baseline, or nothing. */
export function decide(sections: Section[], state: WhatsNewState | null, now: number): { card?: { lines: string[]; through: string; more: number }; state?: WhatsNewState } {
  const newest = sections.map((s) => s.date).sort().at(-1)
  if (!newest) return {}
  if (!state) return { state: { lastAt: now, through: newest } }
  if (now - state.lastAt < EVERY_MS) return {}
  const fresh = sections.filter((s) => s.date > state.through).sort((a, b) => b.date.localeCompare(a.date))
  if (!fresh.length) return {}
  const all = fresh.flatMap((s) => s.headlines)
  return { card: { lines: all.slice(0, LINES), through: newest, more: Math.max(0, all.length - LINES) }, state: { lastAt: now, through: newest } }
}

/** The producer weevilsd calls while the app looks at the stream: a card when one is due, else null. */
export function whatsNew(o: { changelog: string; file: string }) {
  return (now: number): NewItem | null => {
    let md = ''
    try { md = fs.readFileSync(o.changelog, 'utf8') } catch { return null }
    let state: WhatsNewState | null = null
    try {
      const j = JSON.parse(fs.readFileSync(o.file, 'utf8'))
      if (typeof j?.lastAt === 'number' && typeof j?.through === 'string') state = j
    } catch { /* first time */ }
    const d = decide(parseChangelog(md), state, now)
    if (d.state) {
      const tmp = `${o.file}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(d.state) + '\n', { mode: 0o600 })
      fs.renameSync(tmp, o.file)
    }
    if (!d.card) return null
    // The changelog is written in English; the stream gives a reader in another language its translation.
    return { id: `whats-new:${d.card.through}`, kind: 'boss', who: 'weevils', tone: 'neutral', title: 'What’s new in weevils', text: d.card.lines.join('\n'), lang: 'en' } // i18n-ignore: in the changelog's language, translated with it by the stream
  }
}
