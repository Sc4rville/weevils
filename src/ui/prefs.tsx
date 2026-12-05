import { useEffect, useId, useRef, useState } from 'react'
import { LANGS, LANG_NAMES, installLang, langIsChosen, setLang, useLang, useT, type Lang } from '../i18n'
import M from '../i18n/prefs'
import BM from '../i18n/bands'
import FM from '../i18n/foryou'
import { THEMES } from './app-context'
import { useThemeTry } from './theme-try'
import { Line } from './bits'
import { Icon } from './icons'
import AM from '../i18n/agents'
import { api } from '../api'
import type { AgentsChoice, Tool } from '../../shared/api'
import { ENGINE_NAME } from '../../shared/engines.ts'
import { useApp } from './app-context'
import { startSetup } from './setup'
import { chooseTimeZone, cityOf, deviceTz, useTimeZone, zonesByRegion } from '../time-zone'
import './prefs.css'

/** Settings row: « agents   act on their own ». How every machine's agents work, the same choice as before (on their
 *  own, the default, or asking first, answered from the app); a tap switches it, applied to their next turns. As root,
 *  locked to asking: shown, nothing to tap. Moved here from Your factory › Intelligence (2026-12-01). */
export function AgentsLine({ agents }: { agents: AgentsChoice }) {
  const t = useT(AM)
  const [picked, setPicked] = useState<boolean | null>(null)
  // The snapshot says it now: the tap's own state is forgotten.
  useEffect(() => { if (picked === agents.ask) setPicked(null) }, [agents.ask, picked])
  const ask = picked ?? agents.ask
  const locked = agents.locked === 'root'
  const flip = () => {
    if (locked) return
    navigator.vibrate?.(6)
    setPicked(!ask)
    void api.agentsAsk(!ask).catch(() => setPicked(null))
  }
  return (
    <Line ch={<Icon name="agents" />} go={null} value={ask ? t.settingAsk : t.settingAuto} disabled={locked} label={locked ? t.rootLine : t.settingAria(ask)} onClick={flip}>
      {t.settingName}
    </Line>
  )
}

/** Settings row: « weevboss runs on   Claude » (r1006). The engine it is on right now (after a silent switch, the other
 *  one); a tap opens both engines by the names people know: a connected one becomes weevboss's engine from its next
 *  turn, one not connected yet opens its connection (nothing runs on it before that tap). Main machine only. */
export function EngineLine() {
  const t = useT(M)
  const { snap } = useApp()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<Tool | null>(null)
  const on = snap.bossEngine
  // Connected by the person and signed in on this machine: weevboss can run on it now.
  const connected = snap.connectedEngines?.filter((t) => snap.setup?.[t] !== false)
  useEffect(() => { if (picked && picked === snap.setup?.provider) setPicked(null) }, [picked, snap.setup?.provider])
  if (!connected) return null
  const chosen = picked ?? (on && connected.includes(on) ? on : undefined)
  const pick = (tool: Tool) => {
    setPicking(false)
    if (!connected.includes(tool)) { void startSetup(tool).catch(() => undefined); return }
    navigator.vibrate?.(6)
    setPicked(tool)
    void api.bossEngine(tool).catch(() => setPicked(null))
  }
  return (
    <>
      <Line ch={<Icon name="agents" />} go={null} value={chosen ? ENGINE_NAME[chosen] : t.connect} onClick={() => setPicking((p) => !p)}>
        {t.engine}
      </Line>
      {picking && (
        <div className="lang-pick engine-pick" role="group" aria-label={t.engine}>
          {(['claude', 'codex'] as const).map((tool) => (
            <Line key={tool} ch={tool === chosen ? '✓' : ''} go={null} value={connected.includes(tool) ? undefined : t.connect} onClick={() => pick(tool)}>
              {ENGINE_NAME[tool]}
            </Line>
          ))}
        </div>
      )}
    </>
  )
}

/** Settings row: « language   English ». A tap opens the choices; only a tap on one of them changes the language
 *  (a stray tap once left the whole app in English), on this device only. */
export function LanguageLine() {
  const t = useT(M)
  const lang = useLang()
  const [picking, setPicking] = useState(false)
  const chosen = langIsChosen()
  const pick = (l: Lang | null) => {
    setPicking(false)
    if (l === null ? chosen : !chosen || l !== lang) setLang(l)
  }
  return (
    <>
      <Line ch="A" go={null} value={LANG_NAMES[lang]} onClick={() => setPicking((p) => !p)}>
        {t.language}
      </Line>
      {picking && (
        <div className="lang-pick" role="group" aria-label={t.language}>
          <Line ch={chosen ? '' : '✓'} go={null} onClick={() => pick(null)}>
            {t.followDefault(LANG_NAMES[installLang()])}
          </Line>
          {LANGS.map((l: Lang) => (
            <Line key={l} ch={chosen && l === lang ? '✓' : ''} go={null} onClick={() => pick(l)}>
              <span lang={l}>{LANG_NAMES[l]}</span>
            </Line>
          ))}
        </div>
      )}
    </>
  )
}

