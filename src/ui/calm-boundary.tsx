import { Weevil } from './weevil'
import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from 'react'
import { tr } from '../i18n'
import M from '../i18n/calm-boundary'

/** When the last quiet reload happened (this tab only): a second snag within AGAIN_MS is a loop, not a hiccup. */
const KEY = 'weevils-calm-reload'
const AGAIN_MS = 60_000

/**
 * Reloads the page once, quietly. false when a reload already happened less than a minute ago (or the tab can't
 * remember one): reloading again would only loop, so the caller shows its one calm line instead.
 */
export function quietReload(now = Date.now(), reload: () => void = () => location.reload()): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY)) || 0
    if (now - last < AGAIN_MS) return false
    sessionStorage.setItem(KEY, String(now))
  } catch {
    return false
  }
  reload()
  return true
}

/**
 * Around the whole app (src/main.tsx, next/src/main.tsx). A bug that breaks the screen while it draws used to leave a
 * blank page, or a raw error: never feel blocked (2026-12-05). weevils reloads quietly (a stale bundle after an
 * update, a passing glitch: a fresh load is the fix), saying « one moment » meanwhile; when it already did a moment
 * ago, one friendly line in the theme's colours with the way on as a link. Never red, never a stack trace.
 */
export class CalmBoundary extends Component<{ children: ReactNode; reload?: () => void }, { snag: false | 'reloading' | 'stuck' }> {
  state: { snag: false | 'reloading' | 'stuck' } = { snag: false }

  static getDerivedStateFromError(): { snag: 'reloading' } {
    return { snag: 'reloading' }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[weevils] the screen tripped:', error, info.componentStack)
    if (!quietReload(Date.now(), this.props.reload)) this.setState({ snag: 'stuck' })
  }

  render() {
    if (!this.state.snag) return this.props.children
    const t = tr(M)
    return (
      <main className="calm-snag band" role="status" style={{ '--c': 'var(--agent)' } as CSSProperties}>
        {this.state.snag === 'reloading' ? (
          <><Weevil walking /><span className="wv-announcement">{t.reloading}</span></>
        ) : (
          <p>
            {t.snag}
            <a className="living lk-do" href="/" onClick={(e) => { e.preventDefault(); (this.props.reload ?? (() => location.reload()))() }}>
              {t.again}
            </a>
            .
          </p>
        )}
      </main>
    )
  }
}
