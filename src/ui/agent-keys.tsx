// « ChatGPT and agents » (a line of the settings band), in the settings' own colour, one band per part, each one tone
// step from the one above, like the requests page:
//   1. « Which agent is it for? », three plain choices, then the one way that works for it:
//      - ChatGPT or Claude.ai: a chat app can't use a key (it calls nothing from a chat), so the connector: its address
//        with a real Copy button and three short steps; when it is off, one button turns it on (server/setup.ts).
//      - an agent with a terminal (Codex, Claude Code…): its name, then ONE button that copies a self-contained message
//        (what weevils is, the address, the key, a ready curl, what it may do, « keep it secret »); a bare key means
//        nothing to an agent and reads as a leak. The screen then listens and says « Scout just said hello », then
//        that weevboss answered; « remove this key » stays one tap away until it has written.
//      - a script or a bot: the same message, and the key alone with its own Copy.
//   2. The agents plugged in, each a row (name, dates, Remove with a second tap).
//   3. For developers, folded: the API as a code block (server/agent-api.ts, docs/agents.md).

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { AgentKeyCreated, AgentKeysList, AgentKeyView } from '../../shared/agent-keys.ts'
import { noticeKey } from '../../shared/notices.ts'
import { api } from '../api'
import { getLang, useT } from '../i18n'
import M from '../i18n/agent-keys'
import { useApp } from './app-context'
import { Collapse } from './bits'
import { copyText } from './copy'
import { ago } from './format'
import { Icon } from './icons'
import { WeevilLoading } from './loading'
import { Notice } from './notice'
import { device } from './setup'
import { Shell } from './shell'
import './agent-keys.css'

const day = (at: number) => new Date(at).toLocaleDateString(getLang(), { day: 'numeric', month: 'short', year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
const step = (n: number) => ({ '--step': n }) as CSSProperties

/** A real button: Copy, then Copied with a tick for a moment. */
function CopyButton({ text, label, quiet = false }: { text: string; label?: string; quiet?: boolean }) {
  const t = useT(M)
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const tm = setTimeout(() => setDone(false), 1800)
    return () => clearTimeout(tm)
  }, [done])
  return (
    <button type="button" className={`ak-btn${quiet ? ' quiet' : ''}${done ? ' done' : ''}`} onClick={() => void copyText(text).then((ok) => ok && setDone(true))}>
      <Icon name={done ? 'check' : 'copy'} />
      <span aria-live="polite">{done ? t.copied : (label ?? t.copy)}</span>
    </button>
  )
}

/** One part of the page: a band, a title, a sentence under it. */
function Part({ n, title, intro, children }: { n: number; title: string; intro?: string; children: ReactNode }) {
  return (
    <section className="ak-part" style={step(n)}>
      <div className="in">
        <h2 className="ak-h">{title}</h2>
        {intro && <p className="ak-intro">{intro}</p>}
        {children}
      </div>
    </section>
  )
}

