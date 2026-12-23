import { sourceAccessIssue, sourceForSession } from './source-access'
import ToolM from '../i18n/codex-tools'
import { interceptModelControl } from '../model-controls'
import { withoutMachinePrefix } from '../../shared/machine-prefix.ts'
import { sessionNoticeKey } from '../../shared/notices.ts'
import { firstSentence, isLongBrief } from '../../shared/brief-say.ts'
import { autoBriefTitle, nightTask } from '../../shared/auto-brief.ts'
import { flowParagraph } from './diagram'
import { DiagramBlock, DiagramView, isDiagram } from './diagram-view'
import { dismissNotice } from './notice-store'
import { AnimatePresence, motion, type Transition } from 'motion/react'
import { Fragment, createContext, memo, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { api } from '../api'
import { useCaptureSuggestion } from './capture-suggestion'
import { SuggestLens, type LensPlace } from './suggest-lens'
import type { SuggestMode } from '../../shared/suggest-mode.ts'
import { pasteFiles, useDropTarget } from './file-drop'
import type { Author, Message, Session, Tool, Win } from '../../shared/api.ts'
import { EngineHandover, handovers } from './engine-handover.tsx'
import { celebrateWin } from './celebrate'
import { useApp } from './app-context'
import { appScheme, attachmentUrl, chipLabel, chipLabels, type ChipId, dur, inline, isCommand, status, step, userText, userPhotos, userCaption, withoutRequestIds } from './format'
import { maskSecrets, SECRET_MARK } from '../../shared/secrets.ts'
import { SecretChip } from './secret'
import { markSecrets } from './secret-store'
import { blocks, spans, type Block, type ListItem } from './md'
import { copyText, useLongPress } from './copy'
import { nativeSelection } from './ask'
import { markSeen } from './hints'
import { flash, reveal, when } from './follow'
import { quotedReplies, type Quote } from './reply-quote'
import { usePresence } from './presence'
import { PAUSE_MS, fallbackLine, folds, overnight, timeLabel, type Fold } from './thread-calm'
import C from '../i18n/copy'
import { tr, useLang, useT } from '../i18n'
import { scrollParent, useScrollBack } from './scroll-back'
import M from '../i18n/bits'
import CM from '../i18n/camera'
import { hold, heldNow, useHeld, withHeld, type CaptureTo } from './held-capture'
import PM from '../i18n/plain-steps'
import { actionTitle, clusters, clusterLine, groupLine } from './plain-steps'
import D from '../i18n/devil'
import TM from '../i18n/thread'
import { threadsOn } from './threads-on'
import { isUnread, useSeen } from './seen'
import { AutoMark, G, Icon } from './icons'
import { appendTranscript, cancelDictation, mountBox, startDictation, stopDictation, useDictation, useDictationSends } from './dictation'
import { AppLink, ChatCopyLink, LivingLink, appLink, chatCopyLink, livingLink } from './living-link'
import { LinkMark, Marked } from './link-mark'
import { isBareLabel, shortLink } from '../../shared/link-brands'
import { autoOfSession, slotOf } from './auto-model'
import { LiveBlock, Words, useFresh } from './convo/live'
import { Arrive, QueueTag, Reply, continues, isAhead, isStandIn, useMine, useWatched, type MineState } from './convo/thread'
import { personalMessage } from './pending'
import { Done, LIFE_OUT, Presence, Rolling, useTurnEnd } from './convo/presence'
import { namesVoice } from './convo/speakers'
import { openOut } from './out-link'

/** Ressort commun : léger dépassement, pour que les bandes aient de l'inertie. */
export const spring: Transition = { type: 'spring', stiffness: 420, damping: 32, mass: 0.9 }

/** Dépliage en hauteur : ce qui est en dessous est poussé en douceur. */
/** Sans animation : une bascule qui doit être immédiate. */
export const INSTANT: Transition = { duration: 0 }

export function Collapse({ open, children, id, transition = spring }: { open: boolean; children: ReactNode; id?: string; transition?: Transition }) {
  return (
    // La sortie reçoit la transition du rendu qui ferme (via custom) : un élément qui sort garde sinon ses anciennes props.
    <AnimatePresence initial={false} custom={transition}>
      {open && (
        <motion.div
          key="c"
          id={id}
          className="clip"
          custom={transition}
          variants={{ exit: (t: Transition) => ({ height: 0, opacity: 0, transition: t }) }}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit="exit"
          transition={transition}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Apparition d'un élément ajouté à une liste (nouvelle session, nouveau message). */
/** instant: shown as it is, never unfolding (older messages coming in above what you read: nothing may move). */
export function Appear({ children, instant = false }: { children: ReactNode; instant?: boolean }) {
  return (
    <motion.div className="clip" initial={instant ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring}>
      {children}
    </motion.div>
  )
}

/** auto: the session runs for an automation; working, it shows AutoMark instead of the green star. */
export function StatusChar({ s, auto = false }: { s: Session['status']; auto?: boolean }) {
  if (auto && s === 'working') return <AutoMark />
  return (
    <span className={s === 'working' ? 'spin fluo' : undefined}>
      <G c={status[s].ch} />
    </span>
  )
}

/** Long message de l'utilisateur : replié au-delà de quelques lignes, un geste pour tout lire. */
function Clamp({ text, full = false }: { text: string; full?: boolean }) {
  const t = useT(M)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const long = !full && text.length > 420
  return (
    <>
      <div ref={box} className={`text ${long && !open ? 'clamp' : ''}`}>
        <Rich text={text} code={false} />
      </div>
      {long && (
        <button
          className="link small living lk-look"
          onClick={() => {
            setOpen((v) => !v)
            // Déplié : la suite (ou, replié, le message) sous les yeux, du plus petit défilement.
            requestAnimationFrame(() => reveal(box.current, { block: 'nearest', flash: false }))
          }}
        >
          {open ? t.showLess : t.readAll}
        </button>
      )}
    </>
  )
}

/** A brief weevboss (or another agent) sent into a session: a long one reads as one spoken line, like a manager to a
 *  colleague (its --say line, else one written for it, else its first sentence); the whole brief is one tap away. */
function Brief({ text, say, full }: { text: string; say?: string; full?: boolean }) {
  const t = useT(M)
  const [open, setOpen] = useState(false)
  if (!isLongBrief(text)) return <Clamp text={text} full={full} />
  return (
    <>
      {open ? <Clamp text={text} full /> : <div className="text brief-say">{say || firstSentence(text)}</div>}
      <button type="button" className="link small living lk-look" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? t.showLess : t.fullBrief}
      </button>
    </>
  )
}

/** Le logo officiel de l'outil (tracés Simple Icons, CC0), monochrome : currentColor, donc noir en clair et blanc en sombre, à la taille d'un glyphe. */
const LOGO: Record<string, string> = {
  claude: 'm4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z',
  codex: 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z',
}

export function ToolIcon({ tool, size = 15 }: { tool: string; size?: number }) {
  const d = LOGO[tool]
  if (!d) return <span className="tool-svg">{tool.slice(0, 2)}</span>
  return (
    <svg className="tool-svg" width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d={d} fill="currentColor" />
    </svg>
  )
}

export function SessionRow({ session }: { session: Session }) {
  const { push, now, snap } = useApp()
  const t = useT(M) // libellé d'état et durée suivent la langue
  useSeen()
  const unread = isUnread(session)
  // A turn that ended on a question is at rest like any other (D-47): weevboss brings what is still open.
  const st = status[session.status]
  const waiting = session.status === 'needs_user'
  const ref = session.status === 'working' && session.workStartedAt ? session.workStartedAt : session.lastActivityAt
  // Un seul texte, en entier : la question qui t'attend, sinon l'activité en cours quand ça travaille, sinon le titre.
  const act = waiting && session.attention ? session.attention : session.status === 'working' ? session.now : undefined
  const text = session.title
  const cut = session.status === 'interrupted'
  // Threads on: the row is a conversation, whatever engine carries it now; no tool, no relay on it.
  const thread = threadsOn(snap) && !!session.thread
  const when = dur(now - (cut ? (session.interrupted?.at ?? session.lastActivityAt) : session.status === 'done' ? session.lastActivityAt : ref))
  const row = (
    <button
      className={`row ${waiting ? 'tone' : ''} ${cut ? 'cut' : ''} ${session.status === 'working' ? 'live' : ''} ${unread ? 'unread' : ''}`}
      onClick={() => push({ kind: 'session', id: session.id })}
      aria-label={t.rowAria(thread ? '' : session.tool, session.title, st.label, act, session.background > 0 ? `${when}, ${t.background(session.background)}` : when)}
      title={act ? session.title : undefined}
    >
      <span className="in line" aria-hidden>
        <span className="st">
          <StatusChar s={session.status} auto={!!autoOfSession(snap, session.id)} />
        </span>
        {/* Threads on, a row has no tool icon: no empty column either, the title sits right by its state. */}
        {!thread && (
          <span className="tool-ic">
            <ToolIcon tool={session.tool} />
          </span>
        )}
        <span className="title wrap">
          <span className="session-name">{unread && <span className="dot" aria-hidden />}{text}</span>
          {/* A session that carried on another one at its usage limit: its engine's logo says it, no « relay » word. */}
        </span>
        <span className="act">{when}</span>
      </span>
    </button>
  )
  return <div className="session-item">
    {waiting && session.ask ? <div className="cut-wrap ask-wrap">{row}<AskButton session={session} /></div>
      : cut ? <div className="cut-wrap">{row}<ResumeButton session={session} /></div> : row}
  </div>
}

/** L'action rapide d'une session qui attend : ouvrir son lien, lui coller le presse-papiers, ou lui répondre. */
export function AskButton({ session }: { session: Session }) {
  const { push } = useApp()
  const t = useT(M)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ask = session.ask!
  const label = ask.kind === 'link' ? t.askLink : ask.kind === 'paste' ? t.askPaste : t.askReply
  const go = async () => {
    setErr(null)
    if (ask.kind === 'link' && ask.url) return void openOut(ask.url)
    if (ask.kind !== 'paste') return push({ kind: 'session', id: session.id })
    setBusy(true)
    try {
      // Dans le geste : iOS propose « Coller », rien n'est lu sans l'accord de l'utilisateur.
      const text = (await navigator.clipboard.readText()).trim()
      if (!text) throw new Error(t.clipboardEmpty)
      if (interceptModelControl(session.id, text)) return
      const r = await api.send(session.id, text)
      dismissNotice(sessionNoticeKey(session))
      push({ kind: 'session', id: r.id })
    } catch (e) {
      // Presse-papiers refusé ou vide : la conversation s'ouvre, on y colle soi-même.
      setErr((e as Error).message)
      push({ kind: 'session', id: session.id })
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className={`resume ask living ${ask.kind === 'link' ? 'lk-web' : ask.kind === 'paste' ? 'lk-do' : 'lk-open'}`} onClick={() => void go()} disabled={busy} aria-label={err ?? t.askAria(label, ask.text)} title={err ?? ask.text}>
      {label}
    </button>
  )
}

/** Relance une session coupée (--resume et un message qui la renvoie à son travail), puis ouvre son fil. A coloured
 *  link, never a pill (2026-12-05): `label` when it sits inside a sentence (the paused band). */
export function ResumeButton({ session, onError, stay, label }: { session: Session; onError?: (e: string) => void; stay?: boolean; label?: string }) {
  const { push, snap } = useApp()
  const sourceIssue = sourceAccessIssue(sourceForSession(snap.projects, session))
  const t = useT(M)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    if (sourceIssue || busy) return
    setBusy(true)
    setErr(null)
    onError?.('')
    try {
      const r = await api.resume(session.id)
      dismissNotice(sessionNoticeKey(session))
      if (!stay) push({ kind: 'session', id: r.id })
    } catch (e) {
      const m = (e as Error).message
      setErr(m)
      onError?.(m)
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className="resume living lk-do" onClick={() => void go()} disabled={busy || !!sourceIssue} aria-busy={busy || undefined} aria-label={t.resumeAria(session.title)} title={err ?? sourceIssue ?? undefined}>
      {label ?? t.resume}
    </button>
  )
}

/** Ligne pleine largeur : un caractère-icône, un texte, une flèche. */
export function Line({
  ch,
  children,
  meta,
  onClick,
  className = '',
  label,
  disabled,
  go = '→',
  value,
}: {
  ch?: ReactNode
  children: ReactNode
  meta?: ReactNode
  /** The current value, on the right of the label (« theme   light »): a setting read at a glance, never a sentence. */
  value?: ReactNode
  onClick?: () => void
  className?: string
  label?: string
  disabled?: boolean
  go?: string | null
}) {
  return (
    <button className={`row ${className}`} onClick={onClick} aria-label={label} disabled={disabled}>
      <span className="in">
        {ch != null && (
          <span className="st" aria-hidden>
            <G c={ch} />
          </span>
        )}
        <span className="stack-text">
          <span className="ellipsis">{children}</span>
          {meta && <span className="meta ellipsis">{meta}</span>}
        </span>
        {value != null && value !== '' && <span className="val">{value}</span>}
        {go && !disabled && (
          <span className="go" aria-hidden>
            <G c={go} />
          </span>
        )}
      </span>
    </button>
  )
}

export interface Attachment {
  name: string
  type: string
  /** Base64 sans préfixe, image déjà réduite. */
  data: string
}

/** Photo du téléphone réduite (côté long ≤ 1600 px, JPEG) : légère à envoyer, lisible par l'agent. */
const MAX_FILE = 32 * 1024 * 1024

/** Fichier envoyé tel quel (PDF, zip, doc…). */
async function raw(file: File): Promise<Attachment> {
  if (file.size > MAX_FILE) throw new Error(tr(M).tooBig(file.name))
  const buf = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { name: file.name, type: file.type || 'application/octet-stream', data: btoa(bin) }
}

/** A file from the computer, ready to send: photos made lighter, anything else as it is. */
export const toAttachment = (file: File) => (file.type.startsWith('image/') ? shrink(file) : raw(file))

async function shrink(file: File): Promise<Attachment> {
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * k)
    canvas.height = Math.round(bmp.height * k)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const url = canvas.toDataURL('image/jpeg', 0.85)
    return { name: file.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) }
  } catch {
    // Format que le navigateur ne décode pas : on envoie tel quel.
    const buf = new Uint8Array(await file.arrayBuffer())
    let bin = ''
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return { name: file.name, type: file.type || 'image/jpeg', data: btoa(bin) }
  }
}

/** A computer's keyboard sends with Enter and adds a line with Shift+Enter, in every box to write a message in. A
 * phone or a tablet (a finger as its main pointer) keeps its own way: the on-screen Return adds a line, the send button
 * sends. A computer is anything whose main pointer is not a finger: a mouse, a trackpad, or none reported (some
 * browsers report none). Never while an input method is still composing a word (Japanese, Chinese, accents…). */
export const keyboardSends = () => typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches
export const enterSends = (e: ReactKeyboardEvent<HTMLElement>) =>
  e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing && e.keyCode !== 229 && keyboardSends()

/** weevils next (next/) only: its box to write in is the roomy one everywhere (several lines, + then mic and send under
 *  the text). Off in the app. */
export const composerLook = { multiline: false }
/** weevils next only: a session's messages carry their author's name too (« you », « claude »…), as weevboss's do. */
export const threadLook = { authorsInSessions: false }

/** What a stop sign's call says back: already, the agent had finished before the tap reached it (nothing was cut). */
export type StopOutcome = { already?: boolean }

/** How long a stop may take to be answered before the sign says so and takes a tap again. */
export const STOP_ANSWER_MS = 10_000
/** How long the agent may still be seen working after a stop that was answered before the sign says so. */
export const STOP_SEEN_MS = 8_000

/** The stop sign's tap (docs/next-interaction.md « Stop »): it answers at once (pressed, then « Stopping… », a slow pulse
 *  on the sign itself), once per tap; the turn then visibly ends (the caller takes the sign away, the thread says
 *  « Stopped »). Every other outcome is one short line under the box, never silence: the agent had already finished, the
 *  stop failed or got no answer (10 s), or the agent still works 8 s after it (the sign takes a tap again). */
export function useStopSign(onStop: (() => void | Promise<void | StopOutcome>) | undefined, say: (m: string | null) => void) {
  const t = useT(M)
  const [stopping, setStopping] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const live = useRef(onStop)
  live.current = onStop
  const tries = useRef(0)
  // The agent seen stopped: the caller takes the sign away, its state goes with it.
  useEffect(() => {
    if (onStop) return
    clearTimeout(timer.current)
    setStopping(false)
  }, [onStop])
  useEffect(() => () => clearTimeout(timer.current), [])
  const tap = () => {
    if (stopping || !onStop) return
    const n = ++tries.current
    setStopping(true)
    say(null)
    const again = (m: string) => {
      if (tries.current !== n) return
      clearTimeout(timer.current)
      setStopping(false)
      say(m)
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => again(t.stopNoAnswer), STOP_ANSWER_MS)
    void Promise.resolve(onStop()).then(
      (r) => {
        if (tries.current !== n) return
        clearTimeout(timer.current)
        if (r && r.already) return again(t.stopAlready)
        // Still working a while after: say it, and the sign takes a tap again.
        timer.current = setTimeout(() => { if (live.current) again(t.stopStill) }, STOP_SEEN_MS)
      },
      (e: Error) => again(t.stopFailed(e?.message || t.stopNoAnswer)),
    )
  }
  return { stopping, tap }
}

// ---- The box alive (convo/composer.css): what moves in it, and when it may take the focus by itself.
import './convo/life.css'
import './convo/composer.css'
import { elapsedSeconds, readLevels, useDictationLevel } from './dictation'

/** The person asked for less motion: nothing moves by script (the CSS stills the rest). */
const lessMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

/** A box takes the focus by itself only when nothing else holds the person: no other field being written in, no
 *  dialog over it, no selection open (being copied), and the box in sight. */
function mayTakeFocus(form: HTMLFormElement): boolean {
  const a = document.activeElement
  if (a && a !== document.body && !form.contains(a) && a.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false
  const sel = typeof getSelection === 'function' ? getSelection() : null
  if (sel?.type === 'Range' && !(sel.anchorNode && form.contains(sel.anchorNode))) return false
  for (const d of document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')) {
    if (!d.contains(form) && d.getClientRects().length) return false
  }
  const r = form.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight
}
/** Boxes that show in the same moment (a list of them) can't tell which one is in front: none takes the focus. */
let showing: (() => void)[] = []
function askFocus(take: () => void): () => void {
  showing.push(take)
  if (showing.length === 1) queueMicrotask(() => { const all = showing; showing = []; if (all.length === 1) all[0]() })
  return () => { showing = showing.filter((t) => t !== take) }
}

function RecordingTime() {
  const [seconds, setSeconds] = useState(elapsedSeconds)
  useEffect(() => {
    const timer = setInterval(() => setSeconds(elapsedSeconds()), 500)
    return () => clearInterval(timer)
  }, [])
  return <span role="timer">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
}

const HISTORY = 32
/** The mic while it records: four square bars, one per band of the voice, as tall as what the recording hears
 *  (dictation.ts reads its own stream). About thirty looks a second, written straight on the bars (scaleY, nothing
 *  re-renders), riding the page's frames: hidden, the tab gives none and the loop rests. */
function MicLevel() {
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  useEffect(() => {
    const levels = [0, 0, 0, 0]
    const history = Array<number>(HISTORY).fill(0)
    const shown: string[] = []
    const paint = (v: number, i: number) => {
      const s = `scaleY(${(0.14 + 0.86 * v).toFixed(2)})`
      const bar = bars.current[i]
      if (bar && s !== shown[i]) { bar.style.transform = s; shown[i] = s }
    }
    let sampled = 0
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last < 30 || !readLevels(levels)) return
      last = now
      levels.forEach((v, i) => paint(v, HISTORY + i))
      // Leave two seconds of speech behind the four live bands. No extra reads of the microphone.
      if (now - sampled >= 60) {
        sampled = now
        history.shift()
        history.push(Math.pow(Math.max(...levels), 3))
        history.forEach(paint)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  const bar = (i: number) => <span key={i} ref={(el: HTMLSpanElement | null) => { bars.current[i] = el }} />
  return <span className="mic-wave" aria-hidden>
    {Array.from({ length: HISTORY }, (_, i) => bar(i))}
    <span className="mic-level">{[0, 1, 2, 3].map((i) => bar(HISTORY + i))}</span>
  </span>
}

export function Composer({
  placeholder,
  label,
  onSend,
  onAttach,
  onFocus,
  prompt: _prompt,
  className = 'tone',
  disabled,
  voice = true,
  draft,
  formRef,
  sayErrors = false,
  horizontal = false,
  multiline = composerLook.multiline,
  captureSuggestions = false,
  draftKey,
  captureTo,
  autoFocus = false,
  onStop,
  tools,
  apart = false,
  suggest,
  lens,
}: {
  placeholder: string
  label: string
  onSend: (text: string) => void | Promise<void>
  /** Envoi avec des photos ; sans lui, pas de bouton photo. */
  onAttach?: (text: string, files: Attachment[]) => void | Promise<void>
  onFocus?: () => void
  prompt?: ReactNode
  className?: string
  disabled?: boolean
  /** One tap to record, then choose whether to edit, send or discard the dictation. */
  voice?: boolean
  /** Texte posé dans le champ de l'extérieur (dictée par le logo) ; n change à chaque nouveau texte. */
  draft?: { text: string; n: number; reset?: boolean }
  /** Pour envoyer depuis l'extérieur (troisième tap sur le logo). */
  formRef?: React.RefObject<HTMLFormElement | null>
  /** Un envoi refusé dit pourquoi sur la ligne au-dessus du champ (sinon l'appelant l'affiche lui-même). */
  sayErrors?: boolean
  /** Native one-line horizontal editor, isolated from page swipe gestures. */
  horizontal?: boolean
  /** A roomy box (weevils next): several lines, growing with the text up to half the screen. */
  multiline?: boolean
  /** Stable identity for a draft across title and locale changes. */
  draftKey?: string
  /** Offer pasted/authorized clipboard images before attaching them. */
  captureSuggestions?: boolean
  /** Where this box sends a capture from next's camera (held-capture.ts): with it, a held capture sits in the box as a
   *  small square and goes with the next message. */
  captureTo?: CaptureTo
  /** Ready to write as soon as it shows (a new conversation opened by its « + »). */
  autoFocus?: boolean
  /** Given only while this conversation's agent is working: a small stop sign left of the mic interrupts its turn
   *  (the runtime's own interrupt, never a message). */
  onStop?: () => void | Promise<void | StopOutcome>
  /** A box's own buttons, after the files' « + » (a side talk's « obliterated » switch). */
  tools?: ReactNode
  /** Each message leaves at once, never after the one before it: where `onSend` only ends when the answer is there (an
   *  automation's talk), so a second message is never held in the box's own line (the server answers them in order). */
  apart?: boolean
  /** Replies suggested inside the empty box (weevboss's: server/reply-suggestions.ts). Shown only while nothing is
   *  written, attached or recorded; a tap puts one in the box, to send as is or to change first. */
  suggest?: { items: string[]; onPick: (i: number) => void; onShown?: () => void }
  /** The suggestions' lens, a bulb left of the « + » (src/ui/suggest-lens.tsx): off, auto, entrepreneur, learner. */
  lens?: { mode: SuggestMode; onChoose: (m: SuggestMode) => void }
}) {
  const t = useT(M)
  const tc = useT(CM)
  const heldAny = useHeld()
  const held = captureTo && !disabled ? heldAny : null
  // Le texte en cours survit à un rechargement (mise à jour automatique de l'app, public/sw.js) : gardé dans l'onglet,
  // par champ (son libellé), effacé à l'envoi.
  const key = `weevils-draft:${draftKey ?? label}`
  const readDraft = (k: string) => {
    try {
      return sessionStorage.getItem(k) ?? ''
    } catch {
      return ''
    }
  }
  // Le brouillon appartient à une clé (id de session) : si la clé change alors que le composer reste monté, on recharge
  // le brouillon de la nouvelle conversation, jamais le texte de la précédente.
  const [draftState, setDraftState] = useState(() => ({ key, text: readDraft(key) }))
  if (draftState.key !== key) setDraftState({ key, text: readDraft(key) })
  const text = draftState.key === key ? draftState.text : readDraft(key)
  const keyRef = useRef(key)
  keyRef.current = key
  const setText = (v: string | ((cur: string) => string)) =>
    setDraftState((s) => (s.key === keyRef.current ? { key: s.key, text: typeof v === 'function' ? v(s.text) : v } : s))
  useEffect(() => {
    try {
      if (draftState.text) sessionStorage.setItem(draftState.key, draftState.text)
      else sessionStorage.removeItem(draftState.key)
    } catch {
      /* stockage indisponible */
    }
  }, [draftState])
  const field = useRef<HTMLInputElement | HTMLTextAreaElement>(null)
  // Text with line breaks always gets the roomy box, wherever it came from (a paste, a restored draft).
  const roomy = multiline || text.includes('\n')
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    const at = caret.current
    if (at === null || !field.current) return
    caret.current = null
    field.current.focus()
    field.current.setSelectionRange(at, at)
  }, [roomy, text])
  useEffect(() => { if (autoFocus) field.current?.focus({ preventScroll: true }) }, [autoFocus])
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState<Attachment[]>([])
  const dictation = useDictation()
  const rec = voice && !disabled ? dictation : 'off'
  const dictating = rec !== 'off'
  const delivering = useRef(false)
  const willSend = useDictationSends()
  const [err, setErr] = useState<string | null>(null)
  const stop = useStopSign(onStop, setErr)
  const picker = useRef<HTMLInputElement>(null)
  const capture = useCaptureSuggestion(captureSuggestions && !!onAttach && !disabled)
  const canVoice = voice && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  // The roomy box grows with the text, measured before the frame is painted: never a frame at the old height with the
  // new line hidden, then a jump. Its height is set at once, not eased: an eased height would fight this measure at
  // each key and move the thread above for a while after every line (and height never moves in this app).
  // Suggested replies show in the box while it is empty (and nothing is attached, held or recorded): the field gives
  // them the room of its empty lines, so the box keeps its height when they come and go (next.css).
  // The lens's choices, when the box has no room beside the bulb, take the suggestions' row while they are open.
  const [lensPlace, setLensPlace] = useState<LensPlace | null>(null)
  const quiet = !text && !files.length && !held && rec === 'off' && !disabled
  const suggesting = !!suggest?.items.length && quiet && lensPlace !== 'row'
  const pickSuggestion = (i: number) => {
    const s = suggest?.items[i]
    if (!s) return
    caret.current = s.length
    setText(s)
    suggest.onPick(i)
  }
  useEffect(() => { if (suggesting) suggest?.onShown?.() }, [suggesting, suggest])
  useLayoutEffect(() => {
    const box = field.current
    if (!roomy || !box) return
    box.style.height = 'auto'
    box.style.height = `${Math.min(box.scrollHeight, innerHeight * 0.45)}px`
  }, [roomy, text, suggesting, lensPlace])
  useEffect(() => {
    if (draft?.reset) setText('')
    else if (draft?.text) setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, '')} ${draft.text}` : draft.text))
  }, [draft?.n])

  // Messages leave in the order they were sent, even when one waits on an upload; the box is free meanwhile.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const inFlight = useRef(0)
  const [sending, setSending] = useState(0)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  // The arrow fires once as the message leaves: a short move up, and back, in the frame the box empties.
  const sendBtn = useRef<HTMLButtonElement>(null)
  const fire = () => {
    const arrow = sendBtn.current?.firstElementChild
    if (!arrow || typeof arrow.animate !== 'function' || lessMotion()) return
    arrow.animate([{ transform: 'none', easing: OUT }, { transform: 'translateY(-5px)', offset: 0.4, easing: OUT }, { transform: 'none' }], { duration: 300 })
  }
  // During transcription the spinner holds the arrow's place. Fire when the normal arrow returns.
  const fireOnReturn = useRef(false)
  useLayoutEffect(() => {
    if (!dictating && fireOnReturn.current) {
      fireOnReturn.current = false
      fire()
    }
  }, [dictating])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const form = e.currentTarget as HTMLFormElement
    if (busy || disabled || (dictating && !delivering.current)) return
    // On a phone the keyboard closes; on a computer the box keeps the focus, to write the next message at once.
    if (!keyboardSends()) (document.activeElement as HTMLElement | null)?.blur?.()
    // Use the live value: mobile IME may commit its final characters on blur.
    const original = field.current?.value ?? text
    const typed = original.trim()
    const sent = files
    const sentHeld = held
    const sentKey = key
    if (!typed && !sent.length && !sentHeld) return
    // The box empties now, in this very event: never after the server's answer, a later render or an upload. The
    // thread shows the message at once (its pending bubble); the outbox keeps it across a reload. A second submit
    // event from the same tap finds the box already empty.
    flushSync(() => { setText(''); setFiles([]); setErr(null); setSending((n) => n + 1) })
    if (dictating) fireOnReturn.current = true
    else fire()
    // On a computer the caret is back in the box at once, even when the arrow was clicked (it took the focus).
    if (keyboardSends()) {
      const a = document.activeElement, box = field.current
      if (box && a !== box && (!a || a === document.body || form.contains(a))) box.focus({ preventScroll: true })
    }
    if (sentHeld) hold(null)
    const go = async () => {
      try {
        // A held capture goes first to the library, then with this message (its path, or the picture itself).
        const out = sentHeld && captureTo ? await withHeld(sentHeld, typed, captureTo, sent) : { text: typed, files: sent }
        if (out.files.length && onAttach) await onAttach(out.text, out.files)
        else await onSend(out.text)
      } catch (e) {
        // Truly not sent: everything comes back in the box, before whatever was typed since, with a quiet error.
        const back = (cur: string) => (cur.trim() ? `${original.replace(/\s+$/, '')} ${cur}` : original)
        if (alive.current && keyRef.current === sentKey) setText(back)
        else {
          try { sessionStorage.setItem(sentKey, back(sessionStorage.getItem(sentKey) ?? '')) } catch { /* stockage indisponible */ }
        }
        if (alive.current) setFiles((cur) => [...sent, ...cur])
        if (sentHeld && !heldNow()) hold(sentHeld)
        if (sayErrors && alive.current) setErr((e as Error).message || tr(M).sendFailed)
        flash(form)
      } finally {
        if (alive.current) setSending((n) => n - 1)
      }
    }
    // Nothing ahead: it leaves now, inside the gesture (a preview's capture needs it); otherwise after the one ahead.
    const run = inFlight.current && !apart ? queue.current.then(go) : go()
    inFlight.current++
    queue.current = run.catch(() => undefined).finally(() => { inFlight.current-- })
  }

  const pick = async (list: FileList | readonly File[] | null) => {
    if (!list?.length) return
    setBusy(true)
    try {
      const got = await Promise.all([...list].map(toAttachment))
      setFiles((f) => [...f, ...got])
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
      if (picker.current) picker.current.value = ''
    }
  }

  // Pasted or dropped from the computer (a screenshot, a copied image, files from the desktop): attached at once, like
  // the + button, and sent only with the message. The pasted image is remembered, so weevboss's clipboard offer
  // doesn't propose it again.
  const canTake = !!onAttach && !disabled && !dictating
  const take = (list: File[]) => {
    if (!canTake) return
    setErr(null)
    for (const f of list) if (f.type.startsWith('image/')) capture.remember(f)
    void pick(list)
  }
  // Several lines pasted in a one-line box (a log, some code, a long note from the computer) keep their line breaks: the
  // box grows into the roomy one for this draft (roomy below) rather than flattening the text into one line.
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (rec === 'wait' && willSend) return
    if (canTake && pasteFiles(e, take, () => setErr(t.dragFilesInstead))) return
    const pastedText = e.clipboardData.getData('text/plain')
    if (roomy || !/\n/.test(pastedText.trim())) return
    e.preventDefault()
    const el = e.currentTarget
    const at = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? at
    caret.current = at + pastedText.length
    setText(el.value.slice(0, at) + pastedText + el.value.slice(end))
  }
  const formEl = useRef<HTMLFormElement | null>(null)
  useDropTarget(formEl, take, canTake)

  // On a computer the box in front is ready to write in as it shows (or shows another conversation), without moving
  // the page; never taken from another field, a dialog or a selection. On a phone the keyboard never comes up by itself.
  useEffect(() => {
    if (autoFocus || !keyboardSends()) return
    return askFocus(() => {
      const box = field.current, form = formEl.current
      if (!box || !form || box.disabled || document.activeElement === box || !mayTakeFocus(form)) return
      box.focus({ preventScroll: true })
    })
  }, [key])
  // On a phone, an empty box nobody writes in shows a resting caret where the text will start (convo/composer.css).
  const resting = !keyboardSends() && !text && !disabled && rec === 'off'
  const restCaret = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const bar = restCaret.current, box = field.current
    if (!resting || !bar || !box) return
    const place = () => {
      const cs = getComputedStyle(box)
      const px = (v: string) => parseFloat(v) || 0
      const size = px(cs.fontSize) || 17
      const line = px(cs.lineHeight) || size * 1.25
      const high = Math.round(size * 1.2)
      // A one-line input centres its line in its box; a textarea starts at its top.
      const room = box.tagName === 'INPUT' ? box.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom) : line
      const x = box.offsetLeft + box.clientLeft + px(cs.paddingLeft)
      const y = box.offsetTop + box.clientTop + px(cs.paddingTop) + (room - high) / 2
      bar.style.height = `${high}px`
      bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    }
    place()
    if (typeof ResizeObserver !== 'function') return
    const watch = new ResizeObserver(place)
    watch.observe(box)
    return () => watch.disconnect()
  }, [resting, roomy, !!held])
  // Each file joining the box comes in a beat after the one before (three beats at most); one already there keeps
  // its place and its beat, so it never moves again (its key follows the file, not its rank).
  const joins = useRef(new WeakMap<Attachment, { id: number; lag: number }>())
  const joinCount = useRef(0)
  const joined = (list: Attachment[]) => {
    let fresh = 0
    return list.map((f) => {
      let j = joins.current.get(f)
      if (!j) joins.current.set(f, (j = { id: ++joinCount.current, lag: Math.min(fresh++, 2) * 40 }))
      return { f, ...j, style: j.lag ? { animationDelay: `${j.lag}ms` } : undefined }
    })
  }
  const level = useDictationLevel()
  const leveled = rec === 'on' && level && !lessMotion()

  // The recording belongs to the page (./dictation.ts): it goes on when this box unmounts or shows another
  // conversation, and the words land in the box that stops it.
  useEffect(() => mountBox(key, {
    put: (heard, send) => {
      const add = (cur: string) => appendTranscript(cur, heard)
      if (!send || !formEl.current) return setText(add)
      // Only the explicit arrow can submit while the recording row owns the box.
      flushSync(() => setText(add))
      delivering.current = true
      try { formEl.current?.requestSubmit() } finally { delivering.current = false }
    },
  }), [key])
  const finish = (send: boolean) => {
    if (send && busy) return
    if (keyboardSends()) field.current?.focus({ preventScroll: true })
    stopDictation(key, (m) => {
      if (!alive.current || keyRef.current !== key) return
      setErr(m)
      setTimeout(() => setErr((cur) => (cur === m ? null : cur)), 4000)
    }, send)
  }
  const record = async () => {
    setErr(null)
    // Keep shortcuts local to the box even when several conversations are mounted.
    if (keyboardSends()) field.current?.focus({ preventScroll: true })
    else field.current?.blur()
    try {
      await startDictation(key)
    } catch (e) {
      setErr(/denied|permission|NotAllowed/i.test((e as Error).message + (e as Error).name) ? tr(M).micDenied : (e as Error).message)
    }
  }
  const voiceKey = (e: ReactKeyboardEvent<HTMLFormElement>) => {
    if (!canVoice || disabled || e.nativeEvent.isComposing || e.keyCode === 229) return
    const mod = e.ctrlKey || e.metaKey
    if (!dictating && mod && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault()
      if (!e.repeat) void record()
    } else if (dictating && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancelDictation()
    } else if (dictating && e.key === 'Enter' && !e.shiftKey && !e.altKey && (mod || e.target === field.current)) {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat && rec === 'on') finish(mod)
    }
  }
  const waiting = willSend ? t.transcribingSends : t.transcribing
  const hint = rec === 'wait' ? waiting : rec === 'on' ? t.listening : placeholder

  return (
    <form ref={(node) => { formEl.current = node; if (formRef) formRef.current = node }} className={`composer band ${className}`} aria-busy={busy || sending > 0} data-draft={!!text || !!files.length || !!held} data-suggest={suggesting || (lensPlace === 'row' && quiet) || undefined} onSubmit={submit} onKeyDownCapture={voiceKey}>
      {(files.length > 0 || err) && (
        <div className="in meta attach-line">
          {files.length > 0 && (
            <>
              <span className="attach-thumbs" aria-hidden>
                {joined(files).map(({ f, id, style }) => f.type.startsWith('image/') ? <img key={id} style={style} src={`data:${f.type};base64,${f.data}`} alt="" /> : <span key={id} style={style} className="attach-file ellipsis">{f.name}</span>)}
              </span>
              <span className="strong">
                {t.attached(files.length, files.every((f) => f.type.startsWith('image/')))}
              </span>
              <button type="button" className="link small" onClick={() => setFiles([])}>
                {t.remove}
              </button>
            </>
          )}
          {err && <span>{err}</span>}
        </div>
      )}
      <div className="in">
        {/* No « > » before the field: its width goes to the text. Only the sending star takes that spot. */}
        {(busy || sending > 0) && <span className="prompt" aria-hidden><span className="spin"><Icon name="star" /></span></span>}
        {held && (
          <span className="held-capture">
            <img src={held.url} alt={tc.shot} />
            <button type="button" className="held-off" aria-label={tc.remove} onClick={() => hold(null)}><Icon name="close" /></button>
          </span>
        )}
        {horizontal && !roomy ? (
          <textarea
            ref={(node) => { field.current = node }}
            className="horizontal-editor"
            rows={1}
            wrap="off"
            value={text.replace(/\r?\n/g, ' ')}
            onChange={(e) => setText(e.target.value.replace(/\r?\n/g, ' '))}
            onFocus={onFocus}
            onPaste={onPaste}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return
              e.preventDefault()
              if (!e.shiftKey) return e.currentTarget.form?.requestSubmit()
              if (!keyboardSends()) return
              // Shift+Enter on a computer: a new line, and the box becomes the roomy one that keeps it.
              const box = e.currentTarget, from = box.selectionStart ?? box.value.length, to = box.selectionEnd ?? from
              caret.current = from + 1
              setText(`${box.value.slice(0, from)}\n${box.value.slice(to)}`)
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={hint}
            readOnly={rec === 'wait' && willSend}
            aria-label={label}
            enterKeyHint="send"
            autoComplete="off"
            disabled={disabled}
          />
        ) : roomy ? (
          <textarea
            ref={(node) => { field.current = node }}
            // A roomy box asked for (weevils next) starts one line tall and grows with the text; its look (CSS) may
            // keep a taller resting height. A box made roomy by pasted lines opens on three.
            rows={multiline ? 1 : 3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={onFocus}
            onPaste={onPaste}
            onKeyDown={(e) => {
              if (!enterSends(e)) return
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }}
            placeholder={hint}
            readOnly={rec === 'wait' && willSend}
            aria-label={label}
            autoComplete="off"
            disabled={disabled}
          />
        ) : (
          <input
            ref={(node) => { field.current = node }}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={onFocus}
            onPaste={onPaste}
            placeholder={hint}
            readOnly={rec === 'wait' && willSend}
            aria-label={label}
            enterKeyHint="send"
            autoComplete="off"
            disabled={disabled}
          />
        )}
        {suggesting && (
          // One row under the field's first line; it scrolls sideways on its own, never the page or the side bar.
          <div className="suggest-line" role="group" aria-label={t.suggested} onTouchStart={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            {suggest!.items.map((s, i) => (
              <button key={s} type="button" className="suggest" style={i ? { animationDelay: `${Math.min(i, 3) * 40}ms` } : undefined} onClick={() => pickSuggestion(i)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {resting && <span className="rest-caret" aria-hidden ref={restCaret} />}
        {!dictating && lens && !disabled && <SuggestLens mode={lens.mode} onChoose={lens.onChoose} onPlace={setLensPlace} />}
        {canTake && (
          <>
            <input ref={picker} type="file" multiple hidden onChange={(e) => void pick(e.target.files)} />
            {capture.candidate ? (
              <button type="button" className="tool-btn capture-offer" disabled={busy} aria-label={t.attachClipboardImage} onClick={() => {
                const file = capture.candidate?.file
                capture.clear()
                if (file) void pick([file])
              }}>
                <img src={capture.candidate.url} alt="" />
              </button>
            ) : (
              <button type="button" className="tool-btn" onClick={() => picker.current?.click()} aria-label={t.attachAny}>
                <Icon name="plus" />
              </button>
            )}
          </>
        )}
        {!dictating && tools}
        {!dictating && onStop && (
          <button type="button" className={`tool-btn stop-turn${stop.stopping ? ' stopping' : ''}`} aria-disabled={stop.stopping || undefined}
            aria-label={stop.stopping ? t.stopping : t.stopTurn} title={stop.stopping ? t.stopping : t.stopTurn} onClick={stop.tap}>
            <Icon name="stop" />
          </button>
        )}
        {dictating ? (
          <div className="voice-row">
            {(rec !== 'wait' || willSend) && (
              <button type="button" className="tool-btn voice-cancel" onClick={cancelDictation} aria-keyshortcuts="Escape"
                aria-label={rec === 'wait' ? t.keepUnsent : t.cancelRecording} title={rec === 'wait' ? t.keepUnsent : t.cancelRecording}>
                <Icon name="close" />
              </button>
            )}
            {rec === 'on' ? (
              <>
                <RecordingTime />
                {leveled ? <MicLevel /> : <span className="voice-pulse"><Icon name="mic" /></span>}
                <button type="button" className="tool-btn voice-edit" onClick={() => finish(false)}
                  aria-label={t.stopDictation} title={t.stopDictation} aria-keyshortcuts="Enter">
                  <Icon name="check" />
                </button>
                <button type="button" ref={sendBtn} className="send" onClick={() => finish(true)} disabled={busy}
                  aria-label={t.stopAndSend} title={t.stopAndSend} aria-keyshortcuts="Control+Enter Meta+Enter">
                  <Icon name="arrow" />
                </button>
              </>
            ) : (
              <span className="voice-status" role="status">
                {text && rec === 'wait' && <span className="ellipsis">{waiting}</span>}
                <span className="spin"><Icon name="star" /></span>
              </span>
            )}
          </div>
        ) : (
          <>
            {canVoice && !disabled && (
              <button type="button" className="tool-btn" onClick={() => void record()} aria-label={t.dictate}
                aria-pressed={false} aria-keyshortcuts="Control+Shift+M Meta+Shift+M">
                <Icon name="mic" />
              </button>
            )}
            <button ref={sendBtn} className="send" type="submit" disabled={(!text.trim() && !files.length && !held) || busy || disabled} aria-label={t.send}>
              <Icon name="arrow" />
            </button>
          </>
        )}
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Le fil : la vraie conversation, simplifiée. Toi, l'agent, et ce qu'il fait entre deux réponses.

/** An agent's reply with its structure kept, like a chat app: headings, bold, lists, quotes (with copy), tables that
 * scroll sideways on a phone, short code open with its copy button, long code folded behind « code · n lines ». */
export function Prose({ text }: { text: string }) {
  // Secrets still in clear are masked on the whole text first: « **Password:** x » splits into bold and words later.
  const parts = useMemo(() => blocks(markSecrets(text)), [text])
  return <div className="text md"><Blocks parts={parts} /></div>
}

/** Fenced blocks another part of the app draws itself, registered by that part (```results: src/ui/results.tsx), so
 *  this file imports none of them. Unknown to a client that has not loaded the part: a plain code block. */
export const FENCE_VIEWS = new Map<string, (body: string) => ReactNode>()

function Blocks({ parts }: { parts: Block[] }) {
  return (
    <>
      {parts.map((b, i) =>
        b.kind === 'fold' ? (
          <details key={i} className="md-fold">
            <summary><span className="living lk-look"><Inline text={b.summary} /></span></summary>
            <Blocks parts={b.body} />
          </details>
        ) :
        b.kind === 'heading' ? (
          <p key={i} className={`md-h md-h${b.level}`}><Inline text={b.text} /></p>
        ) : b.kind === 'para' ? (
          flowParagraph(b.text) ? <DiagramView key={i} d={flowParagraph(b.text)!} /> : <p key={i}><Inline text={b.text} /></p>
        ) : b.kind === 'list' ? (
          b.ordered ? (
            <ol key={i} start={b.start}>{b.items.map((it, j) => <Item key={j} item={it} />)}</ol>
          ) : (
            <ul key={i}>{b.items.map((it, j) => <Item key={j} item={it} />)}</ul>
          )
        ) : b.kind === 'quote' ? (
          <blockquote key={i}>
            <Inline text={b.text} />
            <CopyButton text={maskSecrets(b.text)} />
          </blockquote>
        ) : b.kind === 'table' ? (
          <LiveBlock key={i} className="md-table">
            <table>
              <thead><tr>{b.head.map((c, j) => <th key={j}><Inline text={c} /></th>)}</tr></thead>
              <tbody>{b.rows.map((r, j) => <tr key={j}>{b.head.map((_, k) => <td key={k}><Inline text={r[k] ?? ''} /></td>)}</tr>)}</tbody>
            </table>
          </LiveBlock>
        ) : b.kind === 'code' && FENCE_VIEWS.has(b.lang.toLowerCase()) ? (
          <Fragment key={i}>{FENCE_VIEWS.get(b.lang.toLowerCase())!(b.body)}</Fragment>
        ) : b.kind === 'code' && isDiagram(b.lang, b.body) ? (
          <DiagramBlock key={i} lang={b.lang} code={b.body} />
        ) : b.kind === 'code' ? (
          b.body.split('\n').length <= SHORT_CODE ? (
            <LiveBlock key={i} className="md-code">
              <pre className="code mono small"><CodeText code={b.body} /></pre>
              <CopyButton text={maskSecrets(b.body)} />
            </LiveBlock>
          ) : (
            <Snippet key={i} code={b.body} />
          )
        ) : (
          <hr key={i} />
        ),
      )}
    </>
  )
}

/** Code as it is, a secret in it masked with its copy control (src/ui/secret.tsx). */
function CodeText({ code }: { code: string }) {
  const parts = code.split(new RegExp(SECRET_MARK.source))
  if (parts.length === 1) return <>{code}</>
  return <>{parts.map((p, i) => (i % 2 ? <SecretChip key={i} id={p} /> : p))}</>
}

/** Code this short reads at a glance: shown, not folded. */
const SHORT_CODE = 8

// Memoised: in a reply being written only the paragraph that grows is drawn again (convo/live.tsx).
const Item = memo(function Item({ item }: { item: ListItem }) {
  return (
    <li>
      <Inline text={item.text} />
      {item.sub.length > 0 && <ul>{item.sub.map((s, k) => <li key={k}><Inline text={s} /></li>)}</ul>}
    </li>
  )
}, (a, b) => a.item.text === b.item.text && a.item.sub.length === b.item.sub.length && a.item.sub.every((s, i) => s === b.item.sub[i]))

/** One line of a reply: bold and italic around what Rich reads (links, `commands`, chips). */
export const Inline = memo(function Inline({ text }: { text: string }) {
  const parts = useMemo(() => spans(text), [text])
  return (
    <>
      {parts.map((p, i) =>
        // Nested: what is inside bold or italic is read again (a link, a command, italic inside bold).
        p.kind === 'strong' ? <strong key={i}><Inline text={p.s} /></strong> : p.kind === 'win' ? <strong key={i} className="win"><Inline text={p.s} /></strong> : p.kind === 'em' ? <em key={i}><Inline text={p.s} /></em> : <Rich key={i} text={p.s} />,
      )}
    </>
  )
})

function Snippet({ code }: { code: string }) {
  const t = useT(M)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // In a reply being written, it comes whole (convo/live.tsx).
  const fresh = useFresh()
  const n = code.split('\n').length
  const toggle = () => {
    // Le code s'ouvre vers le bas (le fil ne le repousse pas, src/ui/follow.ts) ; une fois déplié, on l'amène sous les
    // yeux s'il dépasse : son début d'abord quand il est plus grand que le fil.
    if (!open) window.setTimeout(() => reveal(box.current, { block: 'nearest', flash: false }), 400)
    setOpen((v) => !v)
  }
  return (
    <div ref={box} className={fresh ? 'snippet life-in' : 'snippet'}>
      <div className="snippet-head">
        <button className="link living lk-look" onClick={toggle} aria-expanded={open}>
          {t.code(n)}
        </button>
        <CopyButton text={maskSecrets(code)} />
      </div>
      <Collapse open={open}>
        <pre className="code mono small"><CodeText code={code} /></pre>
      </Collapse>
    </div>
  )
}

/** Bouton copier discret : l'icône devient une coche un instant. */
export function CopyButton({ text, className, label }: { text: string; className?: string; label?: string }) {
  const t = useT(C)
  const [done, setDone] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      className={`copy ${done ? 'done' : ''}${className ? ` ${className}` : ''}`}
      aria-label={done ? t.copied : label ?? t.copy}
      title={label}
      onClick={async (e) => {
        e.stopPropagation()
        if (await copyText(text)) {
          setDone(true)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => setDone(false), 1200)
        }
      }}
    >
      <Icon name={done ? 'check' : 'copy'} />
    </button>
  )
}

/** Texte de message : les URL deviennent des liens (navigateur), les `commandes` ont leur bouton copier. Every link wears
 *  the colours of what its tap does (shared/link-colors.ts): another site (web), a place in the app, a page. */
/** Ce qu'une puce de branchement écrite dans un message devient à sa place : un bouton (fourni par le fil de weevboss),
 * sinon (null, ou hors de ce fil) son libellé, pour que la phrase reste lisible. */
export const ChipSlot = createContext<((b: ChipId) => ReactNode) | null>(null)
/** Where a thread draws the reaction of a message you wrote: weevils next makes it a button that opens what is being
 *  done with it (next/src/reactions.tsx); by default the plain emoji. */
export const ReactionSlot = createContext<((m: Message) => ReactNode) | null>(null)

function InlineChip({ brick }: { brick: ChipId }) {
  const slot = useContext(ChipSlot)
  return slot?.(brick) ?? <span className="chip-label">{chipLabel(brick)}</span>
}

export function Rich({ text, code = true }: { text: string; code?: boolean }) {
  const parts = useMemo(() => inline(text, code), [text, code])
  return (
    <>
      {parts.map((p, i) =>
        p.kind === 'text' ? (
          // A span per word only in a reply being written (convo/live.tsx); anywhere else, the words themselves.
          <Words key={i} s={p.s} />
        ) : p.kind === 'chip' ? (
          <InlineChip key={i} brick={p.brick} />
        ) : p.kind === 'secret' ? (
          <SecretChip key={i} id={p.id} />
        ) : p.kind === 'url' && appScheme(p.href) ? (
          // Another app's address (Expo Go's exp://…): the phone hands it to that app; no new tab.
          <a key={i} className="url living lk-web" href={p.href} onClick={(e) => e.stopPropagation()}>
            <Marked mark={<LinkMark app />}>{p.label}</Marked>
          </a>
        ) : p.kind === 'url' && chatCopyLink(p.href) ? (
          <ChatCopyLink key={i} href={p.href} label={p.label} />
        ) : p.kind === 'url' && appLink(p.href) ? (
          <AppLink key={i} href={p.href} label={p.label} />
        ) : p.kind === 'url' && livingLink(p.href) ? (
          <LivingLink key={i} href={p.href} label={p.label} />
        ) : p.kind === 'url' ? (
          // Another site: its mark, then the words; a raw address is shown as a clean short name (the whole one on hover).
          <a key={i} className="url living lk-web" href={p.href} target="_blank" rel="noopener noreferrer" title={isBareLabel(p.label, p.href) ? p.href : undefined} onClick={(e) => e.stopPropagation()}>
            <Marked mark={<LinkMark href={p.href} />}>{isBareLabel(p.label, p.href) ? shortLink(p.href) : p.label}</Marked>
          </a>
        ) : (
          <span key={i} className="cmd">
            {p.s}
            {isCommand(p.s) && <CopyButton text={p.s} />}
          </span>
        ),
      )}
    </>
  )
}

/** A reply's note (src/ui/reply-quote.ts): what the message it answers asked, as one short clean line written for it
 *  (server/quote-lines.ts, 2026-12-17: « tu traduis ce que j'ai dit en une ligne »), in the margin on a wide screen,
 *  one line, never wrapping. Nothing until that line exists: never the raw dictation. A tap brings that message under
 *  the eyes and lights it an instant; `expand` first opens the older messages when it is among them. */
const quoteLines = new Map<string, string | null>()
const quoteAsked = new Map<string, number>()
const quoteListeners = new Set<() => void>()
let quoteVersion = 0
function askQuoteLine(id: string) {
  const asked = quoteAsked.get(id)
  if (quoteLines.get(id) || (asked && Date.now() - asked < 120_000)) return
  quoteAsked.set(id, Date.now())
  void api.mainQuoteLine(id).then((r) => {
    if (!r.line) return
    quoteLines.set(id, r.line)
    quoteVersion++
    for (const l of quoteListeners) l()
  }, () => undefined)
}
export function ReplyQuote({ quote, expand }: { quote: Quote; expand?: () => void }) {
  const tt = useT(TM)
  useSyncExternalStore((l) => (quoteListeners.add(l), () => void quoteListeners.delete(l)), () => quoteVersion, () => quoteVersion)
  useEffect(() => { if (quote.id) askQuoteLine(quote.id) }, [quote.id])
  const line = quote.id ? quoteLines.get(quote.id) : undefined
  const go = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const id = quote.id
    if (!id) return
    const root = e.currentTarget.closest('.nx-thread, .chat, .session-thread') ?? document
    const find = () => root.querySelector<HTMLElement>(`[data-mid="${CSS.escape(id)}"]`)
    // Centred when it fits; a tall one (photos, a long message) shows from its top.
    const show = (el: HTMLElement | null) => el && reveal(el, { block: el.offsetHeight > window.innerHeight * 0.5 ? 'nearest' : 'center' })
    if (find()) return show(find())
    expand?.()
    when(() => !!find(), () => show(find()), 1500)
  }
  if (!line) return null
  return (
    <button type="button" className="reply-quote" onClick={go} onPointerDown={(e) => e.stopPropagation()} aria-label={tt.replyTo(line)} title={line}>
      <span>{line}</span>
    </button>
  )
}

