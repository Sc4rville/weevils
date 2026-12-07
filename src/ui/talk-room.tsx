// The talk room (shared/talks.ts, docs/talks.md): a calm space with nothing but the thread. One topic, big bold lines,
// voice first: the team's line is written word by word as it is said, the person answers aloud with one tap on the
// microphone (typing stays possible), options are coloured links to tap or simply say, and « wrap up » writes down
// what is kept (the project's docs, the requests) and shows it here. On a computer it opens in place over the whole
// For you area; on a phone it is a full-screen space. Back: the chevron, Escape, or a swipe right. Leaving keeps the
// place (talk-store.ts savePlace): coming back picks up mid-sentence.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'motion/react'
import { ACTION_KINDS, type Talk, type TalkAct, type TalkLine, type TalkOption, type TalkSay } from '../../shared/talks.ts'
import { api } from '../api'
import { getLang, useT } from '../i18n'
import M from '../i18n/talks'
import { useApp } from './app-context'
import { spring } from './bits'
import { ITEM_SAYS, stopVoice, voiceUrl } from './foryou-voice'
import { Icon } from './icons'
import { TalkDrawing, roleName, roleStyle } from './talk-card'
import { focusBoss } from './follow'
import { actInTalk, closeTalk, forgetOpenTalk, laterTalk, loadPlace, pickUp, revealed, runsOf, savePlace, sayInTalk, settleTalk, talkAudio, useOpenTalk, useTalk, wordsOf } from './talk-store'
import './living-link'
import './talks.css'

/** From this width the room opens in place over For you's area; under it, a full-screen space. */
export const ROOM_WIDE = 760
/** A breath between two lines of the team. */
const BETWEEN_MS = 380

// ------------------------------------------------------------------ the host

/** Hosts the open talk's room: drawn over For you's area on a computer (the pane around `anchor`), full screen on a
 *  phone. Rendered by ForYouPage. */
export function TalkRoomHost({ anchor }: { anchor: RefObject<HTMLElement | null> }) {
  const id = useOpenTalk()
  useEffect(() => () => forgetOpenTalk(), [])
  if (typeof document === 'undefined') return null
  return createPortal(<AnimatePresence>{id && <TalkRoom key={id} id={id} anchor={anchor} />}</AnimatePresence>, document.body)
}

/** Where the room sits: the For you pane's box on a wide screen, the whole screen otherwise. */
function useRoomBox(anchor: RefObject<HTMLElement | null>): CSSProperties {
  const [box, setBox] = useState<CSSProperties>({ inset: 0 })
  useLayoutEffect(() => {
    const place = () => {
      const page = anchor.current
      const pane = (page?.closest('.nx-pane') as HTMLElement | null) ?? page
      if (!pane || window.innerWidth < ROOM_WIDE) return setBox({ inset: 0 })
      const r = pane.getBoundingClientRect()
      if (r.width < 10 || r.height < 10) return setBox({ inset: 0 })
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height })
    }
    place()
    addEventListener('resize', place)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    const pane = (anchor.current?.closest('.nx-pane') as HTMLElement | null) ?? anchor.current
    if (pane && ro) ro.observe(pane)
    return () => { removeEventListener('resize', place); ro?.disconnect() }
  }, [anchor])
  return box
}

// ------------------------------------------------------------------ the reveal

