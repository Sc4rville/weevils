import { WeevilEmpty, WeevilLoading } from './loading'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/setup'
import { focusBossSoon } from './follow'
import { ago } from './format'
import { Icon } from './icons'

// « Pick conversations » ([[setup:sync]] under weevboss's message; server/weevbook/consent.ts): this machine's Claude
// Code and Codex conversations, one line each (title, date), the most recent first. A tap ticks one; the button keeps
// the ones ticked, synced to the person's GitHub, and the new ones from then on. Nothing is copied before that tap.

type Item = { key: string; title: string; project: string; at: number }

export function SyncPick() {
  const t = useT(M)
  const [items, setItems] = useState<Item[] | null>(null)
  const [kept, setKept] = useState<{ mode: string; n: number } | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    void api.setupConvs().then(
      (r) => {
        if (!alive) return
        setItems(r.items)
        if (r.kept) setKept({ mode: r.kept, n: r.picked.length })
      },
      () => alive && setItems([]),
    )
    return () => void (alive = false)
  }, [])
  const tap = (key: string) => {
    if (kept || busy) return
    setTicked((cur) => {
      const next = new Set(cur)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  const keep = async () => {
    if (!ticked.size || busy || kept) return
    setBusy(true)
    try {
      const r = await api.setupConvsKeep([...ticked])
      setKept({ mode: 'pick', n: ticked.size })
      focusBossSoon({ mid: r.said })
    } catch {
      /* refused (not a signed-in browser, the server away): the list stays, a tap tries again */
    } finally {
      setBusy(false)
    }
  }
  if (!items) return <WeevilLoading inline kind="messages" />
  const now = Date.now()
  return (
    <div className="bring sync-pick">
      {!items.length && !kept && <WeevilEmpty inline label={t.pickNone} />}
      {kept && <div className="meta strong" role="status">{kept.mode === 'pick' ? t.pickKept(kept.n) : t.pickKeptAll}</div>}
      {!kept && items.length > 0 && (
        <ul>
          {items.map((it) => {
            const on = ticked.has(it.key)
            return (
              <li key={it.key}>
                <button type="button" className={`bring-row sync-row${on ? ' on' : ''}`} onClick={() => tap(it.key)} aria-pressed={on}>
                  <span className="sync-check" aria-hidden>{on ? <Icon name="check" /> : null}</span>
                  <span className="bring-title">{it.title}</span>
                  <span className="bring-when">{ago(now - it.at)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {!kept && items.length > 0 && (
        <div className="sync-go">
          <button type="button" className={`setup-chip living lk-do${busy ? ' busy' : ''}`} onClick={keep} disabled={!ticked.size || busy} aria-busy={busy || undefined}>
            {busy ? <span className="spin"><Icon name="star" /></span> : <Icon name="arrow" dir="right" />} {t.pickSync(ticked.size)}
          </button>
        </div>
      )}
    </div>
  )
}