/** Une bulle : texte sélectionnable, appui long = tout le message copié (le nom devient « copié » un instant). */
function Bubble({ className, style, who, copy, mid, win, quote, mine, flies, tag, children }: { className: string; style?: React.CSSProperties; who: string; copy: string; mid?: string; win?: Win; quote?: ReactNode; /** A message of yours: on its way (its stand-in), waiting behind the turn under way, or in the thread. It leaves the box and settles (convo/thread.tsx). */ mine?: MineState; /** It is the stand-in you just sent: it comes from the box. */ flies?: boolean; /** The sign on the last message that waits (convo/thread.tsx QueueTag). */ tag?: ReactNode; children: ReactNode }) {
  const t = useT(C)
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const life = useMine(ref, mine, !!flies)
  // A finger held on a reply shows its « copy » for a moment (a computer shows it under the pointer): never on every
  // paragraph all the time.
  const [held, setHeld] = useState(false)
  const holdTimer = useRef(0)
  const holdAt = useRef({ x: 0, y: 0 })
  useEffect(() => () => window.clearTimeout(holdTimer.current), [])
  // A real win announced here (server-set, shared/api.ts Win): its celebration, once (ui/celebrate.ts).
  useEffect(() => void celebrateWin(win, ref.current), [win?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const press = useLongPress(async () => {
    const ok = await copyText(copy)
    if (ok) {
      markSeen('g-copy')
      setCopied(true)
      navigator.vibrate?.(12)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1200)
    }
    return ok
  })
  const live = useRef(press)
  live.current = press
  // Écouteurs natifs : à la souris, glisser sur le texte sélectionne, donc le geste ne remonte pas au balayage de la page
  // (motion écoute nativement sur <main>) ; ce stopPropagation priverait aussi React de l'événement, d'où l'appui long ici.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const down = (e: globalThis.PointerEvent) => {
      if (e.pointerType === 'mouse') e.stopPropagation()
      else {
        window.clearTimeout(holdTimer.current)
        holdAt.current = { x: e.clientX, y: e.clientY }
        holdTimer.current = window.setTimeout(() => {
          setHeld(true)
          holdTimer.current = window.setTimeout(() => setHeld(false), 6000)
        }, 450)
      }
      // Where the app explains the phone's own selection (next), a held finger selects words: it copies nothing whole
      // (the copy, from a timer, could take the selection away; « copy » is in the bar under it).
      if (e.pointerType !== 'mouse' && nativeSelection.explained) return
      live.current.onPointerDown(e)
    }
    // A finger that moves is scrolling, one lifted early was a tap: neither is a hold.
    const notHeld = () => setHeld((h) => { if (!h) window.clearTimeout(holdTimer.current); return h })
    const move = (e: globalThis.PointerEvent) => { if (Math.abs(e.clientX - holdAt.current.x) + Math.abs(e.clientY - holdAt.current.y) > 8) notHeld(); live.current.onPointerMove(e) }
    const up = () => { notHeld(); live.current.onPointerUp() }
    const cancel = () => { notHeld(); live.current.onPointerCancel() }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
    }
  }, [])
  return (
    <div ref={ref} className={`${className} ${copied ? 'copied' : ''}${held ? ' held' : ''}${life.className}`} style={life.style ? { ...style, ...life.style } : style} data-mid={mid}>
      <div className="in">
        {quote && !copied ? <span className="who-line">{who && <span className="who">{who}</span>}{quote}</span> : (copied || who) && <span className="who">{copied ? t.copied : who}</span>}
        {children}
      </div>
      {tag}
    </div>
  )
}

