// A conversation's thread as a page shows it (pages.tsx SessionPage, calm.tsx): never blank while its history exists.
// Asked 2026-12-02 from a computer (« pk la conv a sauté wtf »): on a weevils answering in 10 to 16 s, a conversation
// opened, and opened again after each reload, on its title and « done » alone, the history blank until its first
// answer came back; a load that failed left it blank for good, without a word, and one that never settled kept it so.
// Now:
// - the last thread each conversation showed is kept on this device (memory, and localStorage across a reload), and a
//   conversation opens on it at once; the fresh one replaces it as soon as it comes back;
// - a load that fails or takes longer than THREAD_TIMEOUT_MS keeps what is shown, says so in one short line, and is
//   tried again on its own (RETRY_MS), without waiting for the snapshot to move;
// - an empty answer for a conversation this device saw with messages never wipes them.
import { useEffect, useState } from 'react'
import type { SessionDetail } from '../../shared/api.ts'
import { api } from '../api'
import { useFollowFetch } from './newest.ts'
import { keepThread, keptThread } from './thread-keep'

/** A load still unanswered after this long counts as failed (its late answer is dropped, the next try takes over). */
export const THREAD_TIMEOUT_MS = 30_000
/** Waits before each new try after a failure, the last one repeated. */
export const RETRY_MS = [2_000, 5_000, 10_000, 20_000]

/** p, or a failure once ms have passed without an answer. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { timeout: true })), ms)
    p.then(
      (v) => { clearTimeout(t); resolve(v) },
      (e) => { clearTimeout(t); reject(e) },
    )
  })
}

export interface ThreadState {
  /** The freshest thread known: the server's, else the one this device kept (null: nothing yet). */
  detail: SessionDetail | null
  /** The server answered at least once since it was opened. */
  fresh: boolean
  /** The last load failed (or took too long): what shows may be behind, a new try is on its way. */
  failed: boolean
  /** The last failure was weevils itself saying it has no such conversation (404), not a network miss. */
  notFound?: boolean
}

/** One conversation's thread, followed each time `moved` changes (one load at a time, newest.ts), tried again on its
 *  own after a failure. onLoaded: each answer from the server. */
export function useThread(id: string, moved: unknown, onLoaded?: (d: SessionDetail) => void, enabled = true): ThreadState {
  const [state, setState] = useState<ThreadState & { id: string; fails: number }>(() => ({ id, detail: keptThread(id), fresh: false, failed: false, fails: 0 }))
  const [retry, setRetry] = useState(0)
  // Another conversation in the same page: start from what this device kept for it.
  const mine = state.id === id ? state : { id, detail: keptThread(id), fresh: false, failed: false, fails: 0 }
  useEffect(() => {
    if (state.id !== id) setState({ id, detail: keptThread(id), fresh: false, failed: false, fails: 0 })
  }, [id, state.id])
  useFollowFetch(id, `${String(moved)}:${retry}`, () => withTimeout(api.session(id), THREAD_TIMEOUT_MS), (d) => {
    const kept = keptThread(d.session.id) ?? keptThread(id)
    keepThread(d)
    const shown = d.messages?.length || !kept ? d : { ...d, messages: kept.messages }
    setState({ id, detail: shown, fresh: true, failed: false, fails: 0 })
    onLoaded?.(d)
  }, (e) => setState((s) => (s.id === id ? { ...s, failed: true, fails: s.fails + 1, notFound: (e as { status?: number }).status === 404 } : s)), enabled)
  // After a failure, a new try on its own: the snapshot may not move for a long time (an idle weevils).
  useEffect(() => {
    if (!enabled || !mine.fails) return
    const t = setTimeout(() => setRetry((r) => r + 1), RETRY_MS[Math.min(mine.fails, RETRY_MS.length) - 1])
    return () => clearTimeout(t)
  }, [mine.fails, enabled])
  return { detail: mine.detail, fresh: mine.fresh, failed: mine.failed, notFound: mine.failed && !!mine.notFound }
}
