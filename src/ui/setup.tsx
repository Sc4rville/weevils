import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { FIELDS, isBrick, isSecretName, type ApplyResult, type Brick, type Device, type SetupField } from '../../shared/setup.ts'
import { keySource } from '../../shared/key-sources.ts'
import type { Message, Snapshot } from '../../shared/api.ts'
import { api } from '../api'
import { ensurePush, pushSupported } from '../push'
import { tr, useT } from '../i18n'
import M from '../i18n/setup'
import { useApp } from './app-context'
import { copyText } from './copy'
import { Icon } from './icons'
import { flash, focusBoss, focusBossSoon } from './follow'
import { setTop } from './foryou-top'
import { Bring } from './bring'
import { SyncPick } from './sync-pick'
import { Line } from './bits'
import './living-link' // the living-link colours, for the chips' look

// Accueil et branchements, côté app (contrat : shared/setup.ts, serveur : server/setup.ts).
// - startsInChat : a new install opens straight into weevboss's conversation, full screen: no home page, no welcome
//   page, no step to tick first (App.tsx). Onboarding is that conversation and nothing else.
// - useWelcome : au premier lancement, weevilsd écrit l'accueil de weevboss dans son fil, d'après l'état réel (une
//   brique à la fois, avec sa puce) ; le fil, déjà ouvert, le montre arriver. C'est tout l'onboarding.
// - SetupChips : les boutons sous un message de weevboss. Un tap lance le branchement : une action sur place
//   (notifications, adresse Siri), ou weevboss dit ce que ça apporte (et installe ce qui manque) puis le champ du bas
//   pose les questions. Jamais de commande à taper.
// - startSetup : la même chose depuis n'importe où (page machine, bulles, cartes) : le fil de weevboss s'ouvre en haut de
//   l'écran (focusBoss, src/ui/follow.ts), et sa réponse est mise en avant.
// - SetupComposer : le champ du bas pendant un parcours, une question à la fois ; les secrets sont masqués et partent
//   droit au serveur avec les autres réponses, à la fin. Jamais au modèle.
// - Nobody types what weevils can get by itself (shared/key-sources.ts): a key asked for is first looked for on the
//   machine, then signed in by a link when its provider has one; the masked field is the last resort, with the
//   provider's page that creates the key next to it and a « paste » button (one tap, nothing typed).

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** L'appareil d'où l'app est ouverte. */
export function device(): Device {
  const ua = navigator.userAgent
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  const os: Device['os'] = ios ? 'ios' : /android/i.test(ua) ? 'android' : /mac os/i.test(ua) ? 'mac' : /windows/i.test(ua) ? 'windows' : /linux/i.test(ua) ? 'linux' : 'other'
  return { os, mobile: ios || /android|mobile/i.test(ua) || matchMedia('(pointer: coarse)').matches, standalone: standalone() }
}


// ---------------------------------------------------------------- le parcours en cours (champ du bas)

interface Flow {
  /** « key » : un secret demandé par un agent, nommé dans `key`. */
  brick: Brick | 'key'
  step: number
  values: Record<string, string>
  /** Un secret demandé par un agent ([[setup:key:NOM]]) : son nom ; une seule question, masquée. */
  key?: string
}
const KEY_FIELDS: SetupField[] = [{ name: 'value', secret: true }]
let flow: Flow | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useFlow = () => useSyncExternalStore(subscribe, () => flow, () => null)
const setFlow = (f: Flow | null) => {
  flow = f
  emit()
}

/** Le logo de weevboss pendant un parcours : ce qu'il entend va dans le champ de la question, son 3e tap y répond
 * (le champ normal, démonté pendant le parcours, ne le recevrait pas). */
let flowInput: { add: (x: string) => void; send: () => void } | null = null
export const flowVoice = { add: (x: string) => flowInput?.add(x), send: () => flowInput?.send() }

/** Lance une brique : weevboss poste son explication (et fait ce qui se fait seul), puis, s'il le dit, le champ du bas
 * pose les questions. Rejette si le serveur ne répond pas. opened : le champ est déjà ouvert (openFlow, au tap). */