type Group = { kind: 'msg'; m: Message } | { kind: 'steps'; id: string; steps: Message[] } | { kind: 'aside'; m: Message } | { kind: 'stopped'; m: Message }

/** Les actions consécutives de l'agent (lire, modifier, lancer…) forment un seul bloc replié. */
function group(messages: Message[]): Group[] {
  const out: Group[] = []
  for (const m of messages) {
    const last = out[out.length - 1]
    // A closed side talk's line (server/session-talks.ts): its own quiet line, between the steps.
    if (m.aside) out.push({ kind: 'aside', m })
    // The person stopped the turn here: a quiet line of its own (two in a row read as one).
    else if (m.stopped) { if (last?.kind !== 'stopped') out.push({ kind: 'stopped', m }) }
    else if (m.role === 'event') {
      if (last?.kind === 'steps') last.steps.push(m)
      else out.push({ kind: 'steps', id: m.id, steps: [m] })
    } else out.push({ kind: 'msg', m })
  }
  return out
}

const keyOf = (g: Group) => (g.kind === 'steps' ? g.id : g.m.id)
const timeOf = (g: Group) => (g.kind === 'steps' ? g.steps[0].at : g.m.at)
const endOf = (g: Group) => (g.kind === 'steps' ? g.steps[g.steps.length - 1].at : g.m.at)

