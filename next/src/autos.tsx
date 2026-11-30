// Every automation at a glance, in weevils next: a tap on « autonomous » at the head of the side bar's band opens it
// (docs/next-interaction.md, « Automations »). One line each, in the side bar's own colour and rows: its name and its
// state (on, running, paused, stuck), what it does in one sentence, and what it has brought lately, with the page its
// results live on. Read from what is already there (auto-verdict.ts), never a model call. A tap on a line opens that
// automation's own page. Paused ones rest, calmly dimmed; stuck ones say why in plain words, never in red.
import type { Optimizer } from '../../shared/api.ts'
import { locale, type Lang } from '../../shared/i18n.ts'
import M from '../../src/i18n/autos-list.ts'
import { useLang, useT } from '../../src/i18n/index.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { short } from '../../src/ui/auto-model.ts'
import { AutoMark, Icon } from '../../src/ui/icons.tsx'
import { LivingLink } from '../../src/ui/living-link.tsx'
import { Shell } from '../../src/ui/shell.tsx'
import { doesLine, droppedNow, onOffNow, useAutoFlips } from './auto-state.ts'
import { verdictOf, type Verdict } from './auto-verdict.ts'

type Look = 'running' | 'active' | 'stuck' | 'paused' | 'over'
/** The order lines come in: what works first, then what is stuck, then what rests. */
const ORDER: Look[] = ['running', 'active', 'stuck', 'paused', 'over']

/** The automations the side bar's band lists, the same ones. */
export const listed = (list: Optimizer[] | undefined): Optimizer[] =>
  (list ?? []).filter((o) => o.state !== 'proposed' && o.state !== 'refused' && !o.draft && !droppedNow(o.id))

/** Its look: running, on, stuck (on, but its last runs did nothing, or stopped after failed runs), paused, ran once. */
export function lookOf(o: Optimizer, v: Verdict): Look {
  if (o.state === 'running') return 'running'
  const s = onOffNow(o)
  if (s === 'stopped') return 'stuck'
  if (s === 'on') return v.kind === 'stuck' ? 'stuck' : 'active'
  return s === 'paused' ? 'paused' : 'over'
}

/** « today », « Thu », or « 21 Nov » further back. */
function dayOf(ts: number, now: number, lang: Lang, today: string): string {
  if (new Date(ts).toDateString() === new Date(now).toDateString()) return today
  const f: Intl.DateTimeFormatOptions = now - ts < 6 * 86_400_000 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }
  return new Intl.DateTimeFormat(locale(lang), f).format(ts).replace(/\.$/, '')
}

export function NextAutosPage() {
  const t = useT(M)
  const lang = useLang()
  const { snap, now, push } = useApp()
  useAutoFlips(snap)
  const rows = listed(snap.optimizers).map((o) => { const v = verdictOf(o, now); return { o, v, look: lookOf(o, v) } })
  rows.sort((a, b) => ORDER.indexOf(a.look) - ORDER.indexOf(b.look))
  const n = (...l: Look[]) => rows.filter((r) => l.includes(r.look)).length
  const tally = [n('running', 'active') && t.on(n('running', 'active')), n('stuck') && t.stuckN(n('stuck')), n('paused') && t.pausedN(n('paused'))].filter(Boolean).join(' · ')

  const said = (v: Verdict): string => {
    const day = (ts: number) => { const d = dayOf(ts, now, lang, t.today); return d === t.today ? d : t.since(d) }
    switch (v.kind) {
      case 'stuck': return t.stuckFor(v.runs, v.reason)
      case 'count': return v.total !== undefined && v.noun ? t.counted(v.total, v.noun, v.fresh, day(v.since)) : t.countedNew(v.noun, v.fresh, day(v.since))
      case 'said': return v.text
      case 'none': return t.none
    }
  }

  return (
    <div className="nx-autosview">
    <Shell slot="h24" kicker="autonomous" title={t.title}>
      <div className="nx-aos-head">
        <div className="nx-ao-name">{t.title}</div>
        {tally && <p className="nx-aos-tally">{tally}</p>}
      </div>
      <div className="nx-aos">
        {!rows.length && <p className="nx-aos-empty">{t.empty}</p>}
        {rows.map(({ o, v, look }, i) => (
          <div key={o.id} className={`nx-row nx-sub nx-aos-row nx-aos-${look}`} style={{ '--step': Math.min(i, 8) } as React.CSSProperties}
            role="button" tabIndex={0} onClick={() => push({ kind: 'auto', id: o.id })}
            onKeyDown={(e) => { if (e.key === 'Enter') push({ kind: 'auto', id: o.id }) }}>
            <span className="nx-mark">{look === 'running' ? <AutoMark /> : <Icon name="cycle" />}</span>
            <span className="nx-row-text">
              <span className="nx-aos-top">
                <span className="nx-row-title">{o.title}</span>
                <span className="nx-aos-state">{t[look]}</span>
              </span>
              {doesLine(o) && <span className="nx-aos-what">{doesLine(o)}</span>}
              <span className="nx-aos-verdict">
                <span className="nx-aos-said">{said(v)}</span>
                {v.kind === 'said' && <span className="nx-aos-ago">{t.ago(short(now - v.at, true))}</span>}
                {o.resultsPage && (
                  <span className="nx-aos-page" onClick={(e) => e.stopPropagation()}><LivingLink href={`/p/${o.resultsPage}`} /></span>
                )}
              </span>
            </span>
          </div>
        ))}
      </div>
    </Shell>
    </div>
  )
}
