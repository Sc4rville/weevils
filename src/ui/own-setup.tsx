// « Your setup »: the person's « / » page, opened from their own column (next/src/own.tsx). What is theirs on this
// weevils, in plain sentences (2026-12-17, « quand je clique sur les files […] je ne comprends rien »): what weevboss
// remembers, their look (theme, own themes, touches, photo), the names kept out of anything public, and their settings
// read as facts (« Connected   Claude, Codex, GitHub », « Dictation   on »). Never a file name, a backup, a key's file
// or a value: the keys are named by their service only, and the folder itself waits behind one quiet last line,
// « Technical files », for the curious (the explorer, server/own-files.ts rules).
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/own-setup'
import { useApp } from './app-context'
import { Line } from './bits'
import { WeevilLoading } from './loading'
import { ThemeLine } from './prefs'
import { Shell } from './shell'

type Overview = Awaited<ReturnType<typeof api.ownOverview>>

/** The engines and accounts the person connected, by name, in the app's order. Exported for tests. */
export function connectedNames(setup?: { claude?: boolean; codex?: boolean; github?: boolean }): string[] {
  if (!setup) return []
  return [setup.claude && 'Claude', setup.codex && 'Codex', setup.github && 'GitHub'].filter((x): x is string => !!x)
}

export function OwnSetupPage() {
  const t = useT(M)
  const { snap, push } = useApp()
  const [o, setO] = useState<Overview | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let off = false
    api.ownOverview().then((r) => !off && setO(r)).catch(() => !off && setErr(true))
    return () => { off = true }
  }, [])
  const custom = snap.config?.custom
  const own = snap.config?.own
  const setup = snap.setup
  const connected = connectedNames(setup)
  const yes = (v: boolean) => (v ? t.on : t.off)
  // A setting's mark says it at a glance: ✓ on, − off.
  const mark = (v: boolean) => (v ? '✓' : '−')
  return (
    <Shell slot="agent" kicker={own?.name ?? ''} title={t.title}>
      {!o && !err && <WeevilLoading />}
      {(o || err) && (
        <>
          <div className="in label">{t.remembered}</div>
          <Line ch="*" meta={t.memoryMeta(o?.memory ?? 0)} onClick={() => push({ kind: 'memory' })}>{t.memory}</Line>

          <div className="in label">{t.look}</div>
          <ThemeLine />
          {(custom?.themes ?? []).map((th) => (
            <Line key={th.id} ch="~" meta={t.ownTheme} onClick={() => push({ kind: 'own-file', path: `custom/themes/${th.id}.css` })}>{th.name}</Line>
          ))}
          {custom?.style && <Line ch="~" meta={t.styleMeta} onClick={() => push({ kind: 'own-file', path: 'custom/style.css' })}>{t.style}</Line>}
          <Line ch="~" go={null} value={own?.avatar ? t.photoOn : t.photoOff}>{t.photo}</Line>

          {!!o?.guard && (
            <>
              <div className="in label">{t.private}</div>
              <Line ch="!" meta={t.guardMeta(o.guard)} onClick={() => push({ kind: 'own-file', path: 'public-guard.txt' })}>{t.guard}</Line>
            </>
          )}

          <div className="in label">{t.settings}</div>
          <Line ch={mark(connected.length > 0)} go={null} value={connected.length ? connected.join(', ') : t.nothing}>{t.connected}</Line>
          {setup && <Line ch={mark(setup.voice)} go={null} value={yes(setup.voice)}>{t.voice}</Line>}
          {setup && <Line ch={mark(setup.dictation)} go={null} value={yes(setup.dictation)}>{t.dictation}</Line>}
          {snap.config?.autoUpdate !== undefined && <Line ch={mark(!!snap.config.autoUpdate)} go={null} value={snap.config.autoUpdate ? t.auto : t.byHand}>{t.updates}</Line>}
          {!!o?.keys.length && <Line ch="✓" go={null} meta={o.keys.join(', ')}>{t.keys}</Line>}

          {o?.code && <Line ch="/" meta={t.codeMeta} onClick={() => push({ kind: 'own-files', dir: 'weevils', tech: true })}>{t.code}</Line>}
          {!!o?.files && (
            <Line ch="/" className="own-tech" meta={t.techMeta(o.files)} onClick={() => push({ kind: 'own-files', tech: true })}>{t.tech}</Line>
          )}
        </>
      )}
    </Shell>
  )
}