/** The time over the next message after a pause (src/ui/thread-calm.ts timeLabel): quiet, centred, nothing else. */
function TimeLine({ at, instant }: { at: number; instant?: boolean }) {
  const tt = useT(TM)
  const lang = useLang()
  return (
    <Arrive instant={instant}>
      <div className="thread-time"><time dateTime={new Date(at).toISOString()}>{timeLabel(at, Date.now(), lang, tt.yesterdayAt)}</time></div>
    </Arrive>
  )
}

/** Each card's few words, by its key, shared by every view of the thread (the main screen, the For you side). */
/** The away cards' words kept: a card's key changes with each message that joins it, a page open all day made one
 *  entry per message. */
const AWAY_KEEP = 40
function trimOldest(m: Map<string, unknown>, keep: number) {
  for (const k of m.keys()) {
    if (m.size <= keep) break
    m.delete(k)
  }
}
const awayWords = new Map<string, string>()
const awayAsked = new Map<string, number>()
const awayOpen = new Set<string>()
let awayVersion = 0
const awayListeners = new Set<() => void>()
const onAway = (l: () => void) => {
  awayListeners.add(l)
  return () => void awayListeners.delete(l)
}
function askAway(f: Fold) {
  const asked = awayAsked.get(f.key)
  if (awayWords.has(f.key) || (asked && Date.now() - asked < 120_000)) return
  awayAsked.set(f.key, Date.now())
  trimOldest(awayAsked, AWAY_KEEP)
  void api.mainDigest(f.said.map((m) => m.id)).then((r) => {
    if (!r.summary) return
    awayWords.set(f.key, r.summary)
    trimOldest(awayWords, AWAY_KEEP)
    awayVersion++
    for (const l of awayListeners) l()
  }, () => undefined)
}

