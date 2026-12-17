// Pictures that teach, inside weevboss's words (r1426): it writes a few plain lines in a fenced block (shared/blocks.ts)
// and the app draws them in the band's own colours, by tone and weight, never a line or an outline
// (docs/design/contrast-not-lines.md, docs/design/chat-pages.md):
//   status    one line per thing, its mark first: what stands, what needs attention, what is broken, what is not yet;
//   meter     one gauge per line, filled from « 79 % » or « 3/5 »;
//   timeline  the steps side by side, swiped sideways, opened on the one happening now;
//   compare   a before/after, one difference per line;
//   cards     links drawn as the live thing: a session with its state right now, a page, a site.
// A block it cannot read stays the plain code it was.
import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent, type ReactElement } from 'react'
import { BLOCK_KINDS, cardLink, drawable, meterValue, parseBlock, type BlockKind, type BlockRow, type Mark } from '../../shared/blocks.ts'
import { useApp } from './app-context'
import { FENCE_VIEWS, Inline, StatusChar } from './bits'
import { status as sessionStatus } from './format'
import { appLink } from './living-link'
import { useT } from '../i18n'
import M from '../i18n/blocks'

const GLYPH: Record<Mark, string> = { ok: '✓', warn: '!', bad: '✗', todo: '·', now: '▸' }
const Cell = ({ text }: { text?: string }) => (text ? <Inline text={text} /> : null)

function Status({ rows }: { rows: BlockRow[] }) {
  return (
    <div className="vb vb-status">
      {rows.map((r, i) => (
        <div key={i} className={`vb-row ${r.mark ?? ''}`}>
          <span className="vb-mark" aria-hidden>{r.mark ? GLYPH[r.mark] : ''}</span>
          <b className="vb-label"><Cell text={r.cells[0]} /></b>
          {r.cells[1] && <span className="vb-val"><Cell text={r.cells[1]} /></span>}
          {r.cells.length > 2 && <small className="vb-note"><Cell text={r.cells.slice(2).join(' · ')} /></small>}
        </div>
      ))}
    </div>
  )
}

function Meter({ rows }: { rows: BlockRow[] }) {
  return (
    <div className="vb vb-meter">
      {rows.map((r, i) => {
        const v = meterValue(r.cells[1] ?? r.cells[0] ?? '')
        return (
          <div key={i} className={`vb-gauge ${r.mark ?? ''}`} style={{ '--v': v ?? 0 } as CSSProperties}>
            <span className="vb-label"><Cell text={r.cells[0]} /></span>
            {r.cells[1] && <b className="vb-val"><Cell text={r.cells[1]} /></b>}
            {v !== undefined && <span className="vb-bar" aria-hidden><i /></span>}
            {r.cells.length > 2 && <small className="vb-note"><Cell text={r.cells.slice(2).join(' · ')} /></small>}
          </div>
        )
      })}
    </div>
  )
}

function Timeline({ rows }: { rows: BlockRow[] }) {
  const t = useT(M)
  const box = useRef<HTMLOListElement>(null)
  // Opened on the step before the one happening now (else before the first not done), without moving the thread.
  const now = rows.findIndex((r) => r.mark === 'now')
  const here = Math.max(0, now >= 0 ? now : rows.findIndex((r) => r.mark !== 'ok'))
  useEffect(() => {
    const f = requestAnimationFrame(() => {
      const el = box.current
      const prev = el?.children[here - 1] as HTMLElement | undefined
      if (el && prev) el.scrollLeft += prev.getBoundingClientRect().left - el.getBoundingClientRect().left
    })
    return () => cancelAnimationFrame(f)
  }, [here])
  return (
    <ol ref={box} className="vb vb-timeline" aria-label={t.timeline}>
      {rows.map((r, i) => (
        <li key={i} className={`vb-step ${r.mark ?? (i < here ? 'ok' : i === here ? 'now' : 'todo')}`}>
          {r.cells.length > 1 && <small className="vb-when"><Cell text={r.cells[0]} /></small>}
          <b className="vb-what"><Cell text={r.cells.length > 1 ? r.cells[1] : r.cells[0]} /></b>
          {r.cells.length > 2 && <small className="vb-note"><Cell text={r.cells.slice(2).join(' · ')} /></small>}
        </li>
      ))}
    </ol>
  )
}

function Compare({ rows }: { rows: BlockRow[] }) {
  const t = useT(M)
  return (
    <div className="vb vb-compare">
      <span className="vb-side before">{t.before}</span>
      <span className="vb-side after">{t.after}</span>
      {rows.map((r, i) => {
        const [what, before, after] = r.cells.length >= 3 ? r.cells : [undefined, r.cells[0], r.cells[1]]
        return (
          <div key={i} className="vb-diff">
            {what && <small className="vb-what"><Cell text={what} /></small>}
            <span className="before"><Cell text={before} /></span>
            <b className="after"><Cell text={after} /></b>
          </div>
        )
      })}
    </div>
  )
}

/** A tap anywhere on a card does what its link does. */
const tapLink = (e: MouseEvent<HTMLElement>) => {
  if ((e.target as HTMLElement).closest('a, button')) return
  e.currentTarget.querySelector<HTMLAnchorElement>('a')?.click()
}

function Cards({ rows }: { rows: BlockRow[] }) {
  // Outside the app (a page, a test): the cards are their links.
  let app: ReturnType<typeof useApp> | null = null
  try {
    app = useApp()
  } catch {}
  return (
    <div className="vb vb-cards">
      {rows.map((r, i) => {
        const c = cardLink(r)!
        const link = appLink(c.href)
        const s = link?.kind === 'session' ? app?.snap.sessions.find((x) => x.id === link.id || x.id.startsWith(link.id)) : undefined
        const project = s ? app?.snap.projects.find((p) => p.id === s.projectId)?.name : undefined
        const host = !link && /^https?:\/\//.test(c.href) ? new URL(c.href).hostname.replace(/^www\./, '') : undefined
        const line = [s ? sessionStatus[s.status]?.label : undefined, project, host, c.note].filter(Boolean).join(' · ')
        return (
          <div key={i} className={`vb-card ${s ? `st-${s.status}` : ''}`} onClick={tapLink}>
            <span className="vb-title"><Inline text={`[${c.label}](${c.href})`} /></span>
            {line && (
              <small className="vb-state">
                {s && <StatusChar s={s.status} />} {line}
              </small>
            )}
          </div>
        )
      })}
    </div>
  )
}

const VIEWS: Record<BlockKind, (p: { rows: BlockRow[] }) => ReactElement> = { status: Status, meter: Meter, timeline: Timeline, compare: Compare, cards: Cards }

function Block({ kind, body }: { kind: BlockKind; body: string }) {
  const rows = useMemo(() => parseBlock(body), [body])
  if (!drawable(kind, rows)) return <div className="md-code"><pre className="code mono small">{body}</pre></div>
  const View = VIEWS[kind]
  return <View rows={rows} />
}

for (const kind of BLOCK_KINDS) FENCE_VIEWS.set(kind, (body) => <Block kind={kind} body={body} />)
