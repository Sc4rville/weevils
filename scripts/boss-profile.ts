// Usage: node scripts/boss-profile.ts --since ISO_DATE --claude DIR --codex FILE_OR_DIR
import fs from 'node:fs'
import path from 'node:path'
import { profileEvents, profileSummary, recordedEvents, type BossSample } from '../server/boss-profile.ts'
const args = process.argv.slice(2)
let since = 0
const samples: BossSample[] = []
function files(at: string): string[] {
  const st = fs.statSync(at)
  return st.isDirectory() ? fs.readdirSync(at).flatMap(name => files(path.join(at, name))) : at.endsWith('.jsonl') && st.mtimeMs >= since ? [at] : []
}
for (let i = 0; i < args.length; i += 2) {
  const flag = args[i], value = args[i + 1]
  if (flag === '--since') { since = Date.parse(value); if (!Number.isFinite(since)) throw new Error('Invalid date'); continue }
  if (!['--claude', '--codex'].includes(flag) || !value) throw new Error('Expected --since, --claude or --codex')
  const provider = flag === '--claude' ? 'claude' : 'codex'
  for (const file of files(value)) samples.push(...profileEvents(provider, recordedEvents(provider, fs.readFileSync(file, 'utf8')).filter(e => e.at >= since)))
}
console.log(JSON.stringify({ kind: 'passive-recorded', since, limits: ['First recorded text is not first useful streamed text.', 'Last recorded text is not completion unless an end event exists.', 'Input timestamps exclude earlier outbox and browser queue time.', 'Tool durations sum recorded intervals and can overlap.', 'No client display or inference-only timing is inferred.'], strata: profileSummary(samples) }, null, 2))
