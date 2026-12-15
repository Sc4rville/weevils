// The connector's own log (DATA_DIR/connector.log): what a chat app called and what it got back, kept on disk.
//
// weevilsd's console goes nowhere on most installs (a service's output is dropped), so a connector line written there
// is lost: on 15 Dec a chat app's calls were refused for hours and nothing said which tool or why. Every call and every
// failure is written here, one line each, with the time. Never what a chat says: the tool, the shape of its arguments
// (names, lengths, counts) and the result's sentence, which names arguments, never their values.

import fs from 'node:fs'

/** The file grows to `max` bytes, then becomes `<file>.1` (the one before is dropped): two files at most. */
export function fileLog(file: string, o: { max?: number; echo?: (line: string) => void; now?: () => number } = {}): (line: string) => void {
  const max = o.max ?? 1 << 20
  const echo = o.echo ?? ((l: string) => console.error(l))
  return (line: string) => {
    echo(line)
    try {
      const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0
      if (size > max) fs.renameSync(file, `${file}.1`)
      fs.appendFileSync(file, `${new Date((o.now ?? Date.now)()).toISOString()} ${line.replace(/\n/g, '\n    ')}\n`, { mode: 0o600 })
    } catch {
      /* the console line stays */
    }
  }
}

/** The shape of a call's arguments, never their content: `conversation(14c) app=chatgpt offset=0 messages[12] final=true`. */
export function shapeOf(args: unknown): string {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return `(${args === null ? 'null' : Array.isArray(args) ? 'a list' : typeof args})` // i18n-ignore: log
  const out: string[] = []
  for (const [k, v] of Object.entries(args as Record<string, unknown>).slice(0, 30)) {
    const name = k.replace(/[^\w.-]/g, '?').slice(0, 40)
    if (v === null) out.push(`${name}=null`)
    else if (typeof v === 'string') out.push(k === 'app' || k === 'mode' || k === 'engine' ? `${name}=${v.replace(/[^\w.-]/g, '?').slice(0, 20)}` : `${name}(${v.length}c)`)
    else if (typeof v === 'number' || typeof v === 'boolean') out.push(`${name}=${v}`)
    else if (Array.isArray(v)) out.push(`${name}[${v.length}]${v.length && v[0] && typeof v[0] === 'object' ? `{${Object.keys(v[0]).slice(0, 6).join(',')}}` : ''}`)
    else out.push(`${name}{${Object.keys(v as object).slice(0, 6).join(',')}}`)
  }
  return out.join(' ') || '(none)' // i18n-ignore: log
}
