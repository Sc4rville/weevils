// A conversation whose thread did not load (thread-load.ts): one short plain line under what it shows, and when this
// device has nothing of it yet, its last message as the sessions list knows it. Never a blank thread, never a code.
import { useT } from '../i18n'
import M from '../i18n/loading'

export function ThreadTrouble({ shown, last }: { shown: boolean; last?: string }) {
  const t = useT(M)
  return (
    <div className="thread-trouble" role="status" aria-live="polite">
      {!shown && last && (
        <p className="thread-trouble-last">
          <span className="meta">{t.lastSaid}</span>
          <br />
          {last}
        </p>
      )}
      <p className="meta">{shown ? t.threadBehind : t.threadFailed}</p>
    </div>
  )
}
