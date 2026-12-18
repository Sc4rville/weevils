import fs from 'node:fs'
import path from 'node:path'
import type { Complexity } from './boss-policy.ts'
/** Private structural timings only. No prompts, outputs, tool arguments, account names or transcripts. */
export function bossTiming(dir: string, id: string, provider: 'claude' | 'codex', phase: 'prepared' | 'accepted' | 'first-draft-emitted' | 'recorded-end', detail: { complexity?: Complexity; inputAt?: number; contextMs?: number; sharedContextMs?:number; queueMs?: number; handoffMs?: number; settingsMs?: number } = {}) {
  try {
    const values: Record<string, number | string> = {}
    if (['ordinary', 'complex', 'deep'].includes(detail.complexity ?? '')) values.complexity = detail.complexity!
    for (const key of ['inputAt', 'contextMs', 'sharedContextMs', 'queueMs', 'handoffMs', 'settingsMs'] as const) if (Number.isFinite(detail[key]) && detail[key]! >= 0) values[key] = detail[key]!
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    fs.appendFileSync(path.join(dir, 'performance.jsonl'), JSON.stringify({ id, provider, phase, at: Date.now(), ...values }) + '\n', { mode: 0o600 })
  } catch { /* Measurement must not affect delivery. */ }
}
