// An automation in weevils next (docs/next-interaction.md, « Automations »). Once accepted, it opens on ONE page, in
// the autonomous colour, in the centred column of every page: its name, what it does in one sentence, then four facts
// a label each (its state with its switch, when it runs, its next run as a real time, how its last run went with a
// link to what it made), then « Conversation »: the session where it was made and coded (shared/auto-origin.ts), to
// see what was done and keep shaping it there. That conversation opens as a page of its own, in the same colour,
// with the automation's name as its back: back is the overview again, up to date. Delete waits at the bottom, small,
// in the tap colour, and asks once in place.
// Not accepted yet (a draft, a proposal): the app's own automation page, where it is talked into shape.
import { useEffect, useState } from 'react'
import type { AutoDetail, AutoRun, AutoRunDetail, Message, Optimizer } from '../../shared/api.ts'
import { clip } from '../../shared/asks.ts'
import { firstMention, originCandidates, pickOrigin } from '../../shared/auto-origin.ts'
import { pageLink } from '../../shared/pages.ts'
import { runLine } from '../../shared/run-line.ts'
import { api } from '../../src/api.ts'
import M from '../../src/i18n/auto-overview.ts'
import { useLang, useT } from '../../src/i18n/index.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { AutoPage } from '../../src/ui/auto-page.tsx'
import { useTalk } from '../../src/ui/auto-talk.ts'
import { longAt, short } from '../../src/ui/auto-model.ts'
import { Collapse, Composer, Messages, Working } from '../../src/ui/bits.tsx'
import { durLong, plain } from '../../src/ui/format.ts'
import { AutoMark, Icon } from '../../src/ui/icons.tsx'
import { LivingLink } from '../../src/ui/living-link.tsx'
import { PageView, SessionSide } from '../../src/ui/pages.tsx'
import { mergePending, type Pending } from '../../src/ui/pending.ts'
import { FootError, Shell } from '../../src/ui/shell.tsx'
import { sourceAccessIssue } from '../../src/ui/source-access.ts'
import { doesLine, dropAuto, droppedNow, flipAuto, nextText, onOffNow, recurring, switchable, useAutoFlips, whenText } from './auto-state.ts'
import { Switch } from './factory.tsx'
import type { NxPage } from './pages.tsx'

/** The autonomous colour: the overview and its conversation wear it both, one feature in one frame. */
export const AUTO_SLOT = 'h24'

/** GET /api/auto/:id and the newest run's detail (its pages, its report), again when a run starts or ends. */
function useRuns(id: string, key: string): { detail: AutoDetail | null; newest: AutoRunDetail | null } {
  const [detail, setDetail] = useState<AutoDetail | null>(null)
  const [newest, setNewest] = useState<AutoRunDetail | null>(null)
  useEffect(() => {
    let off = false
    api.auto(id).then((d) => {
      if (off) return
      setDetail(d)
      const r = d.runs[0]
      if (r) void api.autoRun(id, r.at).then((n) => !off && setNewest(n)).catch(() => undefined)
    }).catch(() => undefined)
    return () => { off = true }
  }, [id, key])
  return { detail, newest }
}

// ---------------------------------------------------------------- where it was made

const ORIGINS = 'weevils-auto-origin'
/** A « none found » kept on this device is looked again after this, while the automation is young. */
const RELOOK_MS = 10 * 60_000
type Kept = Record<string, { s: string | null; at: number }>
const kept = (): Kept => { try { return JSON.parse(localStorage.getItem(ORIGINS) ?? '{}') as Kept } catch { return {} } }
const keep = (id: string, s: string | null) => { try { localStorage.setItem(ORIGINS, JSON.stringify({ ...kept(), [id]: { s, at: Date.now() } })) } catch { /* no storage */ } }

/**
 * The session where it was made: the server's answer (Optimizer.origin, null for none), else, from a server that
 * does not look yet, the same search here (shared/auto-origin.ts), once, kept on this device. undefined while looking.
 */
function useOrigin(o: Optimizer | undefined): string | null | undefined {
  const { snap } = useApp()
  const known = o?.origin
  const mine = o ? kept()[o.id] : undefined
  const stale = !!o && mine?.s === null && Date.now() - mine.at > RELOOK_MS && Date.now() - o.createdAt < 86_400_000
  const [found, setFound] = useState<string | null | undefined>(mine && !stale ? mine.s : undefined)
  const look = !!o && known === undefined && (found === undefined || stale)
  useEffect(() => {
    if (!o || !look) return
    let off = false
    const ids = originCandidates(o, snap.sessions)
    // All at once (a long session's thread takes a moment to read); the one whose first mention is the create call's
    // own answer, around its creation, settles it at once.
    // A « none » is kept only when every thread could be read (a busy server may fail one: looked again next time).
    const done = (s: string | null, sure = true) => { if (off) return; off = true; if (s || sure) keep(o.id, s); setFound(s) }
    const near = (at: number | undefined) => at !== undefined && at >= o.createdAt - 5_000 && at <= o.createdAt + 60_000
    void Promise.all(ids.map((id) => api.session(id).then((d) => {
      const at = firstMention(d.messages, o.id)
      if (near(at)) done(id)
      return { id, at }
    }, () => ({ id, at: undefined, failed: true })))).then((seen) => done(pickOrigin(seen) ?? null, !seen.some((x) => 'failed' in x)))
    return () => { off = true }
  }, [o?.id, look])
  if (known !== undefined) return known
  return found
}

