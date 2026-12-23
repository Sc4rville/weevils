import { noticeKey } from '../../shared/notices.ts'
import { Notice } from './notice'
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { themeColor, useApp, type Theme } from './app-context'
import { Collapse, spring } from './bits'
import { flash } from './follow'
import { Icon } from './icons'
import { markSeen } from './hints'
import { useT } from '../i18n'
import M from '../i18n/shell'
import { useLateral } from './lateral'

const color = (slot: string) => ({ '--c': `var(--${slot})` }) as CSSProperties
/** The base of weevils' own gradient (its first two hues), for what is drawn on --c inside the page (its head band, your
 *  messages, the composer), so all of it reads as the one gradient. */
const IDENTITY = { '--c': 'color-mix(in oklch, var(--fy-g1), var(--fy-g2) 30%)' } as CSSProperties

/**
 * Pages ouvertes, la plus haute en dernier. Tant qu'une page est ouverte, tout ce qui pourrait dépasser (fond de la fenêtre
 * sous le clavier iOS, zone de rebond, barre d'état) prend sa couleur : rien d'un autre écran ne transparaît.
 */
const open: { slot: string; el: HTMLElement | null; color?: string }[] = []
const topWatchers = new Set<() => void>()
/** The page on top: For you counts what stays in view only while it is that page (foryou-looks.ts). */
export const isTopPage = (el: Element | null) => !!el && open[open.length - 1]?.el === el
/** Told each time the page on top may have changed; returns how to stop. */
export function onTopPage(f: () => void): () => void {
  topWatchers.add(f)
  return () => void topWatchers.delete(f)
}
function applyTop(theme: Theme) {
  for (const f of topWatchers) f()
  const top = open[open.length - 1]
  const root = document.documentElement
  const meta = document.querySelector('meta[name="theme-color"]')
  if (!top) {
    root.style.removeProperty('--page-c')
    delete root.dataset.page
    meta?.setAttribute('content', themeColor(theme))
    return
  }
  // The page's own colour, never only its slot's: weevils' repo wears its gradient's base, not the slot's hue, and
  // the window under it (the iPhone's bottom inset, the bounce, the keyboard's gap) must read as the same page.
  root.style.setProperty('--page-c', top.color ?? `var(--${top.slot})`)
  root.dataset.page = top.slot
  if (top.el) meta?.setAttribute('content', getComputedStyle(top.el).backgroundColor)
}

/** Une page ouverte teinte toute la fenêtre (fond, barre d'état) et masque le fil : à appeler depuis chaque page plein écran. */
export function usePageChrome(slot: string, page: React.RefObject<HTMLElement | null>, on = true, color?: string) {
  const { theme } = useApp()
  useEffect(() => {
    if (!on) return
    const entry = { slot, el: page.current, color }
    open.push(entry)
    applyTop(theme)
    return () => {
      open.splice(open.indexOf(entry), 1)
      applyTop(theme)
    }
  }, [slot, theme, page, on, color])
}

/** La page suivante remplace celle-ci (session lancée depuis « nouvelle session », conversation reprise) : l'une s'efface
 * sur place et l'autre apparaît, au lieu d'un aller-retour qui laisse voir le flux derrière. À appeler juste avant replace(). */
let swapUntil = 0
export const swapPage = () => void (swapUntil = Date.now() + 600)
const swapping = () => Date.now() < swapUntil
// Fonctions de variante : lues au moment où l'animation part (la sortie de l'ancienne page, l'entrée de la nouvelle).
const slide: Variants = {
  enter: () => (swapping() ? { opacity: 0 } : { x: '100%' }),
  shown: { x: 0, opacity: 1 },
  leave: () => (swapping() ? { opacity: 0, transition: { duration: 0.15 } } : { x: '100%' }),
}

