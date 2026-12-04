// What weevilsd starts to keep the person's conversations (index.ts), consent first (consent.ts): until they said yes
// in the app, nothing runs, nothing is written in DATA_DIR and nothing is logged; on their yes, the writer follows
// exactly the conversations they chose (and the new ones), and the first import takes those of the past, once. Kept
// here, apart from index.ts, so the tests start the very same thing (keep.test.ts).

import { startFirstBackfill, startImport } from './backfill.ts'
import { allows, whenConsented, type Consent, type Conv } from './consent.ts'
import type { Provider } from './journal.ts'
import { startWeevbookWriter, type WriterOptions } from './writer.ts'

export interface KeepOptions extends Omit<WriterOptions, 'sources'> {
  dataDir: string
  claudeDir: string
  /** The conversations the app reads now (TranscriptStore): the writer takes those the answer allows. */
  conversations: () => (Conv & { provider: Provider })[]
  /** This machine kept them before the question existed: a vault set up here, or a hub. */
  kept: () => 'vault' | 'hub' | null
  pollMs?: number
  /** The first import (backfill.ts startFirstBackfill); the tests run it in-process. */
  firstImport?: (o: { dataDir: string; claudeDir: string; codexDir: string; log: (line: string) => void }) => unknown
  /** One more import when the answer widens to everything (backfill.ts startImport). */
  moreImport?: (o: { dataDir: string; args: string[]; log: (line: string) => void }) => unknown
}

export function keepOnConsent(o: KeepOptions) {
  const log = o.log ?? ((l: string) => console.error(l))
  let allowed = allows(null)
  let writer: ReturnType<typeof startWeevbookWriter> | null = null
  const what = (c: Consent) => (c.mode === 'all' ? 'every conversation' : c.mode === 'since' ? `the conversations since ${new Date(c.since ?? 0).toISOString().slice(0, 10)}` : `${c.picked?.length ?? 0} chosen conversations`)
  const gate = whenConsented(
    { dataDir: o.dataDir, kept: o.kept, pollMs: o.pollMs },
    (c) => {
      allowed = allows(c)
      const { conversations: _c, kept: _k, pollMs: _p, firstImport: _f, moreImport: _m, dataDir: _d, claudeDir: _cd, ...w } = o
      writer = startWeevbookWriter({ ...w, sources: () => o.conversations().filter((t) => allowed(t)).map((t) => ({ file: t.file, provider: t.provider })) })
      log(`[weevbook] keeping ${what(c)} (and new ones)`)
      ;(o.firstImport ?? startFirstBackfill)({ dataDir: o.dataDir, claudeDir: o.claudeDir, codexDir: o.codexDir, log })
    },
    // Widened later (everything): the writer follows at once; what the first import left out comes with one more.
    (c) => {
      allowed = allows(c)
      log(`[weevbook] keeping ${what(c)} now`)
      void (o.moreImport ?? startImport)({ dataDir: o.dataDir, args: ['--all'], log })
    },
  )
  return {
    /** The writer, once the person said yes (null before). */
    writer: () => writer,
    stop() {
      gate.stop()
      writer?.stop()
    },
  }
}