// ---------------------------------------------------------------- the page

export function NextAutoPage({ id }: { id: string }) {
  const { snap } = useApp()
  const o = snap.optimizers?.find((x) => x.id === id)
  // Just deleted: nothing while the page leaves.
  if (droppedNow(id)) return null
  // Not accepted yet: the app's own page (where an automation is talked into shape).
  if (!o || o.state === 'proposed' || o.state === 'refused' || o.draft) return <AutoPage id={id} />
  return <Overview o={o} />
}

/** The longest sentence the « Last run » fact shows: whole in practice, a longer one stops on a whole word. */
const SAID_MAX = 220

/**
 * How a run went: the first whole sentence of what the run told the person, in plain words (no stars, no folded list,
 * never half a word). Its full message once the run's detail is loaded, else its stored note. A run that did not go
 * well: its note is the reason, and that is the news. The first line of its report only when the run said nothing.
 */
function outcomeOf(run: AutoRun, detail: AutoRunDetail | null): string {
  const mine = detail?.run.at === run.at ? detail : null
  const told = mine?.message?.trim()
  const said = runLine((run.ok ? told : '') || run.note || told || '', run.ok)
  const head = mine?.report ? plain(mine.report).split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').trim() : undefined
  return clip(said || head || '', SAID_MAX)
}