export async function startSetup(brick: Brick, opened = false, primary = false, again = false) {
  // Le fil de weevboss s'ouvre en haut de l'écran tout de suite (d'une page, du bas du flux) : sa réponse y arrive sous les yeux.
  focusBoss({ flash: false })
  // Claude Code: the official sign-in page opens from this very tap. The tab is opened now, inside the gesture (later,
  // phones block it), and sent to the page once weevilsd has started the login; the code field waits back here.
  const tab = brick === 'claude' || brick === 'account' ? openSignInTab() : null
  const r = await (primary && (brick === 'claude' || brick === 'codex') ? api.setupProvider(brick, device()) : api.setupAsk(brick, device(), again)).catch((e: unknown) => {
    tab?.close()
    if (opened && flow?.brick === brick && flow.step === 0) setFlow(null)
    throw e
  })
  if (tab) {
    if (r.open) tab.location.href = r.open
    else tab.close()
  }
  // La réponse (nouvelle, ou l'explication déjà là si on relance) est mise en avant, une fois ; une page ouverte entre-temps
  // n'est pas refermée : ce sera au retour.
  focusBossSoon({ mid: r.said })
  if (r.flow && FIELDS[brick]) {
    if (flow?.brick !== brick) setFlow({ brick, step: 0, values: {} })
  } else if (opened && flow?.brick === brick && flow.step === 0) setFlow(null)
}

function openSignInTab(): Window | null {
  try {
    return window.open('', '_blank')
  } catch {
    return null
  }
}

const composerInput = () => document.querySelector<HTMLInputElement>('.setup-form input')

/** Au tap, dans le geste même : le champ du bas s'ouvre et prend le focus tout de suite. Sur iPhone, le clavier ne
 * s'ouvre que pour un focus donné pendant le geste : ouvert après la réponse du serveur, le champ restait inerte et le
 * bouton semblait ne rien faire. Le serveur confirme ensuite (startSetup) ; s'il n'y a pas de questions, il se referme. */
function openFlow(brick: Brick): boolean {
  if (!FIELDS[brick]) return false
  if (flow?.brick !== brick) flushSync(() => setFlow({ brick, step: 0, values: {} }))
  composerInput()?.focus({ preventScroll: true })
  return true
}
/** Pareil, sans attendre ni signaler d'erreur (bulles, diablotin). */
export const askSetup = (brick: Brick) => void startSetup(brick).catch(() => undefined)

// ---------------------------------------------------------------- accueil

/** A new install: weevboss has not said hello yet, or no subscription is signed in for it to think with. The app
 * then opens straight into weevboss's conversation, on every device and at every launch, until that is done: there is
 * nothing else to do first, and no other page to learn. A machine without weevboss (no `setup`) has no first run. */
export const startsInChat = (snap: Pick<Snapshot, 'setup'>) => !!snap.setup && (!snap.setup.welcomed || snap.setup.ready === false)

/** The hello's stand-in (server/core.ts): what an empty thread shows. Never shown while the real hello is on its way. */
const STAND_IN = 'hello'
/** After weevilsd's answer, the hello still has to come with the next snapshot: waited for this long at most. */
const HELLO_MS = 4000

/** Premier lancement : weevboss accueille dans son fil, déjà ouvert en plein écran (App.tsx). Un appareil qui arrive
 * après (l'accueil déjà fait ailleurs, un abonnement connecté) est simplement noté comme accueilli : bulles et astuces
 * peuvent venir.
 * Returns true while the hello is being written (asked, not in the thread yet): the thread then shows weevboss at
 * work rather than its stand-in line. */
export function useWelcome(): boolean {
  const { snap } = useApp()
  const welcomed = snap.setup?.welcomed
  const asked = useRef(false)
  /** true: asked, no answer yet; a string: the hello's id, not in the thread yet. */
  const [wait, setWait] = useState<string | true | null>(() => (welcomed === false ? true : null))
  useEffect(() => {
    if (welcomed === undefined || asked.current) return
    asked.current = true
    // Le fil s'ouvre sur l'accueil une fois écrit (une installation qui a déjà servi n'en a pas : rien ne s'ouvre).
    if (!welcomed) {
      setWait(true)
      void api.setupWelcome(device()).then(
        (r) => {
          setWait(r.mid ?? null)
          if (r.mid) focusBoss({ mid: r.mid })
        },
        () => {
          asked.current = false
          setWait(null)
        },
      )
    }
  }, [welcomed])
  // The first run is over (the hello said, a subscription signed in): only then may hint bubbles, tip cards and the
  // ghost finger come (hints.tsx, tips.tsx, coach.tsx read this). Until then, the conversation is all there is.
  const over = !!snap.setup && !startsInChat(snap)
  useEffect(() => {
    if (!over) return
    try {
      localStorage.setItem('weevils-onboarded', '1')
    } catch {
      /* stockage indisponible */
    }
  }, [over])
  useEffect(() => {
    if (typeof wait !== 'string') return
    const t = setTimeout(() => setWait(null), HELLO_MS)
    return () => clearTimeout(t)
  }, [wait])
  return wait === true || (typeof wait === 'string' && !snap.main.some((m) => m.id === wait))
}