/** The line being written and how many of its words are out. Lines before it are whole, lines after it wait. */
function useReveal(id: string, talk: Talk | null, held: boolean) {
  const lines = talk?.lines ?? []
  const [pos, setPos] = useState<{ index: number; from: number } | null>(null)
  const [shown, setShown] = useState(0)
  const ready = !!talk && lines.length > 0
  // Where to start: the place kept on this device, or the first line.
  useEffect(() => {
    if (!ready || pos) return
    const at = talk?.state === 'settled' ? { index: lines.length, word: 0 } : pickUp(lines, loadPlace(id))
    setPos({ index: at.index, from: at.word })
    setShown(at.word)
  }, [ready, pos, id, lines, talk?.state])
  // A line taken back (a failed send): never wait past the end.
  useEffect(() => {
    if (pos && pos.index > lines.length) setPos({ index: lines.length, from: 0 })
  }, [pos, lines.length])
  const line: TalkLine | undefined = pos ? lines[pos.index] : undefined
  // The person's own lines are whole at once: on to the next.
  useEffect(() => {
    if (pos && line && line.who === 'you') { setPos({ index: pos.index + 1, from: 0 }); setShown(0) }
  }, [pos, line])
  const voice = line && line.who === 'team' ? talk?.voices?.[line.role ?? talk.role] : undefined
  const lineId = line?.who === 'team' ? line.id : ''
  const lineText = line?.who === 'team' ? line.text : ''
  useEffect(() => {
    if (!pos || !lineId || held) return
    const total = wordsOf(lineText).length
    const from = Math.min(pos.from, total)
    let stop = false
    let raf = 0
    let last = -1
    const show = (n: number) => {
      if (n === last) return
      last = n
      setShown(n)
      savePlace(id, { line: lineId, word: n })
    }
    const done = () => {
      if (stop) return
      show(total)
      stop = true
      const index = pos.index
      setTimeout(() => setPos((p) => (p && p.index === index ? { index: index + 1, from: 0 } : p)), BETWEEN_MS)
    }
    // Without speech (or when it cannot play): a calm reading pace.
    let t0 = 0
    let base = -1
    const read = () => {
      if (stop) return
      if (base < 0) { base = last < 0 ? from : last; t0 = performance.now() }
      const n = revealed(total, base, { elapsed: performance.now() - t0 })
      show(n)
      if (n >= total) return done()
      raf = requestAnimationFrame(read)
    }
    const a = voice ? talkAudio() : null
    if (!a || !voice) {
      read()
    } else {
      window.dispatchEvent(new Event(ITEM_SAYS))
      stopVoice()
      const rest = wordsOf(lineText).slice(from).join(' ')
      let playing = false
      const follow = () => {
        if (stop) return
        show(revealed(total, from, { audio: { time: a.currentTime, duration: a.duration, ended: a.ended } }))
        raf = requestAnimationFrame(follow)
      }
      a.onplaying = () => { if (!playing) { playing = true; follow() } }
      a.onended = () => { cancelAnimationFrame(raf); done() }
      a.onerror = () => { cancelAnimationFrame(raf); if (!stop) read() }
      a.src = voiceUrl(rest, voice)
      try {
        void a.play()?.catch((e: unknown) => { if ((e as { name?: string })?.name !== 'AbortError' && !stop) read() })
      } catch { read() }
    }
    return () => {
      stop = true
      cancelAnimationFrame(raf)
      if (a) { a.onplaying = a.onended = a.onerror = null; a.pause() }
      // Left mid-line: the next time picks up from the word it reached.
      setPos((p) => (p && p.index === pos.index && last >= 0 ? { index: p.index, from: last } : p))
    }
  }, [pos, lineId, lineText, voice, id, held])
  /** The person speaks over the team: everything the team said so far is out whole. */
  const finish = useCallback(() => {
    const team = [...lines].reverse().find((l) => l.who === 'team')
    if (!pos || pos.index >= lines.length || !team) return
    savePlace(id, { line: team.id, word: wordsOf(team.text).length })
    setPos({ index: lines.length, from: 0 })
  }, [pos, lines, id])
  return { index: pos?.index ?? 0, shown, started: !!pos, finish }
}

// ------------------------------------------------------------------ the voice

type Rec = 'off' | 'on' | 'wait'
const MIME = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']
const toB64 = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onerror = () => reject(new Error('read'))
  r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
  r.readAsDataURL(b)
})
/** The app never reloads itself while someone speaks or their words are on the way (src/update-guard.ts). */
const guard = (s: Rec) => {
  if (typeof document === 'undefined') return
  if (s === 'off') delete document.documentElement.dataset.dictation
  else document.documentElement.dataset.dictation = s
}

