/** Explicit permission for future quota interruptions only. Never an account or machine switch. */
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from './config.ts'
export interface QuotaContinuity { enabled: boolean; since: number }
const location = () => path.join(DATA_DIR, 'quota-continuity.json')
export function readQuotaContinuity(file = location()): QuotaContinuity {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (typeof v.enabled === 'boolean' && Number.isFinite(v.since) && v.since > 0) return { enabled: v.enabled, since: v.since }
  } catch { /* No explicit permission. */ }
  return { enabled: false, since: 0 }
}
export function setQuotaContinuity(enabled: boolean, now = Date.now(), file = location()): QuotaContinuity {
  const prev = readQuotaContinuity(file)
  const v = { enabled, since: enabled && prev.enabled ? prev.since : now }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(v) + '\n', { mode: 0o600 })
  fs.renameSync(tmp, file)
  return readQuotaContinuity(file)
}