/** Une erreur d'action, au-dessus de la saisie (là où est le regard), mise en avant à chaque nouvelle erreur. */
export function FootError({ text }: { text: string | null }) {
  const last = useRef(text)
  if (text) last.current = text
  const band = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (text) flash(band.current)
  }, [text])
  return (
    <Collapse open={!!text}>
      <Notice eventId={noticeKey("foot-error", location.pathname, location.hash, text)} ref={band} className="band tone calm-note" role="alert">
        <div className="in meta" style={{ paddingBlock: 12 }}>
          {last.current}
        </div>
      </Notice>
    </Collapse>
  )
}

/** Le volet à côté du fil (navigateur intégré) : il s'ouvre et se referme en glissant, le fil se partage en douceur.
 * `split` : la page est partagée (vrai aussi pendant que le volet se referme). */
export function useSplit(open: boolean) {
  const [split, setSplit] = useState(open)
  if (open && !split) setSplit(true)
  return [split, () => setSplit(false)] as const
}

export function SidePane({ side, onGone }: { side?: ReactNode; onGone: () => void }) {
  const still = useReducedMotion()
  const hidden = { flexGrow: 0, flexBasis: '0%', minHeight: '0%', opacity: 0 }
  return (
    <AnimatePresence initial={false} onExitComplete={onGone}>
      {side && (
        <motion.aside
          key="side"
          className="page-side"
          initial={still ? false : hidden}
          animate={{ flexGrow: 1, flexBasis: '50%', minHeight: '45%', opacity: 1 }}
          exit={still ? { opacity: 0, transition: { duration: 0 } } : hidden}
          transition={spring}
        >
          {side}
        </motion.aside>
      )}
    </AnimatePresence>
  )
}

function BackButton({ kicker, onClick, label }: { kicker: string; onClick: () => void; label: string }) {
  return (
    <button className="back" onClick={onClick} aria-label={label}>
      <span aria-hidden>
        <Icon name="chevron" dir="left" />
      </span>
      <span className="meta" aria-hidden>
        {kicker}
      </span>
    </button>
  )
}

