// A secret in a conversation (shared/secrets.ts): drawn masked, with a « copy » control. The value is never on screen:
// a secret the server masked is asked of it at the tap (GET /api/secret/<id>) and goes straight to the clipboard; one
// an older server still sent in clear was masked here, its value kept in memory for that same copy.
import { useEffect, useRef, useState } from 'react'
import { MASK } from '../../shared/secrets.ts'
import { api } from '../api'
import { useT } from '../i18n'
import C from '../i18n/copy'
import { copyText } from './copy'
import { localSecret } from './secret-store'

/** The value behind a marker, at the moment of the copy. */
const valueOf = (id: string): Promise<string> => {
  const mine = localSecret(id)
  return mine !== undefined ? Promise.resolve(mine) : api.secret(id).then((r) => r.value)
}

/** The clipboard, kept within the tap on iPhone: the value arrives as a promise handed to the clipboard at once. */
async function copySecret(id: string): Promise<boolean> {
  const mine = localSecret(id)
  if (mine !== undefined) return copyText(mine)
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': valueOf(id).then((v) => new Blob([v], { type: 'text/plain' })) })])
      return true
    } catch {
      // Older browsers: the value first, then the usual copy.
    }
  }
  try {
    return await copyText(await valueOf(id))
  } catch {
    return false
  }
}

export function SecretChip({ id }: { id: string }) {
  const t = useT(C)
  const [state, setState] = useState<'' | 'done' | 'failed'>('')
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <span className="secret">
      <span className="secret-mask" role="img" aria-label={t.secret}>{MASK}</span>
      <button type="button" className="living lk-do secret-copy" aria-label={t.copySecret} title={t.copySecret}
        onClick={async (e) => {
          e.stopPropagation()
          const ok = await copySecret(id)
          if (ok) navigator.vibrate?.(12)
          setState(ok ? 'done' : 'failed')
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => setState(''), 1600)
        }}
        onPointerDown={(e) => e.stopPropagation()}>
        {state === 'done' ? t.copied : state === 'failed' ? t.copyFailed : t.copy}
      </button>
    </span>
  )
}