/** What piled up while you were away (src/ui/thread-calm.ts): a few words of what happened, written for it
 *  (server/thread-digest.ts), its messages one tap away. Its small line says when and how many; a machine still offline
 *  is one quiet line under the words. A real win among them celebrates on the card, once (celebrate.ts). */
function AwayCard({ f, children }: { f: Fold; children: ReactNode }) {
  const tt = useT(TM)
  useSyncExternalStore(onAway, () => awayVersion, () => awayVersion)
  const [open, setOpen] = useState(() => awayOpen.has(f.key))
  const ref = useRef<HTMLDivElement>(null)
  const listId = useId()
  useEffect(() => askAway(f), [f.key]) // eslint-disable-line react-hooks/exhaustive-deps
  const win = [...f.said].reverse().find((m) => m.win)?.win
  useEffect(() => void celebrateWin(win, ref.current), [win?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const words = awayWords.get(f.key)
  const toggle = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a') || getSelection()?.toString()) return
    if (open) awayOpen.delete(f.key)
    else awayOpen.add(f.key)
    setOpen(!open)
  }
  const notice = f.notices.at(-1)
  return (
    <>
      <div ref={ref} className={open ? 'msg band away-card open' : 'msg band away-card'} data-mid={f.first}>
        <div className="in">
          <button type="button" className="away-head" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={toggle}>
            <span className="away-when">{overnight(f) ? tt.awayNight : tt.awayDay} · {tt.updates(f.said.length)}</span>
            <Icon name="chevron" dir={open ? 'up' : 'down'} />
          </button>
          <div className={words ? 'away-words' : 'away-words pending'} onClick={toggle}>
            <Prose text={withoutRequestIds(words ?? fallbackLine(f.said))} />
          </div>
          {notice && <p className="away-note">{notice.text}</p>}
        </div>
      </div>
      <Collapse open={open} id={listId}>
        <div className="away-list">{children}</div>
      </Collapse>
    </>
  )
}

/** A brief from weevboss or another agent as shown: without the hidden ⟦weevils …⟧ context block (locale, steps) that rides on it. */
const briefText = (text: string) => userText(withoutMachinePrefix(text))

/** Session threads: one plain sentence per action; commands, paths and raw results only behind a tap. */
function PlainSteps({ steps, live }: { steps: Message[]; live: boolean }) {
  const mid = steps[0].id
  const listId = useId()
  const w = useT(PM)
  const [open, setOpen] = useState(false)
  const cs = useMemo(() => clusters(steps), [steps])
  // A finished single action reads as its own title; a group as one or two ideas.
  const head = live ? clusterLine(cs[cs.length - 1], w) : steps.length === 1 ? actionTitle(steps[0], w) : groupLine(cs, w)
  // One tap opens the actions themselves, each with a title saying what it was for; a single one opens at once.
  return (
    <div className="msg band event plain" data-mid={mid}>
      <button type="button" className="in steps-head" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={open ? listId : undefined}>
        {/* Live: the star spins and the sentence rolls to the next one (convo/presence.tsx), in a line that never grows. */}
        {live ? (
          <span className="text live-line">
            <span className="spin fluo"><Icon name="star" /></span>
            <Rolling text={head} />
          </span>
        ) : (
          <span className="text">
            <Icon name="arrow" dir="right" /> <span key={head} className="fade-in">{head}</span>
          </span>
        )}
      </button>
      <Collapse open={open}>
        <div id={listId} className="in steps-list">
          {steps.map((s) => <Action key={s.id} s={s} open={steps.length === 1} />)}
        </div>
      </Collapse>
    </div>
  )
}

/** One recorded action: its title; a tap shows the literal command (redacted) and what it gave back, when kept. */
function Action({ s, open }: { s: Message; open: boolean }) {
  const t = useT(M)
  const w = useT(PM)
  const title = useMemo(() => actionTitle(s, w), [s, w])
  const d = s.toolDetails
  return (
    <details className="step-action" open={open || undefined}>
      <summary className="step-head"><span className="text">{title}</span></summary>
      <div className="step-raw">
        {d?.commands.length ? d.commands.map((command, i) => <pre key={i}>{command}</pre>) : <pre>{s.text}</pre>}
        {d?.commandsTruncated && <p className="meta">{t.commandTruncated}</p>}
        {d?.output ? <><div className="meta">{w.aResult}</div><pre>{d.output}</pre></> : <p className="meta step-none">{w.aNone}</p>}
        {d?.outputTruncated && <p className="meta">{t.outputTruncated}</p>}
      </div>
    </details>
  )
}

/** What an agent did between two of its replies, once over, in a session's plain thread: one quiet line (« 3 steps »)
 *  that opens them in place, like a terminal's « Ran 3 shell commands »; never a row per tool. */
function QuietSteps({ steps }: { steps: Message[] }) {
  const t = useT(M)
  const [open, setOpen] = useState(false)
  if (open) return <Steps steps={steps} live={false} plain />
  return (
    <div className="msg band event steps-quiet" data-mid={steps[0].id}>
      <button type="button" className="in steps-quiet-head" onClick={() => setOpen(true)} aria-expanded={false}>
        <span className="text">{t.steps(steps.length)}</span>
      </button>
    </div>
  )
}

function Steps({ steps, live, plain = false }: { steps: Message[]; live: boolean; plain?: boolean }) {
  if (plain) return <PlainSteps steps={steps} live={live} />
  return <RawSteps steps={steps} live={live} />
}

function RawSteps({ steps, live }: { steps: Message[]; live: boolean }) {
  const mid = steps[0].id
  const listId = useId()
  const t = useT(M)
  const [open, setOpen] = useState(false)
  const tools=useT(ToolM)
  const w = useT(PM)
  const label = (message: Message) => {
    const category = message.toolDetails?.kinds?.length ? message.toolDetails.kinds.map(k => tools[k as keyof typeof tools] ?? step(message.text)).join(' · ') : step(message.text)
    const commands = message.toolDetails?.summaryCommands?.filter(Boolean).join(', ')
    return commands ? `${category} · ${commands}` : category
  }
  const last = label(steps[steps.length - 1])

  return (
    <div className="msg band event" data-mid={mid}>
      <button type="button" className="in steps-head" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={open ? listId : undefined}>
        {live ? (
          <span className="text live-line">
            <span className="spin fluo"><Icon name="star" /></span>
            <span>{t.steps(steps.length)} ·</span>
            <Rolling text={last} />
          </span>
        ) : (
          <span className="text">
            <Icon name="arrow" dir="right" /> {t.steps(steps.length)} · <span key={last} className="fade-in">{last}</span>
          </span>
        )}
      </button>
      <Collapse open={open}>
        <div id={listId} className="in steps-list">
          {steps.map((s) => (
            <details key={s.id} className="step-detail">
              <summary className="step-head">
                <span className="text">{actionTitle(s, w)}</span>
              </summary>
              <div className="step-content">
                {!!s.toolDetails?.calls?.length && <>
                  <div className="meta">{t.recordedTools}</div>
                  <ul className="step-calls">{s.toolDetails.calls.map((call, i) => <li key={i}><code>{call.name}</code>{call.description && <p>{call.description}</p>}</li>)}</ul>
                </>}
                {s.toolDetails?.commands.length ? <><div className="meta">{t.recordedCommand}</div>{s.toolDetails.commands.map((command, i) => <pre key={i}>{command}</pre>)}</> : <p className="meta">{t.noRecordedCommand}</p>}
                {s.toolDetails?.commandsTruncated && <p className="meta">{t.commandTruncated}</p>}
                {s.toolDetails?.output ? <><div className="meta">{t.recordedOutput}</div><pre>{s.toolDetails.output}</pre></> : <p className="meta step-none">{w.aNone}</p>}
                {s.toolDetails?.outputTruncated && <p className="meta">{t.outputTruncated}</p>}
              </div>
            </details>
          ))}
        </div>
      </Collapse>
    </div>
  )
}

/** Provenance from the bridge, never inferred from the content of a human message. */
function Coordination({ folded, author, sourceThreadId, label, children }: { folded: boolean; author: string; sourceThreadId?: string; /** Its own line (an automation's start), in place of « message from … ». */ label?: string; children: ReactNode }) {
  const t = useT(M)
  const { snap } = useApp()
  if (label) return <details className="session-coordination session-auto-start"><summary className="in">{label}</summary>{children}</details>
  if (!folded) return children
  // A source without a known title is omitted: never a raw id.
  const source = sourceThreadId ? snap.sessions?.find(s => s.id === sourceThreadId)?.title?.trim() || null : null
  return <details className="session-coordination"><summary className="in">{source ? t.coordinationSource(author, source) : t.coordination(author)}</summary>{children}</details>
}

const WINDOW = 60
/** How many more messages each step back shows. */
const STEP = 40
/** Back at the bottom after scrolling back, checked this often: two checks in a row there and the thread shows its last
 *  WINDOW messages again. */
const RELEASE_EVERY_MS = 15_000

/** The request a session works on, pinned above its older messages: its first sentence on one line; a tap shows it all. */
function AskedLine({ text, line, who, tone, style }: { text: string; line?: string; who: string; tone: string; style?: React.CSSProperties }) {
  const [open, setOpen] = useState(false)
  const first = line || text.split(/(?<=[.!?:])\s|\n/)[0].trim() || text
  return (
    <div className={`msg band session-asked ${tone}`} style={style}>
      <button type="button" className="in session-asked-line" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="who strong">{who}</span> <span className={open ? 'text' : 'text one-line'}>{open ? '' : first}</span>
      </button>
      {open && (
        <div className="in session-asked-full">
          <Rich text={text} code={false} />
        </div>
      )}
    </div>
  )
}

/** Auteur d'un message signé (weevboss par défaut) : nom affiché et couleur, d'après la config du serveur. */
export function useAuthors() {
  const { snap } = useApp()
  const list = snap.config.authors
  const autos = snap.optimizers
  return useMemo(() => {
    // An automation signs its own brief with its id (server/optimizers.ts launch): its name, its band's colour.
    const byId = new Map<string, Author>([...(autos ?? []).map((o) => [o.id, { id: o.id, name: o.title, color: `var(--${slotOf(o.id)})` }] as const), ...(list ?? []).map((a) => [a.id, a] as const)])
    // Un auteur inconnu de la config (agent externe retiré, démo du pont e-mail) : une couleur stable de la palette.
    const tint = (id: string) => `var(--p${[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 16})`
    // Every author but weevboss has a colour of its own: one declared with none (a config line without its colour) takes
    // the same stable one from the palette.
    return (id?: string): Author => {
      const a = byId.get(id ?? 'weevboss')
      if (!a) return { id: id ?? 'weevboss', name: id ?? 'weevboss', color: id && id !== 'weevboss' ? tint(id) : '' }
      return a.color || a.id === 'weevboss' ? a : { ...a, color: tint(a.id) }
    }
  }, [list, autos])
}

/** Classe et style d'une bulle signée : le violet de weevboss, ou la couleur de l'agent externe. */
export const authorTone = (a: Author) => (a.color ? { className: 'tone orch ext', style: { '--who': a.color } as React.CSSProperties } : { className: 'tone orch', style: undefined })

/** after(id) : ce qui s'affiche sous un message (la barre de questions d'askthread.tsx), id = data-mid du message. */
export function Messages({
  messages: messagesGiven,
  author,
  working = false,
  after,
  chip,
  session = false,
  plain = false,
  everything = false,
  sessionId,
  youNamed = false,
  older,
  conv,
  queued = false,
  since,
  onNow,
  draft,
}: {
  messages: Message[]
  author: string
  working?: boolean
  after?: (id: string) => ReactNode
  /** Une puce de branchement écrite dans le message id : son bouton, à sa place dans la phrase (null : son libellé). */
  chip?: (brick: ChipId, id: string) => ReactNode
  /** Full session reading: continuous prose and optional technical coordination. */
  session?: boolean
  /** Project session thread: plain one-line actions, short intermediate chatter. Never the weevboss thread. */
  plain?: boolean
  /** Every message, never the window of recent ones (a search in the thread looks through them all). */
  everything?: boolean
  /** The conversation these messages are from, when it is a session: its photos are read from its machine. */
  sessionId?: string
  /** weevboss's thread where your words are not set apart by their colour (the calm page): « you » when you start. */
  youNamed?: boolean
  /** Brings the page before the oldest message (older-messages.ts), when the server has more: called as the top comes
   *  near, once every message held is shown. */
  older?: () => Promise<unknown>
  /** The conversation this thread is (convo/live.tsx's ledger): a reply that takes the place of the words it was
   *  drafted with carries on from them. A session's id or weevboss's thread by default. */
  conv?: string
  /** A session's thread: your message waits behind the turn under way (Session.queued), and when that turn began
   *  (Session.workStartedAt): said on the line at work (convo/presence.tsx). */
  queued?: boolean
  since?: number | null
  /** « Send now » on a message that waits (convo/thread.tsx QueueTag): the conversation's own stop, which cuts the
   *  turn under way so the runtime reads what waited. None: the sign only says it waits. */
  onNow?: () => unknown
  /** The words being written (the caller's StreamedDraft): drawn after the thread's messages and before those that
   *  are not in it yet (yours on their way, yours that wait), which stay at the foot until the agent reads them. */
  draft?: ReactNode
}) {
  // Not in the thread yet (convo/thread.tsx isAhead): your messages on their way, and those the server holds while
  // they wait behind the turn under way. Drawn at the foot, after what is being written; everything below reads the
  // thread itself.
  const given = messagesGiven
  const messages = useMemo(() => (given.some(isAhead) ? given.filter((m) => !isAhead(m)) : given), [given])
  const ahead = useMemo(() => given.filter(isAhead), [given])
  const reactionSlot = useContext(ReactionSlot)
  const t = useT(M)
  const td = useT(D)
  const tt = useT(TM)
  const tc = useT(C)
  const [all, setAll] = useState(false)
  // The window counts what is read (messages), never tool steps: 150 commands no longer push the request out of view.
  // It opens on the last WINDOW messages; scrolling back grows it upwards (scroll-back.ts), then from a message held in
  // place (start): what comes in at the bottom never pushes out what you are reading higher up.
  const said = useMemo(() => messages.flatMap((m, i) => (m.role === 'event' ? [] : [i])), [messages])
  const [start, setStartAt] = useState<{ id: string; at: number } | null>(null)
  const setStart = (m: Message | null | undefined) => setStartAt((s) => (s?.id === m?.id ? s : m ? { id: m.id, at: m.at } : null))
  const recentCut = said.length <= WINDOW ? 0 : said[said.length - WINDOW]
  const startAt = start ? messages.findIndex((m) => m.id === start.id) : -1
  // The message held at the top let go from the front (the oldest of a long read back, KEEP_OLDER): the window stays
  // open from the oldest one held, never closing on the last messages under the reader's eyes.
  const letGo = !!start && startAt < 0 && !!messages.length && start.at <= messages[0].at
  const cut = all || everything ? 0 : startAt >= 0 ? startAt : letGo ? 0 : recentCut
  const above = said.findIndex((i) => i >= cut)
  const growHere = () => {
    if (above <= 0) return false
    setStart(messages[said[Math.max(0, above - STEP)]])
    return true
  }
  // A page asked from the server: shown as soon as it is there, in front of the message it was asked before. Whatever
  // else changes the thread meanwhile (a snapshot, a reaction) leaves it waiting: a snapshot that came first used to
  // take its turn, the page joined unseen and the thread stopped at its second page (2026-12-17, « not farther back
  // than yesterday »).
  const awaiting = useRef<string | null>(null)
  useLayoutEffect(() => {
    const held = awaiting.current
    if (!held || messages.findIndex((m) => m.id === held) <= 0) return
    awaiting.current = null
    growHere()
  }, [messages]) // eslint-disable-line react-hooks/exhaustive-deps
  const edge = useRef<HTMLSpanElement>(null)

  // What the session was asked: the request that started it, and the latest one to it, always on top when the window
  // hides them (Scarville, 2026-11-17: « why is there no prompt »).
  const asked = (m: Message) => m.role === 'user' || m.role === 'orchestrator'
  const firstAsk = messages.findIndex(asked)
  const lastAsk = messages.length - 1 - [...messages].reverse().findIndex(asked)
  const pinnedAt = session && cut > 0 ? [...new Set([firstAsk, lastAsk])].filter((i) => i >= 0 && i < cut) : []
  const groups = useMemo(() => group(messages.slice(cut)), [messages, cut])
  // A reply answering a message the order does not show: its first words on the reply (weevboss's thread).
  // The live steps: the last group, side talk lines after it aside (one may close while the agent works).
  const liveAt = groups.length - 1 - [...groups].reverse().findIndex((g) => g.kind !== 'aside')
  const pinned = pinnedAt.map((i) => messages[i])
  // Older messages coming in above (scrolling back, a quote opening the whole thread): shown as they are, never
  // unfolding, so what you read stays still.
  const firstKey = groups[0] ? keyOf(groups[0]) : ''
  const shownFirst = useRef(firstKey)
  const prevAt = groups.findIndex((g) => keyOf(g) === shownFirst.current)
  const instantBelow = prevAt > 0 ? prevAt : 0
  useEffect(() => {
    shownFirst.current = firstKey
  })
  useScrollBack(edge, !all && !everything && (above > 0 || !!older), () => {
    if (growHere()) {
      // The last ones held come on screen: the page before them is asked now, held out of sight (the window starts at
      // a message), so the next step back shows it at once instead of waiting at the top for the server. Not where a
      // cut window pins the request above (a session's page): that line would push what is read down.
      if (older && !session && above <= STEP) void older()
      return
    }
    if (!older) return
    // Held at what shows now: the page joining in front changes nothing until it is shown whole, in one go.
    if (messages[cut]) setStart(messages[cut])
    awaiting.current = messages[0]?.id ?? null
    return older()
  }, firstKey)
  // Read back up, then back at the bottom for a while: the window closes again on the last messages. Held open, every
  // message that came since stayed on the page, all day long in a window left open (2026-12-14, several GB).
  useEffect(() => {
    if (start === null && !all) return
    let atEnd = 0
    const t = setInterval(() => {
      const sc = edge.current?.isConnected ? (scrollParent(edge.current) ?? document.scrollingElement) : null
      if (!sc) return
      atEnd = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80 ? atEnd + 1 : 0
      if (atEnd < 2) return
      setStart(null)
      setAll(false)
    }, RELEASE_EVERY_MS)
    return () => clearInterval(t)
  }, [start, all])
  // Project threads: finished tool steps show nothing; a tap on the message they led to opens them (recorded actions
  // stay inspectable). Only the live one, at the bottom, says what is happening now.
  const [openSteps, setOpenSteps] = useState<Set<string>>(() => new Set())
  const stepsBefore = useMemo(() => {
    const out = new Map<string, Message[]>()
    if (!plain) return out
    groups.forEach((g, i) => {
      if (g.kind !== 'steps') return
      const next = groups.slice(i + 1).find((x) => x.kind === 'msg')
      const prev = groups.slice(0, i).reverse().find((x) => x.kind === 'msg')
      const host = next ?? prev
      if (host?.kind === 'msg') out.set(host.m.id, [...(out.get(host.m.id) ?? []), ...g.steps])
    })
    return out
  }, [groups, plain])
  const toggleSteps = (id: string, e: React.MouseEvent) => {
    if (!stepsBefore.has(id) || (e.target as HTMLElement).closest('a, button, summary, details[open] > *:not(summary)')) return
    setOpenSteps((v) => {
      const n = new Set(v)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }
  const authorOf = useAuthors()
  const { snap } = useApp()
  // The brief weevils wrote to start an automation's run is plumbing (rules, worktree, commands): one calm line says
  // the run started, the whole text opens on a deliberate tap. Signed messages only: never one the person wrote.
  const autoOf = (m: Message) => {
    if (m.role !== 'orchestrator') return undefined
    const title = autoBriefTitle(briefText(m.text))
    if (title === null) return undefined
    const o = snap.optimizers?.find((x) => x.id === m.author)
    // Its name as the brief wrote it: an automation since removed is never shown as a bare id.
    const name = title || o?.title || authorOf(m.author).name
    return { name, line: t.autoStarted(name, !!o && nightTask(o)) }
  }
  const autoLine = (m: Message) => autoOf(m)?.line
  // Someone else writing in this thread (a connected agent, a connector, another session): never weevboss, never an
  // automation's brief. Their words are a bubble like yours, against the left edge, in their own colour (next.css .peer).
  const peerOf = (m: Message) => m.role === 'orchestrator' && authorOf(m.author).id !== 'weevboss' && !autoOf(m) && !snap.optimizers?.some((o) => o.id === m.author)
  // Who speaks: a name only when it changes, never over each message (2026-12-07, « weevboss » then « Claude » over every
  // bubble). weevboss's own thread names nobody but another author: only weevboss talks there and your words are yours.
  const boss = !session && author === 'weevboss'
  // What shows up while this thread is on screen arrives (convo/thread.tsx); what was there when it opened is still.
  const cameLater = useWatched()
  // A session's thread ends with the line at work, whether its agent works or not (its place is kept: nothing moves
  // when a turn starts or ends); a long turn that ends while you look says so there for a moment.
  // (Only where a turn can be under way: the page that knows since when its agent works. A thread read elsewhere
  // ends on its last message.)
  const foot = session && plain && since !== undefined
  const turn = useTurnEnd(foot && working, since)
  const convKey = conv ?? sessionId ?? (boss ? 'main' : undefined)
  // Your message's stand-in and the server's copy of it are one element: the copy takes the stand-in's place under
  // the same key, so its flight from the box is never cut short and nothing is drawn twice.
  const alias = useRef(new Map<string, string>())
  // A message of yours goes through up to three copies: its stand-in (this device), the one the server holds while it
  // waits, the one in the thread. Each takes the place of the one before it, as the same element.
  const rank = (m: Message) => (isStandIn(m.id) ? 0 : isAhead(m) ? 1 : 2)
  const before = useRef<{ ahead: Map<string, { words: string; rank: number; delivery?: string }>; seen: Set<string> }>({ ahead: new Map(), seen: new Set() })
  {
    // Read from the last paint and this one only: drawn twice, it pairs the same way (nothing here counts renders).
    const here = new Set(ahead.map((m) => m.id))
    const left = [...before.current.ahead].filter(([id]) => !here.has(id))
    if (left.length) {
      const said = (t: string) => userCaption(t).replace(/\s+/g, ' ').trim()
      const copies = given.filter((m) => personalMessage(m) && !isStandIn(m.id) && !before.current.seen.has(m.id))
      const taken = new Set<string>()
      for (const [id, was] of left) {
        const next = copies.filter((m) => !taken.has(m.id) && rank(m) > was.rank &&
          (!was.delivery || !m.deliveryId || m.deliveryId === was.delivery))
        // Its own copy: the new message that holds its words (another device's message may have come with it); the
        // newest one when none says so (a photo's path added, several sends read as one).
        const copy = next.find(m => was.delivery && m.deliveryId === was.delivery)
          ?? next.find(m => !!was.words && said(m.text).includes(was.words)) ?? next.at(-1)
        if (!copy) continue
        taken.add(copy.id)
        alias.current.set(copy.id, alias.current.get(id) ?? id)
      }
    }
  }
  useEffect(() => {
    const said = (t: string) => userCaption(t).replace(/\s+/g, ' ').trim()
    before.current = {
      ahead: new Map(ahead.filter(personalMessage).map(m => [m.id, {
        words: said(m.text), rank: rank(m), delivery: m.deliveryId ?? (m as { messageId?: string }).messageId,
      }])),
      seen: new Set(given.filter((m) => (m.role === 'user' || m.role === 'orchestrator') && !isStandIn(m.id)).map((m) => m.id)),
    }
  }, [given]) // eslint-disable-line react-hooks/exhaustive-deps
  // Another model's answer written straight into the thread: it grows while that model works, whatever else the
  // thread does meanwhile (a message of yours under it, weevboss starting a turn).
  const growingId = snap.devil?.working ? [...messages].reverse().find((m) => m.devil && m.role === 'assistant')?.id : undefined
  // A reply's note, in weevboss's thread only: its line is written from that thread (server/quote-lines.ts).
  const quotes = useMemo(() => (boss ? quotedReplies(messages) : new Map<string, Quote>()), [boss, messages])
  const speakerOf = (m: Message) => (m.role === 'user' ? 'you' : m.role === 'orchestrator' ? `o:${autoOf(m)?.name ?? authorOf(m.author).id}` : m.devil ? 'devil' : 'agent')
  const nameOf = (m: Message): string => {
    if (m.role === 'user') return boss && !youNamed ? '' : t.you
    if (m.role === 'orchestrator') {
      const auto = autoOf(m)
      if (auto) return auto.name
      const a = authorOf(m.author)
      return boss && a.id === 'weevboss' ? '' : a.name
    }
    if (m.devil) return td.devil
    return session ? (threadLook.authorsInSessions ? author : '') : boss ? '' : author
  }
  // A thread's agent is named only where its words follow another voice's (weevboss's brief, another agent): after
  // your own bubble, which has its shape, and all along a thread where only you two talk, a name over each reply is
  // noise (the page's head says who answers). Every thread, not only a session's page (2026-12-17: next's session view
  // passes no `session` and named the agent after each of your messages again). convo/speakers.ts.
  const named = (m: Message, by: string, prev: string | undefined) =>
    !namesVoice(by, prev) ? '' : nameOf(m)
  // What piled up in weevboss's thread while you were away: one card each (src/ui/thread-calm.ts). Never while searching.
  const spans = usePresence(boss && !everything)
  const cards = useMemo(() => (boss && !everything ? folds(messages.slice(cut), spans) : []), [boss, everything, messages, cut, spans])
  type Item = { kind: 'group'; g: Group; i: number } | { kind: 'card'; f: Fold; inner: { g: Group; i: number }[] }
  const items: Item[] = []
  {
    const held = new Map<string, Fold>()
    for (const f of cards) for (const id of f.ids) held.set(id, f)
    const made = new Map<Fold, Extract<Item, { kind: 'card' }>>()
    groups.forEach((g, i) => {
      const f = held.get(keyOf(g))
      if (!f) return void items.push({ kind: 'group', g, i })
      let card = made.get(f)
      if (!card) {
        card = { kind: 'card', f, inner: [] }
        made.set(f, card)
        items.push(card)
      }
      card.inner.push({ g, i })
    })
  }
  let lastAt: number | undefined
  let lastBy: string | undefined
  // weevboss's thread: where its engine changed (Codex carrying on at Claude's limit), named once (engine-handover.tsx).
  const engineAt = useMemo(() => (boss ? handovers(messages) : new Map<string, Tool>()), [boss, messages])
  // Where a message of yours is (convo/thread.tsx MineState). On its way until the server says it has it. Then, while
  // the agent works, it waits behind the turn under way: the server's own word once its copy is here (Message.queued,
  // the runtime's queue), and until then what a message it accepted during a turn that was already running is.
  const mineOf = (m: Message): MineState | undefined => {
    if (!personalMessage(m)) return undefined
    if (isStandIn(m.id)) {
      const mine = m as { accepted?: boolean; behind?: boolean }
      // `behind`: a turn was already under way when you sent it (a message sent at rest starts a turn, it never waits).
      return !mine.accepted ? 'sending' : mine.behind && working ? 'queued' : 'sent'
    }
    return m.queued ? 'queued' : 'sent'
  }
  // One sign for all that wait, on the last of them (never a label on each).
  const tagged = ahead.some((m) => m.queued && personalMessage(m)) ? [...ahead].reverse().find((m) => mineOf(m) === 'queued')?.id : undefined
  const renderGroup = (g: Group, i: number, who: string, cont: boolean): ReactNode =>
    g.kind === 'stopped' ? (
      <Arrive key={g.m.id} instant={i < instantBelow}>
        <div className="msg band stop-note" data-mid={g.m.id}>
          <div className="in"><Icon name="stop" /> <span>{tt.stoppedHere}</span></div>
        </div>
      </Arrive>
    ) : g.kind === 'aside' ? (
      <Arrive key={g.m.id} instant={i < instantBelow}>
        <div className="msg band aside-note" data-mid={g.m.id}>
          <div className="in"><Icon name="aside" /> <span className="aside-who">{tt.sideNote}{g.m.aside?.topic ? ` · ${g.m.aside.topic}` : ''}</span> {g.m.text}</div>
        </div>
      </Arrive>
    ) : g.kind === 'steps' ? (
      // The live line of a session's thread takes the place of « … is working » (below) in the same paint: no rise.
      <Arrive key={g.id} instant={i < instantBelow || (plain && working && i === liveAt)}>
        {(!plain || (working && i === liveAt)) ? <Steps steps={g.steps} live={working && i === liveAt} plain={plain} /> : <QuietSteps steps={g.steps} />}
        {after?.(g.id)}
      </Arrive>
    ) : g.m.notice ? (
      // weevils' own state (a machine offline): one quiet line, never a bubble; it goes once that state is back.
      <Arrive key={g.m.id} instant={i < instantBelow}>
        <div className="msg band notice-note" data-mid={g.m.id}>
          <div className="in">{g.m.text}</div>
        </div>
      </Arrive>
    ) : (
      // In place at once: an older page, the server's copy of a message whose stand-in was there, and a reply that
      // takes over from the words it was drafted with.
      <Arrive key={alias.current.get(g.m.id) ?? g.m.id} cut={isAhead(g.m)} instant={i < instantBelow || alias.current.has(g.m.id) || (g.m.role === 'assistant' && i >= groups.length - 2 && continues(convKey, withoutMachinePrefix(g.m.text)))}>
        {engineAt.has(g.m.id) && <EngineHandover tool={engineAt.get(g.m.id)!} />}
        {openSteps.has(g.m.id) && stepsBefore.get(g.m.id) && <Steps steps={stepsBefore.get(g.m.id)!} live={false} plain />}
        <div onClick={(e) => toggleSteps(g.m.id, e)}>
        <Coordination folded={session && g.m.role === 'orchestrator' && !!g.m.coordination && authorOf(g.m.author).id !== 'weevboss'} author={authorOf(g.m.author).name} sourceThreadId={g.m.sourceThreadId} label={autoLine(g.m)}>
        <Bubble
          className={`msg band ${session ? 'session-message' : ''} ${g.m.role === 'user' ? 'tone' : g.m.role === 'orchestrator' ? `${authorTone(authorOf(g.m.author)).className}${peerOf(g.m) ? ' peer' : ''}` : ''} ${g.m.devil && g.m.role === 'assistant' ? 'devil' : ''} ${g.m.reaction ? 'has-reaction' : ''} ${cont ? 'cont' : ''} ${g.m.role === 'assistant' && !g.m.devil ? 'agent-said' : ''}`}
          style={g.m.role === 'orchestrator' ? authorTone(authorOf(g.m.author)).style : undefined}
          who={who}
          copy={g.m.role === 'user' ? userText(g.m.text) : g.m.role === 'orchestrator' ? briefText(g.m.text) : chipLabels(withoutMachinePrefix(g.m.text))}
          mid={g.m.id}
          win={g.m.win}
          quote={quotes.has(g.m.id) ? <ReplyQuote quote={quotes.get(g.m.id)!} expand={() => setAll(true)} /> : undefined}
          // On its way until the server says it has it (a stand-in's `accepted`), then whole: received, even while the
          // agent is still busy with something else.
          mine={mineOf(g.m)}
          flies={isStandIn(g.m.id)}
          tag={g.m.id === tagged ? <QueueTag author={author} onNow={onNow} /> : undefined}
        >
          {g.m.role === 'user' ? (
            <>
              <Clamp text={userCaption(g.m.text)} full={session} />
              <UserPhotos files={userPhotos(g.m.text)} sent={(g.m as { photos?: SentPhoto[] }).photos} session={sessionId} />
            </>
          ) : g.m.role === 'orchestrator' ? (
            autoLine(g.m) ? <Clamp text={briefText(g.m.text)} full /> : session ? <Brief text={briefText(g.m.text)} say={g.m.say} full /> : <Clamp text={briefText(g.m.text)} />
          ) : (
            <ChipSlot.Provider value={chip ? (b) => chip(b, g.m.id) : null}>
              {/* A session's reply copied whole in one tap (a phone's own selection is slow on a long one): its top corner. */}
              {session && !!g.m.text.trim() && <CopyButton className="msg-copy" label={tc.copyMessage} text={chipLabels(withoutMachinePrefix(g.m.text))} />}
              <Reply id={g.m.id} text={boss ? withoutRequestIds(withoutMachinePrefix(g.m.text)) : withoutMachinePrefix(g.m.text)} at={g.m.at} conv={convKey} watched={i >= instantBelow && cameLater(g.m.id)} growing={g.m.id === growingId} stream={g.m.devil ? `devil:${g.m.id}` : undefined}>
                {(shown) => <Prose text={shown} />}
              </Reply>
            </ChipSlot.Provider>
          )}
          {g.m.reaction && (reactionSlot ? reactionSlot(g.m) : <Reaction emoji={g.m.reaction} />)}
        </Bubble>
        {!session && g.m.waitingOn && <WaitingOn id={g.m.waitingOn} />}
        {after?.(g.m.id)}
        </Coordination>
        </div>
      </Arrive>
    )
  return (
    <>
    <span ref={edge} className="older-edge" aria-hidden />
    <AnimatePresence initial={false}>
      {pinned.map((m) => (
        <Appear key={`ask-${m.id}`}>
          {autoLine(m) ? (
            <details className="session-coordination session-auto-start">
              <summary className="in">{autoLine(m)}</summary>
              <div className="in session-asked-full"><Rich text={briefText(m.text)} code={false} /></div>
            </details>
          ) : (
          <AskedLine text={m.role === 'user' ? userCaption(m.text) : briefText(m.text)} line={m.role === 'orchestrator' ? m.say : undefined} who={m.role === 'user' ? t.you : authorOf(m.author).name} tone={m.role === 'user' ? 'tone' : authorTone(authorOf(m.author)).className} style={m.role === 'orchestrator' ? authorTone(authorOf(m.author)).style : undefined} />
          )}
        </Appear>
      ))}
      {items.flatMap((item) => {
        const out: ReactNode[] = []
        const at = item.kind === 'card' ? item.f.from : timeOf(item.g)
        const paused = at > 0 && (lastAt === undefined || at - lastAt >= PAUSE_MS)
        const firstI = item.kind === 'card' ? item.inner[0].i : item.i
        if (paused) out.push(<TimeLine key={`t-${item.kind === 'card' ? item.f.first : keyOf(item.g)}`} at={at} instant={firstI < instantBelow} />)
        if (item.kind === 'card') {
          let innerAt: number | undefined
          let innerBy = lastBy
          const inner = item.inner.flatMap(({ g, i }) => {
            const rows: ReactNode[] = []
            const t0 = timeOf(g)
            const p = innerAt !== undefined && t0 - innerAt >= PAUSE_MS
            if (p) rows.push(<TimeLine key={`t-${keyOf(g)}`} at={t0} instant={i < instantBelow} />)
            innerAt = endOf(g)
            if (g.kind !== 'msg') return [...rows, renderGroup(g, i, '', false)]
            const by = speakerOf(g.m)
            rows.push(renderGroup(g, i, named(g.m, by, innerBy), by === innerBy && !p))
            innerBy = by
            return rows
          })
          out.push(<Arrive key={`card-${item.f.first}`} instant={firstI < instantBelow}><AwayCard f={item.f}>{inner}</AwayCard></Arrive>)
          lastAt = item.f.to
          // i18n-ignore: a speaker's key (speakerOf), never shown
          lastBy = 'agent'
          return out
        }
        const g = item.g
        lastAt = endOf(g)
        if (g.kind !== 'msg') {
          out.push(renderGroup(g, item.i, '', false))
          return out
        }
        const by = speakerOf(g.m)
        out.push(renderGroup(g, item.i, named(g.m, by, lastBy), by === lastBy && !paused))
        lastBy = by
        return out
      })}
      {/* What is being written, then what is not in the thread yet: your messages on their way and those that wait
          behind the turn under way stay at the foot until the agent reads them (then each is in the thread, the same
          element, where it was). */}
      {draft !== undefined && <Fragment key="draft-slot">{draft}</Fragment>}
      {ahead.map((m, k) => {
        const by = speakerOf(m)
        const prev = k ? speakerOf(ahead[k - 1]) : undefined
        return renderGroup({ kind: 'msg', m } as Group, groups.length + k, named(m, by, prev), by === prev)
      })}
      {/* A session at work with no step to tell yet (it reads your message, it thinks, it writes): the same line, at
          the same place as the live step that will follow it. A thread is never still while its agent works. */}
      {foot && !(working && groups[liveAt]?.kind === 'steps') && (
        <Arrive key="at-work" cut instant>
          <div className={`msg band event plain working at-work${working || turn.done ? '' : ' at-rest'}`} aria-hidden={!working && !turn.done || undefined}>
            {/* The live step line's own frame (PlainSteps): the two read as one line whose words change. */}
            <div className="in work-line"><span className="text live-line">{working ? <Presence author={author} queued={queued} since={since} /> : turn.done ? <Done tookMs={turn.tookMs} /> : '\u00a0'}</span></div>
          </div>
        </Arrive>
      )}
    </AnimatePresence>
    </>
  )
}

/** The photos a message carries. One: its thumbnail. Several: one row of equal thumbnails, side by side, that scrolls
 *  sideways when they do not fit (2026-11-21: three screenshots stacked filled the screen). A tap opens it whole in
 *  the app's viewer, where a swipe goes from one to the next (foryou.tsx MediaPage, its set).
 *  The same thumbnails in every thread (weevboss's, a session's on any machine, a side talk), for a message from the
 *  server (files: the paths its « (photo: /path) » names, read through weevils; session: the conversation they went
 *  to, see attachmentUrl) and for one still on its way (sent: the pictures this device is sending, shown at once
 *  rather than a « (photo) » word). A photo that no longer loads (deleted since, its machine gone) leaves no broken
 *  picture: it is left out. */
export function UserPhotos({ files = [], sent = [], session }: { files?: string[]; sent?: readonly SentPhoto[]; session?: string }) {
  const { push } = useApp()
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set())
  const set = [...files.map((file) => ({ url: attachmentUrl(file, session), name: file.split('/').at(-1) ?? '' })), ...sent].filter((p) => !gone.has(p.url))
  if (!set.length) return null
  return (
    <div className={set.length > 1 ? 'user-photos row' : 'user-photos'}>
      {set.map((p) => (
        <a key={p.url} className="user-photo" href={p.url} target="_blank" rel="noopener noreferrer"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); push({ kind: 'media', url: p.url, type: 'image', name: p.name, ...(set.length > 1 ? { set } : {}) }) }}>
          <img src={p.url} alt={p.name} loading="lazy" onError={() => setGone((g) => new Set(g).add(p.url))} />
        </a>
      ))}
    </div>
  )
}