function useMic(onText: (text: string) => void, onFail: (why: 'off' | 'empty') => void) {
  const [rec, setRec] = useState<Rec>('off')
  const cur = useRef<MediaRecorder | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const set = (s: Rec) => { if (!alive.current && s !== 'off') return; guard(s); setRec(s) }
  const start = async () => {
    if (rec !== 'off') return
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // The room closed while the phone asked for the mic: nothing records, nothing holds the app.
      if (!alive.current) { stream.getTracks().forEach((t) => t.stop()); guard('off'); return }
      const type = MIME.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t))
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      const parts: Blob[] = []
      const tracks = stream
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
      r.onstop = async () => {
        tracks.getTracks().forEach((t) => t.stop())
        cur.current = null
        set('wait')
        try {
          const blob = new Blob(parts, { type: r.mimeType || type || 'audio/mp4' })
          const text = blob.size < 800 ? '' : (await api.transcribe(blob.type, await toB64(blob), getLang())).text.trim()
          if (text) onText(text)
          else onFail('empty')
        } catch {
          onFail('empty')
        } finally {
          set('off')
        }
      }
      cur.current = r
      r.start(1000)
      set('on')
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      set('off')
      onFail('off')
    }
  }
  const stop = () => { if (cur.current && cur.current.state !== 'inactive') cur.current.stop() }
  useEffect(() => () => { const r = cur.current; if (r && r.state !== 'inactive') { r.onstop = null; r.stop(); r.stream.getTracks().forEach((t) => t.stop()) } guard('off') }, [])
  return { rec, start, stop }
}

// ------------------------------------------------------------------ the room

