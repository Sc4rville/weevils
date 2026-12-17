// The monthly money cap: what weevils may spend beyond the plans (fast mode, GPU pods, extra usage), in dollars. Only
// the person sets it, from the app (POST /api/money-cap); it starts at 0. The spend is counted here every few minutes
// from index.ts's paidSince, and a new month starts at 0. Read by mux.ts (WEEVILS_MONEY_LEFT, fast mode off at 0) and
// core.ts (/fast). Kept in DATA_DIR/money-cap.json; the cap and the month's spend saved by the older Tempo files
// (tempo.json, tempo-state.json) are taken over once.

import fs from 'node:fs'
import path from 'node:path'
import { MONEY_CAP_DEFAULT } from '../shared/models.ts'

interface Saved {
  capUsd: number
  /** Money spent beyond the plans this month (UTC month), and up to when it was counted. */
  month: string
  usd: number
  at: number
}

const monthOf = (t: number) => new Date(t).toISOString().slice(0, 7)
const readJson = (file: string): any => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

export class MoneyCap {
  private file: string
  private s: Saved
  private paidSince?: (since: number, now: number) => Promise<number> | number
  constructor(dir: string, paidSince?: (since: number, now: number) => Promise<number> | number) {
    this.file = path.join(dir, 'money-cap.json')
    this.paidSince = paidSince
    this.s = { capUsd: MONEY_CAP_DEFAULT, month: '', usd: 0, at: 0 }
    const saved = readJson(this.file)
    if (saved && typeof saved === 'object') {
      this.s = { ...this.s, ...saved }
      return
    }
    // Taken over from Tempo's files, once.
    const old = readJson(path.join(dir, 'tempo.json'))
    const oldState = readJson(path.join(dir, 'tempo-state.json'))
    if (Number.isFinite(old?.moneyCapUsd) && old.moneyCapUsd >= 0) this.s.capUsd = old.moneyCapUsd
    const m = oldState?.money
    if (m && typeof m.month === 'string' && Number.isFinite(m.usd)) this.s = { ...this.s, month: m.month, usd: m.usd, at: Number(m.at) || 0 }
    if (old || oldState) this.save()
  }

  private save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const tmp = `${this.file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.s), { mode: 0o600 })
      fs.renameSync(tmp, this.file)
    } catch {
      /* read-only disk: holds until the restart */
    }
  }

  /** What was spent since the last count, added; a new month starts at 0. */
  async tick(now = Date.now()) {
    const month = monthOf(now)
    if (this.s.month !== month) this.s = { ...this.s, month, usd: 0, at: Math.max(this.s.at, Date.parse(`${month}-01T00:00:00Z`)) }
    if (!this.paidSince) return
    const since = this.s.at || now
    try {
      const usd = await this.paidSince(since, now)
      if (Number.isFinite(usd) && usd > 0) this.s.usd += usd
      this.s.at = now
      this.save()
    } catch {
      /* counted again at the next tick */
    }
  }

  get capUsd() {
    return this.s.capUsd
  }
  setCap(usd: number) {
    this.s.capUsd = Math.max(0, Math.round(usd * 100) / 100)
    this.save()
    return this.view()
  }
  /** Dollars spent beyond the plans this month. */
  spent(now = Date.now()): number {
    return this.s.month === monthOf(now) ? this.s.usd : 0
  }
  /** Dollars left this month under the person's cap (0: nothing paid may start). */
  left(now = Date.now()): number {
    return Math.max(0, this.s.capUsd - this.spent(now))
  }
  view(now = Date.now()) {
    return { capUsd: this.s.capUsd, spentUsd: Math.round(this.spent(now) * 100) / 100 }
  }
}