/** A picture being sent from this device, before the server's copy of the message names it: its data, its name. */
export type SentPhoto = { url: string; name: string }

/** The pictures among files being sent, ready to show (a data: address of the very bytes sent). */
export const sentPhotos = (files: readonly Attachment[]): SentPhoto[] =>
  files.filter((f) => f.type.startsWith('image/')).map((f) => ({ url: `data:${f.type};base64,${f.data}`, name: f.name }))

/** Under your message in weevboss's thread, while the session it went to asks you something (❓): who waits, as a link
 *  that opens that session at its question. Nothing else tells a newcomer their project stopped for their OK. */
function WaitingOn({ id }: { id: string }) {
  const t = useT(M)
  const { snap } = useApp()
  const s = snap.sessions.find((x) => x.id === id)
  if (!s || s.status !== 'needs_user') return null
  return (
    <p className="waiting-on">
      <AppLink href={`/#s=${id}`} label={t.waitingOn(s.title || id.slice(0, 8))} />
    </p>
  )
}

/** What is being done with a message you wrote (server/reactions.ts): one emoji on its corner, like a WhatsApp
 *  reaction. Each time it changes (👀 → 📤 → ✅) the new one settles flat from just smaller, from the side of the
 *  bubble it belongs to, and the old one fades under it; both sit on the corner, nothing moves around them. Already
 *  there when the thread opens: it is simply there. An empty emoji is none yet (so the first one settles too, when the
 *  caller keeps this mounted). Read out for screen readers. */
