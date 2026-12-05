// A call that doesn't go through reads as a calm sentence, never the browser's « Failed to fetch » nor a bare HTTP
// status (2026-12-05, « never feel blocked »).
import { afterEach, expect, it, vi } from 'vitest'
import { setLang } from './i18n'
import { failureWords, reach } from './plain-failure'

afterEach(() => {
  vi.unstubAllGlobals()
  setLang(null)
})

it('a machine out of reach: a plain sentence, still a TypeError for the callers that retry', async () => {
  setLang('en')
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
  const e = await reach('/api/x').catch((x) => x)
  expect(e).toBeInstanceOf(TypeError)
  expect(e.message).toBe('your machine isn’t answering right now, try again in a few seconds')
  expect(e.message).not.toMatch(/fetch|network|load failed/i)
})

it('an abort stays an abort', async () => {
  const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
  vi.stubGlobal('fetch', async () => { throw abort })
  await expect(reach('/api/x')).rejects.toBe(abort)
})

it('the server’s own sentence when it gave one, else a calm one, never « Bad Gateway » or an empty line', () => {
  setLang('fr')
  expect(failureWords({ error: 'Cette session est déjà fermée.' }, 409)).toBe('Cette session est déjà fermée.')
  expect(failureWords({}, 502)).toBe('pas passé, réessaie')
  expect(failureWords(null, 500)).toBe('pas passé, réessaie')
  expect(failureWords({ error: '' }, 500)).toBe('pas passé, réessaie')
})
