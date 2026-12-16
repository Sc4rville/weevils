// Bounded disk diagnostics for the connector. Never store message bodies, authentication credentials or addresses.
import fs from 'node:fs'
import path from 'node:path'
import type { ConnectorHttpOptions } from './http.ts'

type Trace = NonNullable<ConnectorHttpOptions['trace']>

export function connectorTrace(file: string, maxBytes = 256 * 1024): Trace {
  return event => {
    // The request handler also isolates failures here from the actual response.
    if (event.status === 429) return // no disk writes for repeated rate-limited requests
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    const row = JSON.stringify({
      at: new Date().toISOString(), method: event.method, tool: event.tool, era: event.era,
      status: event.status, code: event.code, toolError: event.toolError, bytes: event.bytes, elapsedMs: event.elapsedMs,
    }) + '\n'
    if (fs.existsSync(file)) {
      fs.chmodSync(file, 0o600)
      if (fs.statSync(file).size + Buffer.byteLength(row) > maxBytes) fs.renameSync(file, file + '.previous')
    }
    fs.appendFileSync(file, row, { mode: 0o600 })
  }
}
