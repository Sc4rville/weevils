// What the person reads when a call to weevils doesn't go through: a plain, calm sentence, never the browser's own
// words (« Failed to fetch », « Load failed », « NetworkError when attempting to fetch resource ») nor a bare HTTP
// status (« Bad Gateway », or nothing at all over HTTP/2). Reported 2026-12-05: « never feel blocked ».
import { tr } from './i18n'
import M from './i18n/app'

/** fetch, with a plain sentence when the machine can't be reached. An abort stays an abort; the error stays a
 *  TypeError (what the callers that retry on a network failure look for). */
export async function reach(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (e) {
    if ((e as Error)?.name === 'AbortError' || init?.signal?.aborted) throw e
    throw new TypeError(tr(M).unreachable)
  }
}

/** The server's own sentence when it gave one (it is written for the person), else a calm generic one. */
export const failureWords = (data: unknown, status: number): string => {
  const said = (data as { error?: unknown } | null)?.error
  return typeof said === 'string' && said.trim() ? said : tr(M).failed(status)
}