/** ChatGPT or Claude.ai: why not a key, the address and three steps, or the button that turns the connector on. */
function ChatWay({ connector, reload }: { connector: string | null; reload: () => Promise<unknown> }) {
  const t = useT(M)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const turnOn = async () => {
    setBusy(true)
    try {
      await api.setupAsk('connector', device())
      await reload()
    } catch {
      /* weevboss says why in its thread */
    } finally {
      setBusy(false)
      setTried(true)
    }
  }
  return (
    <div className="ak-way">
      <p className="ak-intro">{t.chatWhy}</p>
      {connector ? (
        <>
          <div className="ak-card">
            <div className="ak-card-label">{t.chatAddress}</div>
            <div className="ak-card-row">
              <code className="ak-mono">{connector}</code>
              <CopyButton text={connector} />
            </div>
          </div>
          <ol className="ak-steps">
            <li>{t.step1}</li>
            <li>
              <span>{t.step2}</span>
              {/* i18n-ignore: product names, the same in every language */}
              <span className="ak-app"><strong>Claude.ai</strong> {t.step2Claude}</span>
              {/* i18n-ignore: product names, the same in every language */}
              <span className="ak-app"><strong>ChatGPT</strong> {t.step2Gpt}</span>
            </li>
            <li>{t.step3}</li>
          </ol>
        </>
      ) : (
        <div className="ak-card">
          <p className="ak-card-text">{tried ? t.chatNeedsHttps : t.chatOff}</p>
          {!tried && (
            <div className="ak-actions">
              <button type="button" className="ak-btn" disabled={busy} onClick={() => void turnOn()}>
                <Icon name="check" />
                <span>{busy ? t.chatTurningOn : t.chatTurnOn}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

type Way = 'chat' | 'terminal' | 'script'

/** « Which agent is it for? »: three plain choices, one picked at a time (a radio group made of real buttons). */
function WhichAgent({ way, setWay }: { way: Way | null; setWay: (w: Way) => void }) {
  const t = useT(M)
  const ways: [Way, string, string][] = [
    ['chat', t.whichChat, t.whichChatHint],
    ['terminal', t.whichTerminal, t.whichTerminalHint],
    ['script', t.whichScript, t.whichScriptHint],
  ]
  return (
    <div className="ak-ways" role="radiogroup" aria-label={t.whichTitle}>
      {ways.map(([w, label, hint]) => (
        <button key={w} type="button" role="radio" aria-checked={way === w} className={`ak-choice${way === w ? ' on' : ''}`} onClick={() => setWay(w)}>
          <span className="ak-choice-box" aria-hidden>{way === w && <Icon name="check" />}</span>
          <span className="ak-choice-text">
            <span className="ak-choice-label">{label}</span>
            <span className="ak-choice-hint">{hint}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

/** The new agent's message, shown once: one Copy, then the screen waits for its first message and says when it came. */
function FreshCard({ fresh, live, base, endpoint, script, onRevoke, onDone }: {
  fresh: AgentKeyCreated
  /** The same key as the server sees it now (its first message, weevboss's answer). */
  live?: AgentKeyView
  base: string
  endpoint: string
  script: boolean
  onRevoke: () => void
  onDone: () => void
}) {
  const t = useT(M)
  const said = live?.lastMessage
  const hello = !!(said || live?.lastUsedAt)
  return (
    <div className="ak-card ak-fresh" role="status">
      <div className="ak-card-title">{t.freshTitle(fresh.name)}</div>
      <p className="ak-card-text">{t.freshHow}</p>
      <div className="ak-actions">
        <CopyButton text={t.handoff({ name: fresh.name, base, endpoint, key: fresh.key })} label={t.copyMessage} />
      </div>
      {script && (
        <div className="ak-raw">
          <div className="ak-card-label">{t.rawKey}</div>
          <div className="ak-card-row">
            <code className="ak-mono ak-secret">{fresh.key}</code>
            <CopyButton text={fresh.key} quiet />
          </div>
        </div>
      )}
      <div className={`ak-live${hello ? ' on' : ''}`} aria-live="polite">
        {hello ? (
          <>
            <span className="ak-live-line"><Icon name="check" /><strong>{t.hello(fresh.name)}</strong></span>
            {said && <span className="ak-live-line sub">{said.status === 'answered' ? t.answered : said.status === 'timeout' ? t.noAnswer : t.answering}</span>}
          </>
        ) : (
          <span className="ak-live-line"><span className="ak-pulse" aria-hidden />{t.waiting(fresh.name)}</span>
        )}
      </div>
      <p className="ak-key-meta">{t.once}</p>
      <div className="ak-actions">
        <button type="button" className="ak-btn quiet" onClick={onDone}>{t.done}</button>
        {!hello && (
          <span className="ak-wrong">
            <span>{t.wrongPlace}</span>
            <button type="button" className="ak-btn quiet small" onClick={onRevoke}>{t.revokeNow}</button>
          </span>
        )}
      </div>
    </div>
  )
}

/** One key: its colour, its name, its dates; Remove asks once more in the row itself. */
function KeyRow({ k, onRemove }: { k: AgentKeyView; onRemove: () => Promise<void> }) {
  const t = useT(M)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <li className="ak-key">
      <div className="ak-key-line">
        <span className="ak-dot" style={{ background: k.color || 'var(--ink)' }} aria-hidden />
        <span className="ak-key-text">
          <span className="ak-key-name">{k.name}</span>
          <span className="ak-key-meta">
            {t.created(day(k.createdAt))} · {k.lastUsedAt ? t.used(ago(Date.now() - k.lastUsedAt)) : t.neverUsed}
          </span>
        </span>
        {!sure && (
          <button type="button" className="ak-btn quiet small" onClick={() => setSure(true)}>
            {t.remove}
          </button>
        )}
      </div>
      {sure && (
        <div className="ak-sure" role="group">
          <span>{t.removeSure(k.name)}</span>
          <span className="ak-actions">
            <button type="button" className="ak-btn small" disabled={busy} onClick={() => { setBusy(true); void onRemove().finally(() => setBusy(false)) }}>
              {t.yes}
            </button>
            <button type="button" className="ak-btn quiet small" onClick={() => setSure(false)}>
              {t.keep}
            </button>
          </span>
        </div>
      )}
    </li>
  )
}

/** The API, for whoever writes the agent: a code block, never prose. */
function DevPart({ endpoint }: { endpoint: string }) {
  const t = useT(M)
  const [open, setOpen] = useState(false)
  const code = [
    `# ${t.devSend}`,
    `POST ${endpoint}`,
    `Authorization: Bearer ${t.devKey}`,
    'Content-Type: application/json',
    '',
    `{"text": "${t.devHello}"}`,
    `→ 202 {"id": "msg_…", "status": "sent"}`,
    '',
    `# ${t.devRead}`,
    `GET ${endpoint}/<id>?wait=25`,
    `Authorization: Bearer ${t.devKey}`,
    `→ {"status": "working" | "answered", "reply": "…"}`,
  ].join('\n')
  return (
    <section className="ak-part ak-dev" style={step(2)}>
      <div className="in">
        <button type="button" className="ak-fold" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon name="chevron" dir={open ? 'down' : 'right'} />
          <span>{t.devTitle}</span>
        </button>
        <Collapse open={open}>
          <div className="ak-code">
            <pre>{code}</pre>
            <div className="ak-actions">
              <CopyButton text={code} quiet />
            </div>
            <p className="ak-key-meta">{t.devMore}</p>
          </div>
        </Collapse>
      </div>
    </section>
  )
}

/** How often the page asks whether the new agent wrote, and for how long after its message was made. */
const LISTEN_MS = 3000
const LISTEN_FOR_MS = 20 * 60_000

export function AgentKeysPage() {
  const t = useT(M)
  const { colors } = useApp()
  const [list, setList] = useState<AgentKeysList | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [way, setWay] = useState<Way | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<(AgentKeyCreated & { script: boolean; at: number }) | null>(null)
  const load = useCallback(() => api.agentKeys().then(setList).catch((e) => setErr((e as Error).message)), [])
  useEffect(() => void load(), [load])

  // While a new agent's message is out and weevboss hasn't answered it, listen for it: « Scout just said hello ».
  const live = fresh ? list?.keys.find((k) => k.id === fresh.id) : undefined
  const settled = live?.lastMessage && live.lastMessage.status !== 'working'
  useEffect(() => {
    if (!fresh || settled) return
    const tm = setInterval(() => {
      if (Date.now() - fresh.at > LISTEN_FOR_MS) return clearInterval(tm)
      if (document.visibilityState !== 'hidden') void load()
    }, LISTEN_MS)
    return () => clearInterval(tm)
  }, [fresh, settled, load])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setErr(null)
    try {
      setFresh({ ...(await api.createAgentKey(name.trim())), script: way === 'script', at: Date.now() })
      setName('')
      await load()
    } catch (x) {
      setErr((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (id: string) => {
    try {
      await api.revokeAgentKey(id)
      if (fresh?.id === id) setFresh(null)
    } catch (x) {
      setErr((x as Error).message)
    }
    await load()
  }

  // Where the agent writes: the server's address (its public one first), else the one this page came from.
  const base = list?.base || location.origin
  const endpoint = list?.endpoint || `${base}/agent/v1/messages`
  const keyWay = way === 'terminal' || way === 'script'
  return (
    // The settings' own colour, like the requests page opened from the same band.
    <Shell slot={colors.__foot ?? 'p3'} kicker="weevils" title={t.title}>
      <div className="ak-page">
        {err && <Notice eventId={noticeKey('error:agent-keys', err)} className="band tone calm-note" role="alert"><div className="in">{err}</div></Notice>}
        {!list && !err && <WeevilLoading inline />}
        {list && !list.enabled && <Part n={0} title={t.title} intro={t.notHere}>{null}</Part>}
        {list?.enabled && (
          <>
            <Part n={0} title={t.whichTitle} intro={t.whichIntro}>
              <WhichAgent way={way} setWay={(w) => { setWay(w); if (fresh && fresh.script !== (w === 'script')) setFresh({ ...fresh, script: w === 'script' }) }} />
              {way === 'chat' && <ChatWay connector={list.connector} reload={load} />}
              {keyWay && (
                <div className="ak-way">
                  {fresh ? (
                    <FreshCard fresh={fresh} live={live} base={base} endpoint={endpoint} script={fresh.script} onRevoke={() => void remove(fresh.id)} onDone={() => setFresh(null)} />
                  ) : (
                    <form className="ak-new" onSubmit={(e) => void create(e)}>
                      <label className="ak-ask" htmlFor="ak-name">{t.nameAsk}</label>
                      <input id="ak-name" className="ak-field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} aria-label={t.nameLabel}
                        maxLength={40} autoCapitalize="words" autoCorrect="off" spellCheck={false} disabled={busy} enterKeyHint="done" />
                      <button type="submit" className="ak-btn" disabled={!name.trim() || busy}>
                        <Icon name="plus" />
                        <span>{busy ? t.creating : t.create}</span>
                      </button>
                    </form>
                  )}
                  {list.reachable === false && <p className="ak-key-meta ak-warn">{t.notReachable}</p>}
                </div>
              )}
            </Part>
            <Part n={1} title={t.keysTitle}>
              {list.keys.length ? (
                <ul className="ak-keys">
                  {list.keys.map((k) => <KeyRow key={k.id} k={k} onRemove={() => remove(k.id)} />)}
                </ul>
              ) : (
                <div className="ak-empty">
                  <Icon name="bubble" />
                  <p>
                    <strong>{t.emptyTitle}</strong> {t.emptyText}
                  </p>
                </div>
              )}
            </Part>
            <DevPart endpoint={endpoint} />
          </>
        )}
      </div>
    </Shell>
  )
}