function TalkRoom({ id, anchor }: { id: string; anchor: RefObject<HTMLElement | null> }) {
  const t = useT(M)
  const app = useApp()
  const { snap } = app
  const calm = useReducedMotion()
  const v = useTalk(id)
  const talk = v.talk
  const box = useRoomBox(anchor)
  const body = useRef<HTMLDivElement>(null)
  const canSpeak = snap.setup?.dictation !== false && typeof navigator !== 'undefined' && !!navigator.mediaDevices
  const [typing, setTyping] = useState(!canSpeak)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const mic = useMic((heard) => void sayInTalk(id, { text: heard, via: 'voice' }), (why) => {
    setNote(why === 'off' ? t.micOff : t.nothingHeard)
    if (why === 'off') setTyping(true)
  })
  const reveal = useReveal(id, talk, mic.rec !== 'off')
  // A failed send gives the words back, in the field.
  useEffect(() => { if (v.draft) { setText(v.draft); setTyping(true) } }, [v.draft])
  // Escape: back to For you.
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') closeTalk() }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])
  // The thread follows the words as they come (unless the person scrolled back up to read).
  useEffect(() => {
    const el = body.current
    if (!el) return
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight
  }, [reveal.index, reveal.shown, v.thinking, talk?.outcome])
  const project = talk?.projectId ? snap.projects.find((p) => p.id === talk.projectId)?.name ?? talk.projectId : ''
  const lines = talk?.lines ?? []
  const shownLines = lines.slice(0, Math.min(lines.length, reveal.index + 1))
  const runs = talk ? runsOf(shownLines, talk.role) : []
  // Settled, or set aside / faded meanwhile (another device): nothing more to say in it.
  const settled = !!talk && talk.state !== 'open'
  const spoke = lines.some((l) => l.who === 'you')
  const allOut = reveal.started && reveal.index >= lines.length
  const options = talk && !settled && !spoke && allOut ? talk.options ?? [] : []
  const act = (a: TalkAct, fallback?: TalkSay) => { setNote(''); reveal.finish(); talkAudio()?.pause(); void actInTalk(id, a, fallback) }
  // On a topic an agent brought, an option is an action: it goes to weevboss at once.
  const say = (o: TalkOption) => {
    if (talk && !o.setting && ACTION_KINDS.includes(talk.kind)) return act({ to: 'action', text: o.label }, { text: o.label, via: 'text', option: o.id })
    setNote('')
    void sayInTalk(id, { text: o.label, via: 'text', option: o.id })
  }
  const exits = talk && !settled && allOut && !v.thinking && !v.acting ? talk.exits : undefined
  const toSession = (sid: string) => { closeTalk(); app.push({ kind: 'session', id: sid }) }
  const toBoss = () => { closeTalk(); focusBoss() }
  // The colour wash: an action (or the talk) sent to weevboss. It plays when it happens here; a talk already sent shows
  // the colour still.
  const wasOpen = useRef(talk?.state !== 'settled')
  const washBoss = v.acting === 'boss' || !!talk?.outcome?.boss
  const washText = v.acting === 'action' ? v.actText : talk?.outcome?.sent ?? ''
  const washing = !!v.acting || (settled && (!!talk?.outcome?.sent || !!talk?.outcome?.boss))
  const send = () => {
    const words = text.trim()
    if (!words) return
    setText('')
    setNote('')
    reveal.finish()
    void sayInTalk(id, { text: words, via: 'text' })
  }
  const tapMic = () => {
    setNote('')
    if (mic.rec === 'on') return mic.stop()
    reveal.finish()
    talkAudio()?.pause()
    void mic.start()
  }
  // A swipe right goes back, on a touch screen (with a mouse, dragging selects text).
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const drag = !touch ? {} : {
    drag: 'x' as const,
    dragDirectionLock: true,
    dragConstraints: { left: 0, right: 0 },
    dragElastic: { left: 0, right: 0.9 },
    dragSnapToOrigin: true,
    onDragEnd: (_: unknown, info: PanInfo) => { if (info.offset.x > 110 || info.velocity.x > 600) closeTalk() },
  }
  const role = talk?.role ?? 'ceo'
  const headline = talk ? (talk.kind === 'plain' ? t.weNeedToTalk : talk.headline) : ''
  return (
    <motion.div
      className="tk-room"
      style={{ ...roleStyle(role), ...box }}
      role="dialog"
      aria-modal="true"
      aria-label={headline || t.room}
      initial={calm ? { opacity: 0 } : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      exit={calm ? { opacity: 0 } : { opacity: 0, y: 28 }}
      transition={spring}
      {...drag}
    >
      <div className="tk-room-top">
        <button type="button" className="tk-room-back living lk-open" aria-label={t.back} onClick={closeTalk}><Icon name="chevron" dir="left" /></button>
        {/* The role signs the first line below: up here only the project, so no name is said twice. */}
        <p className="tk-kicker">{project && <span>{project}</span>}</p>
        {talk && !settled && <button type="button" className="tk-link tk-room-later living lk-do tk-quiet" onClick={() => void laterTalk(id)}>{t.notNow}</button>}
      </div>
      <div ref={body} className="tk-room-body" data-scroll>
        <div className="tk-room-in">
          {talk?.against && <p className="tk-room-against">{talk.against}</p>}
          {headline && <h2 className="tk-room-topic">{headline}</h2>}
          {talk?.handled && <p className="tk-handled"><Icon name="check" /><span>{talk.handled.line}</span></p>}
          {talk?.picture && talk.picture.type !== 'next' && <TalkDrawing p={talk.picture} />}
          {runs.map((run) => (
            <section key={run.key} className={`tk-run tk-${run.who}`}>
              <p className="tk-who">{run.who === 'you' ? t.roleYou : roleName(t, run.role ?? role)}</p>
              {run.lines.map((l) => {
                const at = lines.indexOf(l)
                const current = l.who === 'team' && at === reveal.index
                return <p key={l.id} className="tk-line">{current ? <Words text={l.text} shown={reveal.shown} /> : l.text}</p>
              })}
            </section>
          ))}
          {!!options.length && (
            <ul className="tk-room-options">
              {options.map((o) => (
                <li key={o.id}>
                  <button type="button" className="tk-option living lk-do" onClick={() => say(o)}>{o.label}</button>
                  {o.detail && <span>{o.detail}</span>}
                </li>
              ))}
            </ul>
          )}
          {exits && (
            <ul className="tk-room-options tk-exits">
              {exits.action && <li><button type="button" className="tk-option living lk-do" onClick={() => act({ to: 'action', text: exits.action })}>{exits.action}</button></li>}
              {exits.session && <li><button type="button" className="tk-exit living lk-open" onClick={() => toSession(exits.session!.id)}>{t.continueIn(exits.session.name)}</button></li>}
              {exits.boss && <li><button type="button" className="tk-exit living lk-open" onClick={() => act({ to: 'boss' })}>{t.takeToBoss}</button></li>}
            </ul>
          )}
          {v.thinking && (
            <section className="tk-run tk-team tk-thinking" aria-live="polite">
              {runs.at(-1)?.who !== 'team' && <p className="tk-who">{roleName(t, role)}</p>}
              <p className="tk-line"><span className="tk-dots" role="img" aria-label={t.thinking}><i /><i /><i /></span></p>
            </section>
          )}
          {settled && talk?.outcome && <Recap talk={talk} />}
          {settled && !talk?.outcome && <p className="tk-note" role="status">{t.ended}</p>}
          {(v.error || note) && <p className="tk-note" role="status">{v.error || note}</p>}
        </div>
      </div>
      {talk && !settled && (
        <div className="tk-room-foot">
          {typing ? (
            <form className="tk-type" onSubmit={(e) => { e.preventDefault(); send() }}>
              <textarea autoFocus rows={2} value={text} placeholder={t.typeHere} aria-label={t.typeHere}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
              <p className="tk-foot-links">
                {canSpeak && <button type="button" className="tk-link living lk-do" onClick={() => setTyping(false)}>{t.voice}</button>}
                {spoke && <button type="button" className="tk-link living lk-do" disabled={v.wrapping || v.thinking} onClick={() => void settleTalk(id)}>{v.wrapping ? t.wrapping : t.wrapUp}</button>}
                <button type="submit" className="tk-link tk-send living lk-do" disabled={!text.trim() || v.thinking || v.wrapping}>{t.send}</button>
              </p>
            </form>
          ) : (
            <div className="tk-voice">
              <button type="button" className="tk-link tk-side living lk-do" onClick={() => setTyping(true)}>{t.type}</button>
              <button type="button" className={`tk-mic tk-mic-${mic.rec} living lk-do`} disabled={mic.rec === 'wait' || v.thinking || v.wrapping} aria-pressed={mic.rec === 'on'}
                aria-label={mic.rec === 'on' ? t.stopSpeaking : mic.rec === 'wait' ? t.writingDown : t.speak} onClick={tapMic}>
                {mic.rec === 'on' ? <span className="tk-mic-live" aria-hidden><i /><i /><i /><i /><i /></span> : <Icon name="mic" />}
              </button>
              {spoke ? (
                <button type="button" className="tk-link tk-side living lk-do" disabled={v.wrapping || v.thinking || mic.rec !== 'off'} onClick={() => void settleTalk(id)}>{v.wrapping ? t.wrapping : t.wrapUp}</button>
              ) : <span className="tk-side" />}
            </div>
          )}
          {mic.rec !== 'off' && <p className="tk-hear" role="status">{mic.rec === 'on' ? t.listening : t.writingDown}</p>}
        </div>
      )}
      {washing && (
        <div className={`tk-wash living lk-do${wasOpen.current && !calm ? ' tk-wash-play' : ''}`} role="status" aria-live="polite">
          <div className="tk-wash-words">
            <p className="tk-wash-kicker">{washBoss ? t.washBoss : t.washSent}</p>
            <p className="tk-wash-line">{washBoss ? headline : washText}</p>
            {!v.acting && <p><button type="button" className="tk-wash-go" onClick={washBoss ? toBoss : closeTalk}>{washBoss ? t.openBoss : t.backToFy}</button></p>}
          </div>
        </div>
      )}
    </motion.div>
  )
}

/** The line being said: its words out so far, the rest kept in place but not yet there (nothing jumps). */
export function Words({ text, shown }: { text: string; shown: number }) {
  const words = wordsOf(text)
  return (
    <>
      <span className="tk-said">{words.slice(0, shown).join(' ')}</span>
      {shown < words.length && <span className="tk-unsaid" aria-hidden>{(shown ? ' ' : '') + words.slice(shown).join(' ')}</span>}
    </>
  )
}

/** What the talk left: its recap, what was decided, what was added, where it was written. */
function Recap({ talk }: { talk: Talk }) {
  const t = useT(M)
  const o = talk.outcome!
  return (
    <section className="tk-recap" aria-label={t.keep}>
      <p className="tk-who">{t.keep}</p>
      <p className="tk-line">{o.summary}</p>
      {!!o.decisions.length && <ul className="tk-kept">{o.decisions.map((d) => <li key={d.text}><b>{t.decided}</b> {d.text}{d.ref && <span className="tk-ref"> · {d.ref}</span>}</li>)}</ul>}
      {!!o.asks.length && <ul className="tk-kept">{o.asks.map((d) => <li key={d.text}><b>{t.asked}</b> {d.text}{d.ref && <span className="tk-ref"> · {d.ref}</span>}</li>)}</ul>}
      {o.choice && <ul className="tk-kept"><li><b>{t.decided}</b> {o.choice.label}</li></ul>}
      <p className="tk-written">{o.written.length ? `${t.writtenTo} ${o.written.join(' · ')}` : t.nothingWritten}</p>
      <p><button type="button" className="tk-link living lk-open" onClick={closeTalk}>{t.close}</button></p>
    </section>
  )
}
