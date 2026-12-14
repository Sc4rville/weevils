// weevils next — the data: only weevilsd's API (/api), like the main app. Nothing faked.
import { useFollowFetch } from '../../src/ui/newest.ts'
import { useLongWait } from '../../src/ui/loading.tsx'
import { forgetThreads } from '../../src/ui/thread-keep.ts'
import { noteOwnHosts } from '../../src/ui/own-hosts.ts'
import { whenDrawn } from '../../src/ui/on-screen.ts'
import { failureWords, reach } from '../../src/plain-failure.ts'
import { applyDraftEvent, syncSnapshot } from '../../src/ui/convo/drafts.ts'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Message, SessionDetail, Snapshot } from '../../shared/api.ts'

export async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await reach(url, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json', 'Idempotency-Key': crypto.randomUUID() } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(failureWords(data, res.status)), { status: res.status })
  return data as T
}

export type Auth = 'checking' | 'in' | 'out' | 'away'

/** How often a screen that can't reach weevils asks again (also on the browser's « online » and on coming back). */
export const AWAY_RETRY_MS = 5_000

/** Signed out only when weevils itself answers no (401, 403, any other refusal). No answer at all, or a server that
 *  is restarting (5xx, a proxy's 502), is not a sign-out: the person stays signed in and the app says the machine
 *  isn't answering, then retries by itself. */
export const authOfFailure = (e: unknown): 'out' | 'away' => {
  const status = (e as { status?: number } | null)?.status
  return !status || status >= 500 ? 'away' : 'out'
}

/** Sign-in: the usual login link with this host (#k=<code>), or the access code typed once. `linkFailed`: a login link
 *  was opened and weevils refused its code (an old link, a new code since); `retry`: ask again now (the away screen). */
export function useAuth(): [Auth, (code: string) => Promise<void>, () => void, { linkFailed: boolean; retry: () => void }] {
  const [auth, setAuth] = useState<Auth>('checking')
  const [linkFailed, setLinkFailed] = useState(false)
  // A login link opened while the machine was not answering: its code is tried again when it answers.
  const pendingCode = useRef<string | null>(null)
  const check = useCallback(() => {
    const code = pendingCode.current
    const first: Promise<boolean | 'away'> = code
      ? call('POST', '/api/login', { secret: code }).then(
          () => { pendingCode.current = null; return true },
          (e) => {
            if (authOfFailure(e) === 'away') return 'away'
            pendingCode.current = null
            setLinkFailed(true)
            return false
          })
      : Promise.resolve(false)
    void first
      .then((ok) => ok === 'away' ? 'away' : ok ? true : call<{ authed: boolean }>('GET', '/api/me').then((r) => r.authed, authOfFailure))
      .then((r) => setAuth(r === true ? 'in' : r === false ? 'out' : r))
  }, [])
  useEffect(() => {
    const m = /#k=([\w-]+)/.exec(location.hash)
    if (m) {
      history.replaceState(null, '', location.pathname)
      pendingCode.current = m[1]
    }
    check()
  }, [check])
  // Away: ask again every few seconds, and at once when the network or the app comes back.
  useEffect(() => {
    if (auth !== 'away') return
    const again = () => { if (document.visibilityState === 'visible') check() }
    const t = setInterval(again, AWAY_RETRY_MS)
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => { clearInterval(t); window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again) }
  }, [auth, check])
  const login = useCallback(async (code: string) => {
    await call('POST', '/api/login', { secret: code.trim() })
    setLinkFailed(false)
    setAuth('in')
  }, [])
  const logout = useCallback(() => { forgetThreads(); void call('POST', '/api/logout', {}).finally(() => setAuth('out')) }, [])
  return [auth, login, logout, { linkFailed, retry: check }]
}

/** How long the connection may be down before the app says it is reconnecting: a blink (a reconnect, a restart
 *  that takes a second) says nothing. */
export const OFFLINE_GRACE_MS = 3_000

/** The snapshot, kept live: the server's event stream says when its version moves, and we fetch it again. `offline`:
 *  the stream and the snapshot have both failed for a few seconds (the machine off, the network gone, a restart):
 *  the app says it is reconnecting and keeps showing what it had. */
export function useSnapshot(enabled: boolean): { snap: Snapshot | null; reload: () => void; offline: boolean } {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [lost, setLost] = useState(false)
  const have = useRef(0)
  const busy = useRef(false)
  const again = useRef(false)
  const wanted = useRef(0)
  const load = useCallback(() => {
    if (busy.current) return void (again.current = true)
    busy.current = true
    call<Snapshot>('GET', '/api/snapshot')
      .then((s) => { have.current = s.version; noteOwnHosts(s.config); syncSnapshot(s); setSnap(s); setLost(false) })
      // Only a missing answer is a lost connection; a refusal (signed out) is the sign-in's business.
      .catch((e) => { if (authOfFailure(e) === 'away') setLost(true) })
      .finally(() => {
        busy.current = false
        if (again.current) { again.current = false; load() }
      })
  }, [])
  const loadWanted = useCallback(() => { if (wanted.current > have.current) load() }, [load])
  useEffect(() => {
    if (!enabled) return
    let es: EventSource | null = null
    let reopen: ReturnType<typeof setTimeout> | undefined
    const open = () => {
      // d=1: the words being written come as deltas (src/ui/convo/drafts.ts), and their growth alone sends no version
      // (an older server ignores it and pings as before).
      es = new EventSource('/api/events?d=1')
      es.onopen = () => { setLost(false); whenDrawn(load) }
      es.onerror = () => {
        setLost(true)
        // A stream answered with an error (a proxy's 502 during a restart) is closed for good by the browser: open a
        // new one a little later. A dropped one retries by itself.
        if (es?.readyState === 2) { clearTimeout(reopen); reopen = setTimeout(() => { es?.close(); open() }, AWAY_RETRY_MS) }
      }
      // Fetched when the screen draws again: a window nobody sees fetches and renders nothing (src/ui/on-screen.ts).
      es.addEventListener('version', (e) => {
        wanted.current = Math.max(wanted.current, Number((e as MessageEvent).data))
        if (wanted.current > have.current) whenDrawn(loadWanted)
      })
      es.addEventListener('draft', (e) => { applyDraftEvent(String((e as MessageEvent).data)) })
    }
    open()
    // iOS drops the stream when the app goes to the background: reopen and refresh when it comes back.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (!es || es.readyState === 2) { es?.close(); open() }
      load()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    const poll = setInterval(() => document.visibilityState === 'visible' && whenDrawn(load), 30_000)
    return () => {
      es?.close()
      clearTimeout(reopen)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [enabled, load, loadWanted])
  const offline = useLongWait(enabled && lost, OFFLINE_GRACE_MS)
  return { snap, reload: load, offline }
}

/** One session's thread, fetched again each time the snapshot moves. */
export function useSession(id: string | null, version: number): { detail: SessionDetail | null; reload: () => void } {
  const [detail, setDetail] = useState<SessionDetail | null>(null)
  const [tick, setTick] = useState(0)
  // One fetch at a time, once more if the snapshot moved meanwhile; every answer is shown (src/ui/newest.ts).
  useFollowFetch(id ?? '', `${version}:${tick}`, () => call<SessionDetail>('GET', `/api/sessions/${encodeURIComponent(id ?? '')}`), setDetail, undefined, !!id)
  useEffect(() => setDetail(null), [id])
  return { detail, reload: () => setTick((t) => t + 1) }
}

/** What a thread shows: what people said, without the machinery (tool steps, coordination between agents). */
export const visible = (m: Message) => !m.coordination && m.role !== 'event' && m.text.trim() !== ''
