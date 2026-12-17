// Reply suggestions in weevboss's box (server/reply-suggestions.ts, docs/product/reply-suggestions.md). Once weevboss's
// reply is the last word and nothing is under way, the box asks the server for what the person could send next; they
// show inside the empty box (src/ui/bits.tsx Composer `suggest`). A newer message, a turn starting or another reply
// drops them, and the request on its way is cancelled. Off on this install, failed or late: nothing shows, nothing said.
//
// What the person does with them goes back to the server, once per reply: shown; picked (which one); then, with the
// message really sent, sent as is, reworded, or their own words instead. A suggestion left alone is not a refusal:
// nothing is written for it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Message } from '../../shared/api.ts'
import { api } from '../../src/api.ts'

interface Got { after: string; variant?: string; items: string[] }

/** The reply suggestions are for: the thread's last word, when it is a reply of weevboss's. */
export function replyToSuggestFor(messages: readonly Message[] | null | undefined): string | null {
  if (!messages) return null
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.role !== 'user' && m.role !== 'assistant') continue
    return m.role === 'assistant' && !m.notice && !m.stopped && m.text.trim() ? m.id : null
  }
  return null
}

/** What the box sent, against what was picked from the suggestions. */
export function sentKind(picked: string | null, sent: string): 'sent' | 'reworded' | 'free' {
  if (picked === null) return 'free'
  return sent.trim() === picked.trim() ? 'sent' : 'reworded'
}

/** After this long « off », ask again: the setting may have been turned on meanwhile. */
const OFF_FOR = 10 * 60_000
let offUntil = 0
/** Waits before asking again when nothing came back (the server pauses a minute after a failed write). */
export const ASK_AGAIN = [3_000, 15_000, 65_000]

export function useReplySuggestions(messages: readonly Message[] | null | undefined, busy: boolean, on: boolean) {
  const target = on && !busy ? replyToSuggestFor(messages) : null
  const [got, setGot] = useState<Got | null>(null)
  useEffect(() => {
    if (!target || Date.now() < offUntil) return
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    // Nothing back yet (the server still saw the turn under way, the model failed, the network blinked): ask again a
    // few times while this reply is still the last word. The server keeps what it wrote, so a late ask costs nothing.
    const ask = (n: number) => {
      api
        .mainSuggestions(target, ctl.signal)
        .then((r) => {
          if (r.off) offUntil = Date.now() + OFF_FOR
          if (ctl.signal.aborted || r.off) return
          if (r.items?.length && r.after === target) return setGot({ after: target, variant: r.variant, items: r.items.map((x) => x.text).filter(Boolean).slice(0, 4) })
          if (n < ASK_AGAIN.length) timer = setTimeout(() => ask(n + 1), ASK_AGAIN[n])
        })
        .catch(() => {
          if (!ctl.signal.aborted && n < ASK_AGAIN.length) timer = setTimeout(() => ask(n + 1), ASK_AGAIN[n])
        })
    }
    ask(0)
    return () => {
      ctl.abort()
      clearTimeout(timer)
    }
  }, [target])
  const live = got && got.after === target ? got : null

  // Once per reply: shown, then picked, then what was sent.
  const said = useRef<{ after: string; shown: boolean; picked: { i: number; text: string } | null; done: boolean } | null>(null)
  if (live && said.current?.after !== live.after) said.current = { after: live.after, shown: false, picked: null, done: false }
  const onShown = useCallback(() => {
    const s = said.current
    if (!live || !s || s.shown) return
    s.shown = true
    void api.mainSuggestionEvent({ after: live.after, type: 'shown', variant: live.variant, items: live.items })
  }, [live])
  const onPick = useCallback((i: number) => {
    const s = said.current
    if (!live || !s) return
    s.picked = { i, text: live.items[i] }
    void api.mainSuggestionEvent({ after: live.after, type: 'picked', variant: live.variant, i, text: live.items[i] })
  }, [live])
  /** The box sent `text`: said once for the suggestions shown under that reply. */
  const onSent = useCallback((text: string) => {
    const s = said.current
    if (!s || !s.shown || s.done) return
    s.done = true
    const kind = sentKind(s.picked?.text ?? null, text)
    void api.mainSuggestionEvent({ after: s.after, type: kind, variant: live?.variant, ...(s.picked ? { i: s.picked.i, text: s.picked.text } : {}), ...(kind !== 'sent' ? { sent: text.slice(0, 2000) } : {}) })
  }, [live])

  const suggest = useMemo(() => (live ? { items: live.items, onPick, onShown } : undefined), [live, onPick, onShown])
  return { suggest, onSent }
}