/** Page plein écran dans la couleur du projet. Glisser vers la droite = retour ; vers la gauche = la page suivante, s'il y en a une (onSwipeLeft). */
export function Shell({
  slot,
  kicker,
  title,
  meta,
  children,
  foot,
  side,
  dock,
  float,
  edge,
  bodyRef,
  onSwipeLeft,
  actions,
  headerControls,
  underHeader,
  scrollHeading = false,
  sessionLayout = false,
  liveNote,
  identity = false,
}: {
  slot: string
  kicker: string
  title: ReactNode
  meta?: ReactNode
  children: ReactNode
  foot?: ReactNode
  /** Volet à côté du fil (navigateur intégré) : la page se partage en deux. */
  side?: ReactNode
  /** Voice control: compact in a session header, otherwise in the existing lower dock. */
  dock?: ReactNode
  /** Bouton qui flotte en bas à droite du fil, au-dessus de la saisie (« du nouveau en bas »). */
  float?: ReactNode
  /** Down the thread's left edge, over it, staying put while it scrolls (weevils next: a session's shrunk side talks). */
  edge?: ReactNode
  /** Le conteneur qui défile (le fil), pour qui doit le garder en bas. */
  bodyRef?: RefObject<HTMLDivElement | null>
  /** La page suivante de la suite des glissés (fil → repos → logiciels) : sans elle, rien ne bouge vers la gauche. */
  onSwipeLeft?: () => void
  /** Icon buttons at the right of the back-button row (pause, run now…). */
  actions?: ReactNode
  /** Compact session controls beside the existing back button. */
  headerControls?: ReactNode
  /** Opened from the header (a session's model and effort): drawn right under it, in the fixed head. */
  underHeader?: ReactNode
  /** Keep only navigation fixed; long session context scrolls with its messages. */
  scrollHeading?: boolean
  sessionLayout?: boolean
  /** Session header: one short live line beside the title (never below it: the header does not grow). */
  liveNote?: ReactNode
  /** weevils' own repo: the page wears its band's colour, the recursive gradient (foryou.css .recursive-identity),
   *  not a plain slot, so a conversation opened from that band keeps its colour. */
  identity?: boolean
}) {
  const app = useApp()
  const t = useT(M)
  const heading = useRef<HTMLHeadingElement>(null)
  const page = useRef<HTMLDivElement>(null)
  // A screen of the lateral chain (repos, previews): it lives in its drawer, which moves it; back pushes the drawer away.
  const lateral = useLateral()
  const back = lateral ? lateral.close : app.back
  useEffect(() => {
    // A box already ready to write in (a new conversation's) keeps the focus; else the heading takes it.
    const writing = document.activeElement?.matches('textarea, input') && page.current?.contains(document.activeElement)
    if (!lateral && !writing) heading.current?.focus({ preventScroll: true })
  }, [lateral])
  usePageChrome(slot, page, !lateral, identity ? (IDENTITY as Record<string, string>)['--c'] : undefined)
  const [split, unsplit] = useSplit(!!side)
  const details = (
    <>
      <h1 ref={heading} tabIndex={-1} className="h2" style={{ margin: 0 }}>
        {title}
      </h1>
      {meta && <div className="meta" style={{ marginTop: 4 }}>{meta}</div>}
    </>
  )
  return (
    <motion.div
      ref={page}
      className={`${split ? 'page split' : 'page'}${sessionLayout ? ' session-page' : ''}${identity ? ' recursive-identity' : ''}`}
      style={identity ? IDENTITY : color(slot)}
      {...(lateral
        ? {}
        : {
            variants: slide,
            initial: 'enter',
            animate: 'shown',
            exit: 'leave',
            transition: spring,
            drag: 'x' as const,
            dragDirectionLock: true,
            dragConstraints: { left: 0, right: 0 },
            dragElastic: { left: onSwipeLeft ? 0.18 : 0, right: 0.9 },
            dragSnapToOrigin: true,
          })}
      onDragEnd={lateral ? undefined : (_, info) => {
        if (info.offset.x > 110 || info.velocity.x > 600) {
          markSeen('g-back')
          back()
        } else if (onSwipeLeft && (info.offset.x < -90 || info.velocity.x < -600)) onSwipeLeft()
      }}
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : kicker}
    >
      <div className="page-head band tone">
        <div className="in">
          {!kicker && !sessionLayout && !actions ? null : sessionLayout ? (
            <div className="session-header-row">
              <BackButton kicker={kicker} onClick={back} label={t.back(kicker)} />
              <div className="session-header-controls">{headerControls}{actions}</div>
              {dock && <div className="session-header-voice">{dock}</div>}
            </div>
          ) : actions ? (
            <div className="page-acts">
              <BackButton kicker={kicker} onClick={back} label={t.back(kicker)} />
              <div className="chars">{actions}</div>
            </div>
          ) : (
            <BackButton kicker={kicker} onClick={back} label={t.back(kicker)} />
          )}
          {sessionLayout && <div className="session-context-row"><button className="session-context" title={typeof title === 'string' ? title : undefined} onClick={() => { bodyRef?.current?.scrollTo({ top: 0, behavior: 'smooth' }); heading.current?.focus({ preventScroll: true }) }}>{title}</button>{liveNote}</div>}
          {!scrollHeading && details}
        </div>
        {underHeader}
      </div>
      <div className="page-cols">
        <div className={dock && !sessionLayout && !foot ? 'page-main no-foot' : 'page-main'}>
          <div ref={bodyRef} className="page-body" data-scroll>
            {scrollHeading && <div className="in session-heading">{details}</div>}
            {children}
            <div className="fill" />
          </div>
          {dock && !sessionLayout && <div className="page-dock">{dock}</div>}
          {edge && <div className="page-edge">{edge}</div>}
          {float && <div className={foot ? 'page-float' : 'page-float no-foot'}>{float}</div>}
          {foot && <div className="page-foot">{foot}</div>}
        </div>
        <SidePane side={side} onGone={unsplit} />
      </div>
    </motion.div>
  )
}

