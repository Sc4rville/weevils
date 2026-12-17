// A chat saved in the weevbook (« The full chat » under a connected agent's message), read in the app itself: its real
// title, then each message in the app's own thread, the person's on their side and the chat app's on the other, in the
// current theme. 17 Dec 2026: it was a frame of the server's /t/ page, which the home-screen app's service worker
// answered with the app's own page: a frame of colour, no message. One plain line when the chat has none.
import { useEffect, useState } from 'react'
import { api } from '../api'
import type { ThreadView } from '../../shared/threads'
import { useT } from '../i18n'
import M from '../i18n/living-link'
import { Shell } from './shell'
import { Messages } from './bits'
import { WeevilLoading, useLongWait } from './loading'

export function ChatCopy({ id, title }: { id: string; title?: string }) {
  const t = useT(M)
  const [view, setView] = useState<ThreadView | null>(null)
  const [missing, setMissing] = useState(false)
  // A chat handed over a moment ago may still be on its way into the weevbook (the save runs after the delivery, and
  // waits its turn behind the writer): asked again every few seconds, for up to three minutes, before « not found ».
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let off = false
    api.thread(id).then((v) => !off && (setView(v), setMissing(false))).catch(() => {
      if (off) return
      setMissing(true)
      if (tries < 60) setTimeout(() => !off && setTries((n) => n + 1), 3000)
    })
    return () => {
      off = true
    }
  }, [id, tries])
  const gone = missing && tries >= 60
  const saving = useLongWait(missing) && !gone
  const messages = view?.messages.filter((m) => m.role !== 'event') ?? []
  return (
    <Shell slot="agent" kicker={view?.app ? t.chatWith(view.app) : t.chat} title={view?.title || title || (gone ? t.chatGone : '')} scrollHeading>
      <div className="ask-thread chat-copy" data-thread={id}>
        {view && messages.length > 0 && <Messages messages={messages} author={view.app ?? t.chatApp} />}
        {view && !messages.length && <p className="in">{t.chatEmpty}</p>}
        {!view && gone && <p className="in">{t.chatGoneLine}</p>}
        {!view && saving && <p className="in">{t.chatSaving}</p>}
        {!view && !gone && !saving && <WeevilLoading />}
      </div>
    </Shell>
  )
}
