import { WeevilMark } from '../../src/ui/loading.tsx'
// weevils next's full-screen calm states (docs: the house style, one plain sentence and the one thing to do): signing
// in, a machine that doesn't answer, and the miniature weevil when the connection drops with the app open.
// The words are the catalog's (src/i18n/login.ts), never the server's bare ones.
import { useState } from 'react'
import { useT } from '../../src/i18n/index.ts'
import LM from '../../src/i18n/login.ts'
import { Icon } from '../../src/ui/icons.tsx'
import { Weevil } from '../../src/ui/weevil.tsx'

/** Sign-in: the login link opens straight in; else the access code, once per device. A refused login link and a
 *  wrong code each say so in one plain sentence (never the server's bare words). */
export function SignIn({ login, linkFailed = false }: { login: (code: string) => Promise<void>; linkFailed?: boolean }) {
  const t = useT(LM)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const said = error || (linkFailed ? t.linkFailed : '')
  return (
    <main className="nx-signin band" style={{ '--c': 'var(--agent)' } as React.CSSProperties}>
      <div className="nx-calm">
        <Weevil className="nx-logo-big" walking={busy} />
        <p>{t.intro}</p>
        <form onSubmit={(e) => {
          e.preventDefault()
          if (!code.trim() || busy) return
          setBusy(true)
          setError('')
          login(code).catch((err) => {
            const status = (err as { status?: number }).status
            setError(status === 401 || status === 403 ? t.wrong : status === 429 ? t.tooMany : (err as Error).message)
          }).finally(() => setBusy(false))
        }}>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t.codeField} aria-label={t.codeField} autoComplete="current-password" autoCapitalize="off" autoCorrect="off" spellCheck={false} type="password" />
          <button className="nx-send" aria-label={t.signIn} disabled={!code.trim() || busy}><Icon name="arrow" dir="right" /></button>
        </form>
        {said && <p className="nx-calm-note" role="alert">{said}</p>}
      </div>
    </main>
  )
}

/** The machine doesn't answer (off, asleep, no network, restarting): not a sign-out, so no code is asked. One calm
 *  line, weevils asking again by itself (data.ts useAuth), and a way to ask now. */
export function Away({ retry }: { retry: () => void }) {
  const t = useT(LM)
  return (
    <main className="nx-signin band" style={{ '--c': 'var(--agent)' } as React.CSSProperties} role="status">
      <div className="nx-calm">
        <Weevil walking className="nx-logo-big" />
        <span className="wv-announcement">{t.away} {t.awayMore}</span>
        <p><a className="living lk-do" href="/" onClick={(e) => { e.preventDefault(); retry() }}>{t.tryNow}</a></p>
      </div>
    </main>
  )
}

/** The connection dropped while the app is open: a small walking weevil, the screen as it was under it. */
/** The connection dropped for a moment: a still weevil in the top bar's own room (beside weevboss's menu, or in
 *  weevboss's strip over a session), never laid over the thread (2026-12-18: fixed under the bar, it sat on a reply's
 *  words on a computer). */
export function Reconnecting({ top, inline = false }: { top?: number; inline?: boolean } = {}) {
  const t = useT(LM)
  return (
    <div className={`nx-reconnecting${inline ? ' inline' : ''}`} style={top !== undefined ? { top } : undefined}>
      <WeevilMark label={t.reconnecting} />
    </div>
  )
}
