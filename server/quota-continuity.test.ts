import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it, expect } from 'vitest'
import { readQuotaContinuity, setQuotaContinuity } from './quota-continuity.ts'
it('requires explicit persisted consent, reads it back and starts a fresh window after revocation', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quota-consent-'))
  const file = path.join(dir, 'policy.json')
  try {
    expect(readQuotaContinuity(file)).toEqual({ enabled: false, since: 0 })
    expect(setQuotaContinuity(true, 100, file)).toEqual({ enabled: true, since: 100 })
    expect(readQuotaContinuity(file)).toEqual({ enabled: true, since: 100 })
    expect(setQuotaContinuity(true, 200, file).since).toBe(100)
    setQuotaContinuity(false, 300, file)
    expect(setQuotaContinuity(true, 400, file).since).toBe(400)
    fs.writeFileSync(file, '{"enabled":true,"since":null}')
    expect(readQuotaContinuity(file).enabled).toBe(false)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