/** The thread while the hello is on its way: without the stand-in line. */
export const withoutStandIn = (main: Message[], greeting: boolean) => (greeting ? main.filter((m) => m.id !== STAND_IN) : main)

// ---------------------------------------------------------------- les boutons sous un message

export function PhoneLink() {
  const t = useT(M)
  const [link, setLink] = useState<string | null>(null)
  const [qr, setQr] = useState(true)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    void api.setupLink().then((r) => setLink(r.link), () => undefined)
  }, [])
  return (
    <div className="setup-qr">
      {qr && <img src="/api/setup/qr.svg" alt="" onError={() => setQr(false)} />}
      {!qr && <p className="meta">{t.noQr}</p>}
      {link && (
        <button
          type="button"
          className="setup-chip living lk-do"
          onClick={async () => {
            if (await copyText(link)) setCopied(true)
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} /> {copied ? t.copied : t.copyLink}
        </button>
      )}
    </div>
  )
}

/** Lance le branchement d'une brique, d'où qu'on le demande (puce sous un message, bulle, carte) : les questions du
 * champ du bas, une action sur place (notifications, adresse Siri), ou la marche à suivre postée par weevboss.
 * Renvoie une note à montrer en cas d'échec. */
export async function runBrick(brick: Brick, primary = false): Promise<{ ok: boolean; note?: string }> {
  try {
    if (brick === 'push') {
      // An iPhone gives notifications to the app on its Home Screen only: in Safari, say so rather than fail quietly.
      if (!pushSupported() && device().os === 'ios' && !standalone()) return { ok: false, note: tr(M).pushHomeScreen }
      if (!(await ensurePush({ ask: true, test: true }))) return { ok: false, note: tr(M).pushDenied }
      await api.setupDone('push')
    } else if (brick === 'shortcut') {
      const r = await api.shortcut(true)
      await copyText(`${location.origin}/api/voice/turn?k=${r.token}`)
      await api.setupDone('shortcut')
      if (r.url) location.href = r.url
    } else {
      // Le parcours de cette brique est déjà ouvert (second tap) : le champ reprend le focus, rien n'est reposté.
      if (flow?.brick === brick && !primary) composerInput()?.focus()
      else await startSetup(brick, openFlow(brick), primary)
    }
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

/** Claude and Codex signed in now (the snapshot's setup flags); outside the app, neither. */
function useSignedIn(): { claude: boolean; codex: boolean } {
  let setup: { claude?: boolean; codex?: boolean } | undefined
  try {
    setup = useApp().snap.setup
  } catch {
    /* outside the app */
  }
  return { claude: !!setup?.claude, codex: !!setup?.codex }
}

/** Le bouton d'une puce : sous un message, ou à sa place dans la phrase de weevboss (inline). */
export function Chip({ brick, inline = false }: { brick: Brick; inline?: boolean }) {
  const t = useT(M)
  const signedIn = useSignedIn()
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [note, setNote] = useState<string | null>(null)
  const go = async () => {
    if (state === 'busy') return
    setNote(null)
    setState('busy')
    const r = await runBrick(brick)
    setNote(r.note ?? null)
    setState(r.ok ? 'done' : 'error')
  }
  // A sign-in already done is never offered again, whatever message still carries its chip.
  if ((brick === 'claude' || brick === 'codex') && signedIn[brick] && state !== 'done') return null
  return (
    <>
      <button type="button" className={`setup-chip living lk-do ${inline ? 'inline' : ''} ${state}`} onClick={() => void go()} disabled={state === 'busy'}>
        {state === 'busy' ? <span className="spin"><Icon name="star" /></span> : state === 'done' ? <Icon name="check" /> : state === 'error' ? <Icon name="bang" /> : <Icon name="arrow" dir="right" />} {t[`chip_${brick}`]}
      </button>
      {note && <span className="meta setup-note">{note}</span>}
    </>
  )
}

/** The masked field of a secret, opened and focused within the tap itself (the iPhone's keyboard needs the gesture). */
function openKeyField(name: string) {
  if (flow?.key !== name) flushSync(() => setFlow({ brick: 'key', step: 0, values: {}, key: name }))
  document.querySelector<HTMLInputElement>('.setup-form input')?.focus({ preventScroll: true })
}

/** [[setup:key:NOM]] : weevils looks for the secret before anyone types it (shared/key-sources.ts). A provider with a
 * sign-in by link (GitHub, npm) gets no field: its link arrives in the thread. For the others the field opens at once,
 * within the tap, and closes by itself when the key was found on the machine. An older server (no such answer) keeps
 * the field. */
export function openKey(name: string): Promise<void> {
  if (!isSecretName(name)) return Promise.resolve()
  const link = !!keySource(name).login
  if (!link) openKeyField(name)
  return api.setupKeyAsk(name).then(
    (r) => {
      // Found on the machine, or its sign-in link is in the thread: no field, the thread shows what happened.
      if (r.state === 'found' || r.state === 'link') {
        if (flow?.key === name) setFlow(null)
        focusBossSoon({ mid: r.said })
      } else if (link) openKeyField(name)
    },
    () => {
      if (link) openKeyField(name)
    },
  )
}

/** Le bouton d'un secret demandé, à sa place dans la phrase de weevboss. */
export function KeyChip({ name }: { name: string }) {
  const t = useT(M)
  const [busy, setBusy] = useState(false)
  const go = () => {
    if (busy) return
    setBusy(true)
    void openKey(name).finally(() => setBusy(false))
  }
  return (
    <button type="button" className={`setup-chip living lk-do inline${busy ? ' busy' : ''}`} onClick={go} aria-busy={busy || undefined}>
      {busy ? <span className="spin"><Icon name="star" /></span> : <Icon name={keySource(name).login ? 'arrow' : 'hash'} dir="right" />} {t.keyChip(name)}
    </button>
  )
}

/** Sous un message de weevboss : ses puces, en boutons (le QR de connexion s'affiche tel quel). */
export function SetupChips({ chips }: { chips: string[] }) {
  const list = chips.filter(isBrick)
  if (!list.length) return null
  return (
    <div className="setup-chips">
      {list.map((b) => (b === 'phone' ? <PhoneLink key={b} /> : b === 'history' ? <Bring key={b} /> : b === 'sync' ? <SyncPick key={b} /> : <Chip key={b} brick={b} />))}
    </div>
  )
}

// ---------------------------------------------------------------- le champ du bas pendant un parcours

const maskByCss = typeof CSS !== 'undefined' && CSS.supports?.('-webkit-text-security', 'disc')

export function SetupComposer() {
  const t = useT(M)
  const f = useFlow()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const fields = f ? (f.brick === 'key' ? KEY_FIELDS : (FIELDS[f.brick] ?? [])) : []
  const q = f ? fields[f.step] : undefined
  useEffect(() => {
    setText('')
    setErr(null)
    field.current?.focus({ preventScroll: true })
    // La réponse est prise : la question suivante s'éclaire un instant (sinon le libellé change sur place, sans signe).
    if (f && f.step > 0) flash(form.current)
  }, [f?.brick, f?.step, f?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  // Une question à choix n'a pas de champ : la dictée y est ignorée (sinon le 3e tap enverrait un texte libre comme choix).
  const typed = useRef(false)
  // Un secret ne se dicte pas (l'audio partirait à la transcription).
  typed.current = !!q && q.kind !== 'choice' && !q.secret
  useEffect(() => {
    flowInput = {
      add: (x) => typed.current && setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, '')} ${x}` : x)),
      send: () => typed.current && form.current?.requestSubmit(),
    }
    return () => void (flowInput = null)
  }, [])
  // La réponse vide d'une question facultative a un sens (« vide : root », « vide : Tailscale ») : le bouton reste actif.
  if (!f || !q) return null
  const key = `${f.brick}_${q.name}` as const
  /** Une réponse : la question suivante, ou tout part au serveur (dernière question, ou un choix qui termine). */
  const answer = async (v: string) => {
    if ((!v && !q.optional) || busy) return
    const values = { ...f.values, [q.name]: v }
    // Répondu depuis « pour toi » : l'aperçu revient sur le fil de weevboss, où la suite s'affiche (comme à l'envoi d'un message).
    setTop('boss')
    if (f.step + 1 < fields.length && !q.stop?.includes(v)) return setFlow({ ...f, step: f.step + 1, values })
    setBusy(true)
    setErr(null)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    try {
      const r = (f.brick === 'key' ? await api.setupKey(f.key ?? '', v) : await api.setupApply(f.brick, values)) as ApplyResult
      setFlow(null)
      // Le résultat (ou le même message, déjà là, d'un nouvel essai) est mis en avant dans le fil.
      focusBossSoon({ mid: r.said })
    } catch (e) {
      // Refusé (valeur, serveur injoignable) : on reste sur la question, la réponse dans le champ, et on dit pourquoi.
      setErr((e as Error).message || t.failed)
      flash(form.current)
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void answer(text.trim())
  }
  const label = f.key ? t.q_key(f.key) : t[`q_${key}` as `q_devil_url`]
  // The provider's page that creates what is asked for, right next to the field.
  const page = f.key ? keySource(f.key).create : q.link
  /** One tap instead of a long press: what was just copied on the provider's page goes in and is sent. */
  const paste = async () => {
    try {
      const v = (await navigator.clipboard.readText()).trim()
      if (!v) return field.current?.focus()
      setText(v)
      // Sent at once when it looks like a key (one long word, not an address): otherwise it waits in the field.
      if (q.secret && /^\S{16,}$/.test(v) && !/^https?:/i.test(v)) void answer(v)
      else field.current?.focus()
    } catch {
      // Refused by the browser: the field takes the focus, the keyboard's own « paste » does it.
      field.current?.focus()
    }
  }
  const canPaste = typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function'
  // The box itself is the question (2026-12-17): its colour turns (the theme's ink as its ground), its first line names
  // what is asked with the page that makes it, the field takes the box's width, and its buttons are the box's own row:
  // cancel where the files' « + » sits, paste and send where the mic and the arrow sit. Nothing lies over it.
  const head = (
    <div className="in setup-head">
      <span className="strong setup-label">{label}</span>
      {page && (
        <a className="setup-page" href={page} target="_blank" rel="noopener noreferrer">
          {q.name === 'password' ? t.createPassword : t.createKey}
        </a>
      )}
      {fields.length > 1 && <span className="setup-step">{t.step(f.step + 1, fields.length)}</span>}
      {err && <span className="setup-err" role="alert">{err}</span>}
    </div>
  )
  const cancel = (
    <button type="button" className="tool-btn setup-cancel" onClick={() => setFlow(null)} aria-label={t.cancel}>
      <Icon name="close" />
    </button>
  )
  return (
    <form ref={form} className={`composer band tone setup-form${q.secret ? ' secret' : ''}`} onSubmit={submit} noValidate>
      {head}
      {q.kind === 'choice' ? (
        <div className="in setup-choices" role="group" aria-label={label}>
          {(q.options ?? []).map((o) => (
            <button key={o} type="button" className="setup-pill setup-choice" disabled={busy} onClick={() => void answer(o)}>
              {t[`o_${o}` as 'o_none']}
            </button>
          ))}
          {cancel}
        </div>
      ) : (
      <div className="in setup-row">
        <input
          ref={field}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={f.key ? t.p_key : t[`p_${key}` as `p_devil_url`]}
          aria-label={label}
          // Secret : masqué par le CSS plutôt que type=password là où c'est possible. Un champ mot de passe fait surgir le
          // gestionnaire de mots de passe d'iOS (« mot de passe fort » qui remplit le champ à ta place, trousseau) au
          // lieu du clavier, alors qu'on colle ici un mot de passe d'application ou un jeton, jamais à retenir.
          type={q.secret ? (maskByCss ? 'text' : 'password') : q.kind === 'email' ? 'email' : 'text'}
          className={q.secret && maskByCss ? 'masked' : undefined}
          inputMode={q.kind === 'email' ? 'email' : q.kind === 'url' ? 'url' : undefined}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={f.step + 1 < fields.length ? 'next' : 'send'}
        />
        {cancel}
        {canPaste && !text && (
          <button type="button" className="setup-pill setup-paste" onClick={() => void paste()} disabled={busy}>
            <Icon name="copy" /> {t.paste}
          </button>
        )}
        <button className="send" type="submit" disabled={(!text.trim() && !q.optional) || busy} aria-label={t.next}>
          {busy ? <span className="spin"><Icon name="star" /></span> : <Icon name="arrow" />}
        </button>
      </div>
      )}
    </form>
  )
}

/** The first copy's progress as a share: whole percents, 99 at most until the server says done (then the line goes),
 *  null before there is anything to count. Calmer than « 1683 of 1684 », and `useSyncShare` never lets it go back. */
export const syncShare = (synced: number, total: number): number | null => (total > 0 ? Math.min(99, Math.floor((synced / total) * 100)) : null)

/** The very first copy of the conversations is under way: from the person's yes (and GitHub) to weevboss's « Done »,
 *  never again after it (server/setup.ts `syncing`: sync:start set, vault:summary not yet). */
function useFirstSync(): boolean {
  try {
    return !!useApp().snap.setup?.syncing
  } catch {
    return false // outside the app
  }
}

/** Asks the server how far the first copy is, every few seconds, only while it is under way. */
function useSyncShare(on: boolean, every: number): number | null | undefined {
  const [p, setP] = useState<number | null | undefined>(undefined)
  useEffect(() => {
    if (!on) return setP(undefined)
    let live = true
    // Never backwards: a share once shown stays (the total can grow by a conversation started meanwhile).
    const look = () =>
      api.setupSync().then((r) => {
        if (!live) return
        const now = r.state === 'running' ? syncShare(r.synced, r.total) : undefined
        setP((was) => (now != null && was != null ? Math.max(was, now) : now))
      }).catch(() => undefined)
    void look()
    const timer = window.setInterval(look, every)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [on, every])
  return on ? p : undefined
}

/**
 * The onboarding's sync line (docs/spec/07-vault.md « The onboarding »): under weevboss's « I'm putting your
 * conversations safely on it… », a small calm line (« 35% on your GitHub ») that grows by itself during the very first
 * copy and is gone for good once it is done (weevboss's « Done » says the rest). Nothing to tap, nothing to wait for.
 */
export function SyncLine() {
  const t = useT(M)
  const p = useSyncShare(useFirstSync(), 3000)
  if (p === undefined) return null
  return (
    <p className="sync-line meta" role="status">
      {t.syncLine(p)}
    </p>
  )
}

/** Settings, « conversations », only while there is something for the person (2026-12-07, « I don't get its use »):
 *  not kept yet (a tap brings the step into weevboss's thread), GitHub still to connect (a tap brings its sign-in), or
 *  the very first copy under way, as calmly as the onboarding's line. Once kept and copied, no row at all: the backup
 *  of new conversations is silent, and nothing about it shows anywhere. */
export function SyncStatusLine() {
  const t = useT(M)
  const first = useFirstSync()
  const [p, setP] = useState<{ state: 'off' | 'running' | 'done'; kept?: boolean } | null>(null)
  // Asked once, then again only while an answer of the person's is awaited (not kept, GitHub missing): kept and on
  // its way, the first copy's own share below takes over; kept and done, nothing more to ask.
  const waiting = !p || p.state === 'off'
  useEffect(() => {
    let live = true
    const look = () => api.setupSync().then((r) => live && setP(r)).catch(() => undefined)
    void look()
    if (!waiting) return () => void (live = false)
    const timer = window.setInterval(look, 10_000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [waiting, first])
  const share = useSyncShare(first, 10_000)
  if (!p) return null
  const kept = p.kept ?? p.state !== 'off'
  const line = !kept ? t.syncOff : p.state === 'off' ? t.syncWaitGithub : share !== undefined ? t.syncValue(share) : null
  if (line === null) return null
  const action = !kept ? 'sync' : p.state === 'off' ? 'github' : null
  const go = action
    ? () => {
        setTop('boss')
        void api.setupDo(action, device()).then(() => focusBossSoon(), () => undefined)
      }
    : undefined
  return (
    <Line ch={<Icon name="bubble" />} go={null} value={line} label={t.syncAria(line)} onClick={go}>
      {t.syncConvs}
    </Line>
  )
}
