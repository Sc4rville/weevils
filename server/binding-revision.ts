// File identity only, never credential contents. Nanosecond revisions detect replacements across awaited work.
import fs from 'node:fs'
export function bindingFileRevision(file: string): string {
  try { const s=fs.statSync(file,{bigint:true});return `${s.dev}:${s.ino}:${s.mtimeNs}:${s.ctimeNs}:${s.size}` } catch { return '' }
}