/** Settings row: « time zone   Paris ». weevboss and the lines weevils writes read the person's clock (src/time-zone.ts):
 *  this device's zone by itself, told at each visit; a tap opens the choice, a zone picked there stays until « automatic ». */
export function TimeZoneLine() {
  const t = useT(M)
  const st = useTimeZone()
  const [picking, setPicking] = useState(false)
  const here = st?.device ?? deviceTz()
  const tz = st?.tz ?? here
  const chosen = !!st?.chosen
  const pick = (z: string | null) => {
    setPicking(false)
    void chooseTimeZone(z).catch(() => undefined)
  }
  if (!tz) return null
  return (
    <>
      <Line ch={<Icon name="clock" />} go={null} value={cityOf(tz)} onClick={() => setPicking((p) => !p)}>
        {t.timeZone}
      </Line>
      {picking && (
        <div className="lang-pick tz-pick" role="group" aria-label={t.timeZone}>
          <Line ch={chosen ? '' : '✓'} go={null} onClick={() => pick(null)}>
            {t.tzAuto(cityOf(deviceTz() || here))}
          </Line>
          {/* Hundreds of zones: the phone's own picker, laid over a row that looks like the others. */}
          <label className="row tz-other">
            <span className="in">
              <span className="st" aria-hidden>{chosen ? '✓' : ''}</span>
              <span className="stack-text"><span className="ellipsis">{t.tzOther}</span></span>
              {chosen && <span className="val">{cityOf(tz)}</span>}
            </span>
            <select aria-label={t.tzOther} value={chosen ? tz : ''} onChange={(e) => e.target.value && pick(e.target.value)}>
              <option value="" disabled>{t.tzOther}</option>
              {zonesByRegion().map(([region, zones]) => (
                <optgroup key={region} label={region}>
                  {zones.map((z) => <option key={z} value={z}>{z.includes('/') ? z.slice(z.indexOf('/') + 1).replace(/_/g, ' ') : z}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
      )}
    </>
  )
}

/** Settings row: « theme   light ». A tap opens every theme the app has, by name; a tap on one applies it at once and
 *  the list stays open, to try the next one. While a theme is only being tried (a For you post, a link), the first
 *  line goes back to the person's own. */
export function ThemeLine() {
  const t = useT(BM)
  const f = useT(FM)
  const { theme, trying, back, pick } = useThemeTry()
  const [picking, setPicking] = useState(false)
  return (
    <>
      <Line ch="~" go={null} value={t.themeName(theme)} onClick={() => setPicking((p) => !p)}>
        {t.themeLabel}
      </Line>
      {picking && (
        <div className="lang-pick theme-pick" role="group" aria-label={t.themeLabel}>
          {trying && (
            <Line ch="←" go={null} onClick={back}>
              {f.themeBack} ({t.themeName(trying.before)})
            </Line>
          )}
          {THEMES.map((id) => (
            <Line key={id} ch={id === theme ? '✓' : ''} go={null} onClick={() => pick(id)}>
              {t.themeName(id)}
            </Line>
          ))}
        </div>
      )}
    </>
  )
}

export function LanguageButton({ compact = false }: { compact?: boolean }) {
  const t = useT(M)
  const lang = useLang()
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const chosen = langIsChosen()
  useEffect(() => {
    if (!open) return
    dialog.current?.showModal()
    dialog.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
  }, [open])
  const pick = (value: Lang | null) => { setLang(value); dialog.current?.close() }
  return <>
    <button type="button" className="language-trigger" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-controls={id} aria-expanded={open} aria-label={`${t.language} · ${LANG_NAMES[lang]}`}>{compact ? lang.toUpperCase() : LANG_NAMES[lang]}</button>
    <dialog ref={dialog} id={id} className="language-dialog band" aria-labelledby={`${id}-title`} onClose={() => setOpen(false)} onClick={(e) => {
      if (e.target !== e.currentTarget) return
      const box = e.currentTarget.getBoundingClientRect()
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) e.currentTarget.close()
    }}>
      <div className="language-dialog-head"><h2 id={`${id}-title`}>{t.language}</h2><button type="button" className="ch" aria-label={t.closeLanguage} onClick={() => dialog.current?.close()}><Icon name="close" /></button></div>
      <div className="language-options" role="group" aria-label={t.language}>
        <button type="button" aria-pressed={!chosen} onClick={() => pick(null)}>{t.followDefault(LANG_NAMES[installLang()])}</button>
        {LANGS.map((value) => <button key={value} type="button" aria-pressed={chosen && value === lang} onClick={() => pick(value)}><span lang={value}>{LANG_NAMES[value]}</span></button>)}
      </div>
    </dialog>
  </>
}
