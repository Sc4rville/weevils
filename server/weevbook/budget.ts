// The weevbook's disk budget (2026-11-30). A Mac filled up with two copies of every conversation, 42 GB, because
// nothing ever asked how big the weevbook was or how much room the disk had left. Now every write asks first:
//
//   - a cap on the weevbook itself, files and git history together: 2 GB, or WEEVILS_BOOK_MAX_MB. A weevbook already
//     bigger the first time it is measured (written before the cap) keeps 1 GB of room above that size, kept in the
//     state file, so an older install does not stop at once;
//   - room left on the disk that holds it: never below 2 GB, nor below 5 % of the disk.
//
// Past either, the writer and the import stop writing (nothing is lost: the provider's own files stay, and the
// weevbook reads on from where it stopped once there is room again) and DATA_DIR/weevbook-budget.json says why, for
// the app and for an agent looking into it. The weevbook's size is measured at most every few minutes (a walk of its
// folder); the bytes written since are counted in between.

import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'

export const MB = 1 << 20
export const DEFAULT_CAP = 2048 * MB
export const MIN_FREE = 2048 * MB
export const MIN_FREE_SHARE = 0.05

export interface BudgetState {
  ok: boolean
  /** Why writing stopped: the weevbook reached its cap, or the disk is nearly full. */
  reason?: 'cap' | 'disk'
  /** The weevbook's size, the cap, and what the disk has left (bytes). */
  size: number
  cap: number
  free: number
  /** The least room the disk must keep. */
  reserve: number
  at: number
}

/** Room an older weevbook keeps above the size it had when the cap first measured it. */
export const GRANDFATHER_ROOM = 1024 * MB

export interface BudgetOptions {
  /** The weevbook's folder (DATA_DIR/weevbook). */
  dir: string
  /** Where the state is written (DATA_DIR/weevbook-budget.json); none: not written. */
  file?: string
  /** The cap; none: WEEVILS_BOOK_MAX_MB, else the one kept in the state file, else 2 GB (or the size + 1 GB). */
  cap?: number
  env?: NodeJS.ProcessEnv
  /** How long a measured size is trusted (5 min). */
  measureMs?: number
  /** The disk's free and total bytes (tests). */
  disk?: (dir: string) => { free: number; total: number }
  now?: () => number
}

/** The cap the environment sets (WEEVILS_BOOK_MAX_MB); undefined when it sets none. */
export function capFromEnv(env: NodeJS.ProcessEnv = process.env): number | undefined {
  const mb = Number(env.WEEVILS_BOOK_MAX_MB)
  return Number.isFinite(mb) && mb > 0 ? Math.round(mb * MB) : undefined
}

/** Free and total bytes of the disk that holds `dir` (its nearest existing parent). */
export function diskOf(dir: string): { free: number; total: number } {
  let d = path.resolve(dir)
  while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d)
  const s = fs.statfsSync(d)
  return { free: s.bavail * s.bsize, total: s.blocks * s.bsize }
}

/** The bytes a folder takes on disk, every file under it (git's objects too). */
export async function sizeOf(dir: string): Promise<number> {
  let total = 0
  const walk = async (d: string): Promise<void> => {
    for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) await walk(p)
      else if (e.isFile()) total += (await fsp.stat(p).catch(() => null))?.size ?? 0
    }
  }
  await walk(dir)
  return total
}

/** Pure (tested): whether writing may go on, from the weevbook's size and the disk's room. */
export function verdict(size: number, cap: number, disk: { free: number; total: number }, at: number): BudgetState {
  const reserve = Math.max(MIN_FREE, Math.round(disk.total * MIN_FREE_SHARE))
  const base = { size, cap, free: disk.free, reserve, at }
  if (disk.free < reserve) return { ok: false, reason: 'disk', ...base } // i18n-ignore: identifier
  if (size >= cap) return { ok: false, reason: 'cap', ...base } // i18n-ignore: identifier
  return { ok: true, ...base }
}

export class Budget {
  private o: BudgetOptions
  private measured = -1
  private measuredAt = 0
  private since = 0
  private last: string | null = null
  private cap: number | undefined

  constructor(o: BudgetOptions) {
    this.o = o
    this.cap = o.cap ?? capFromEnv(o.env)
    if (o.file) {
      try {
        const kept = JSON.parse(fs.readFileSync(o.file, 'utf8')) as Partial<BudgetState>
        if (this.cap === undefined && typeof kept.cap === 'number' && kept.cap > 0) this.cap = kept.cap
        // The same verdict as the one written: the file stays as it is (a second import writes nothing).
        this.last = `${kept.ok}:${kept.reason ?? ''}:${kept.cap}`
      } catch {
        /* never measured here */
      }
    }
  }

  /** Bytes just written: counted until the next measure. */
  grew(bytes: number) {
    this.since += Math.max(0, bytes)
  }

  /** Whether the next write may happen. Writes the state file when the verdict changes. */
  async check(): Promise<BudgetState> {
    const now = (this.o.now ?? Date.now)()
    if (this.measured < 0 || now - this.measuredAt >= (this.o.measureMs ?? 5 * 60_000)) {
      this.measured = await sizeOf(this.o.dir)
      this.measuredAt = now
      this.since = 0
      // The first measure decides the cap once: 2 GB, or room above an older, bigger weevbook.
      if (this.cap === undefined) this.cap = Math.max(DEFAULT_CAP, this.measured + GRANDFATHER_ROOM)
    }
    let disk: { free: number; total: number }
    try {
      disk = (this.o.disk ?? diskOf)(this.o.dir)
    } catch {
      disk = { free: Number.MAX_SAFE_INTEGER, total: 0 } // a disk that can't be read: only the cap counts
    }
    const v = verdict(this.measured + this.since, this.cap ?? DEFAULT_CAP, disk, now)
    const key = `${v.ok}:${v.reason ?? ''}:${v.cap}`
    if (this.o.file && key !== this.last) {
      this.last = key
      try {
        fs.writeFileSync(this.o.file, JSON.stringify(v))
      } catch {
        /* a full disk may refuse even this: the verdict stands */
      }
    }
    return v
  }
}

/** DATA_DIR/weevbook-budget.json */
export const budgetFile = (dataDir: string) => path.join(dataDir, 'weevbook-budget.json')

/** The last verdict written on this machine; null when none (nothing ever stopped, or never measured). */
export function readBudget(dataDir: string): BudgetState | null {
  try {
    const v = JSON.parse(fs.readFileSync(budgetFile(dataDir), 'utf8')) as BudgetState
    return typeof v.ok === 'boolean' ? v : null
  } catch {
    return null
  }
}