export function Reaction({ emoji }: { emoji: string }) {
  const t = useT(M)
  return (
    <AnimatePresence initial={false}>
      {emoji && (
        <motion.span key={emoji} className="reaction" role="img" aria-label={t.reaction(emoji)} style={{ transformOrigin: '50% 0%' }}
          initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12, ease: LIFE_OUT } }}
          transition={{ duration: 0.18, ease: LIFE_OUT }}>
          {emoji}
        </motion.span>
      )}
    </AnimatePresence>
  )
}

/** L'agent travaille : une ligne vivante en bas du fil. */
/** mark: the sign of life in place of the green star (AutoMark for an automation). */
/**
 * The working line's content: the presence line (convo/presence.tsx) with its defaults. weevboss: its logo breathing,
 * then the three dots, no words (the label is for screen readers). Anyone else: the green star, « … is working », the
 * dots, the elapsed time once it is worth it. Shared by the app and next.
 */
export function WorkingMark({ author, since, mark, search }: { author: string; since?: number | null; mark?: ReactNode; search?: import('../../shared/api').SearchActivity }) {
  return <Presence author={author} since={since} mark={mark} search={search} />
}

/** The working line as its own band at the end of a thread: it is there at once (no height unfolds, nothing below is
 *  pushed), settles from just under its place, and leaves by fading. */
export function Working({ author, since, mark, search }: { author: string; since?: number | null; mark?: ReactNode; search?: import('../../shared/api').SearchActivity }) {
  return (
    <motion.div className="msg band working" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.16, ease: LIFE_OUT } }} transition={{ duration: 0.24, ease: LIFE_OUT }}>
      <div className="in">
        <WorkingMark author={author} since={since} mark={mark} search={search} />
      </div>
    </motion.div>
  )
}