function Overview({ o }: { o: Optimizer }) {
  const t = useT(M)
  const lang = useLang()
  const { snap, now, push, back, refresh } = useApp()
  useAutoFlips(snap)
  const id = o.id
  const { detail, newest } = useRuns(id, `${o.state}:${o.runCount}:${o.runs?.[0]?.at}`)
  const origin = useOrigin(o)
  const [pastOpen, setPastOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const runs = detail?.runs?.length ? detail.runs : o.runs ?? []
  const last = runs[0]
  const state = onOffNow(o)
  const running = o.state === 'running'
  const blocked = sourceAccessIssue(o)
  // What it produced: the page its newest run published (opened in place), else its results page.
  const made = newest?.run.at === last?.at ? newest?.links.map((l) => { try { return pageLink(l, [new URL(l).host]) } catch { return undefined } }).find(Boolean) : undefined
  const resultsPath = made?.path ?? (o.resultsPage ? `/p/${o.resultsPage}` : undefined)
  const outcome = last ? outcomeOf(last, newest) : ''
  const hasSession = !!origin && snap.sessions.some((s) => s.id === origin)
  const hasTalk = !!o.talk?.some((l) => l.who === 'user')
  const conversation = hasSession || (origin !== undefined && hasTalk)

  const flip = (on: boolean) => {
    setFailed(null)
    flipAuto(id, on)
    api.pauseOptimizer(id, !on).then((r) => { if (!r.ok) throw new Error(); refresh() }).catch(() => { flipAuto(id, null); setFailed(t.switchFailed) })
  }
  const remove = () => {
    setFailed(null)
    dropAuto(id, true)
    api.deleteAutomation(id).then(() => { refresh(); back() }).catch(() => { dropAuto(id, false); setAsking(false); setFailed(t.deleteFailed) })
  }
  const stateWord = state === 'on' ? t.on : state === 'paused' ? t.paused : state === 'stopped' ? t.stopped : t.over

  return (
    <Shell slot={AUTO_SLOT} kicker="autonomous" title={o.title} meta={doesLine(o) || undefined}>
      <div className={`in nx-ao nx-ao-${running ? 'running' : state}`}>
        <dl className="nx-ao-facts">
          <div className="nx-ao-fact">
            <dt>{t.state}</dt>
            <dd className="nx-ao-switch">
              {switchable(state) && <Switch on={state === 'on'} label={state === 'on' ? t.switchOff(o.title) : t.switchOn(o.title)} onChange={flip} />}
              <span>{stateWord}</span>
            </dd>
          </div>
          {recurring(o) && (
            <div className="nx-ao-fact">
              <dt>{t.when}</dt>
              <dd>{whenText(o, now, t, lang)}</dd>
            </div>
          )}
          <div className="nx-ao-fact">
            <dt>{t.next}</dt>
            <dd className="nx-ao-next">{running && <AutoMark />}{blocked ?? nextText(o, state, now, t, lang, durLong)}</dd>
          </div>
          <div className="nx-ao-fact">
            <dt>{t.last}</dt>
            <dd>
              {!last ? t.never : (
                <>
                  {outcome && <span className="nx-ao-said">{outcome}</span>}
                  <span className="nx-ao-sub">
                    <span>{t.ago(short(now - last.at, true), last.ok)}</span>
                    {resultsPath ? <LivingLink href={resultsPath} label={t.results} /> : <button className="living lk-look" onClick={() => push({ kind: 'autorun', id, at: last.at })}>{t.whatItDid}</button>}
                  </span>
                </>
              )}
            </dd>
          </div>
        </dl>
        {failed && <p className="nx-ao-failed" role="status">{failed}</p>}

        {runs.length > 1 && (
          <div className="nx-ao-past">
            <button className="nx-ao-more" aria-expanded={pastOpen} onClick={() => setPastOpen((v) => !v)}>
              <Icon name="chevron" dir={pastOpen ? 'down' : 'right'} /><span>{t.earlier(runs.length - 1)}</span>
            </button>
            <Collapse open={pastOpen}>
              {runs.slice(1).map((r) => (
                <button key={r.at} className="nx-ao-run" onClick={() => push({ kind: 'autorun', id, at: r.at })}>
                  <span className="nx-ao-run-said">{runLine(r.note ?? '', r.ok) || t.ago(short(now - r.at, true), r.ok)}</span>
                  <span className="nx-ao-run-at">{longAt(r.at)}</span>
                </button>
              ))}
            </Collapse>
          </div>
        )}

        {conversation && (
          <button className="nx-ao-conv" onClick={() => (push as (p: NxPage) => void)({ kind: 'auto-conv', id })}>
            <span className="nx-ao-conv-mark"><Icon name="bubble" /></span>
            <span className="nx-ao-conv-text">
              <span className="living lk-open">{t.conversation}</span>
              <span className="nx-ao-conv-why">{hasSession ? t.conversationWhy : t.talkWhy}</span>
            </span>
          </button>
        )}

        <div className="nx-ao-foot">
          {asking ? (
            <p className="nx-ao-ask">
              <span>{t.deleteAsk(o.title)}</span>
              <button className="living lk-do" onClick={remove}>{t.deleteYes}</button>
              <button className="living lk-open" onClick={() => setAsking(false)}>{t.deleteNo}</button>
            </p>
          ) : (
            // In the tap colour (docs/LINKS.md « Colour means tap »): a grey line read as a caption, never found (2026-12-17).
            <button className="living lk-do nx-ao-delete" onClick={() => setAsking(true)}>{t.delete}</button>
          )}
        </div>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------- its conversation

/**
 * The conversation where it was made, as a page of its own pushed over the overview: the session itself (its thread,
 * its box, to keep shaping it there), in the autonomous colour, its back the automation's name. Made from the app's
 * own talk (no session): that talk, in the same frame.
 */
export function NextAutoConversation({ id }: { id: string }) {
  const { snap } = useApp()
  const o = snap.optimizers?.find((x) => x.id === id)
  const origin = useOrigin(o)
  if (!o) return null
  if (origin && snap.sessions.some((s) => s.id === origin))
    return (
      <div className="nx-autoconv">
        <SessionSide.Provider value={{ side: null, kicker: o.title, slot: AUTO_SLOT }}>
          <PageView page={{ kind: 'session', id: origin }} />
        </SessionSide.Provider>
      </div>
    )
  return <TalkPage o={o} />
}

function TalkPage({ o }: { o: Optimizer }) {
  const t = useT(M)
  const k = useTalk()
  const real: Message[] = (o.talk ?? []).map((l, i) => ({ id: `talk-${l.at}-${i}`, role: l.who === 'user' ? 'user' : 'assistant', text: l.text, at: l.at }))
  // Every question on its way, in the order sent (the server answers them in turn).
  const pending: Pending[] = (k.asking.get(o.id) ?? []).map((q) => ({ id: `pending-${o.id}-${q.key}`, role: 'user', text: q.text, at: q.at, typed: q.text, after: real.at(-1)?.id }))
  const messages = mergePending(real, pending)
  const busy = k.busy.has(o.id)
  return (
    <Shell
      slot={AUTO_SLOT}
      kicker={o.title}
      title={t.talkTitle}
      foot={
        <>
          <FootError text={k.notes.get(o.id) ?? null} />
          <Composer draftKey={`auto:${o.id}`} placeholder={t.talkPlaceholder} label={t.talkLabel(o.title)} voice prompt={busy ? <AutoMark /> : undefined} apart
            onSend={async (said) => { if (!(await k.send(o.id, said))) throw new Error(t.talkPlaceholder) }} />
        </>
      }
    >
      {messages.length ? <Messages messages={messages} author={o.title} /> : <div className="in meta">{t.talkEmpty}</div>}
      {busy && <Working author={o.title} mark={<AutoMark />} />}
    </Shell>
  )
}
