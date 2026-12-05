import { expect, it } from 'vitest'
import { readCodexConfirmation } from './codex-confirm.ts'

// What Codex 0.x prints (2026-12-05, a fresh container whose auth.json held an old login): exit 0, no answer, 401s.
const REFUSED = 'warning: Falling back from WebSockets to HTTPS transport. unexpected status 401 Unauthorized: Missing bearer or basic authentication in header\nERROR: Reconnecting... 1/5\nERROR: unexpected status 401 Unauthorized: Missing bearer or basic authentication in header'

it('a first turn of Codex: answered, refused for its login, or no answer either way', () => {
  expect(readCodexConfirmation('OK\n', '', 0).v).toBe('ok')
  expect(readCodexConfirmation('', REFUSED, 0).v).toBe('refused')
  expect(readCodexConfirmation('', 'ERROR: stream disconnected before completion', 1).v).toBe('unsure')
  expect(readCodexConfirmation('', '', null).v).toBe('unsure')
  // A usage limit is ChatGPT's answer to an accepted login.
  expect(readCodexConfirmation('', "ERROR: You've hit your usage limit. Try again in 2 hours.", 1).v).toBe('ok')
})
