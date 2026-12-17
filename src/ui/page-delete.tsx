// Deleting a page from its own screen (docs/LINKS.md « The pages band »): one key in the page's head, beside its other
// keys, that asks once in place (« Delete this page? Delete · Keep it »), as an automation's delete does. Deleted, the
// page leaves the pages band and the screen goes back; nothing of the person's is erased (server/page-band.ts forget).
// weevils' own pages (its requests, its automations, how it works) come back by themselves: no key on them.
import { useRef, useState } from 'react'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/page-band'
import { useApp } from './app-context'
import { Icon } from './icons'

/** A page can be deleted: it is one of the band's (every published page is) and not one of weevils' own. */
export function deletable(bands: readonly { slug: string; builtin?: true }[] | undefined, slug: string): boolean {
  const p = bands?.find((x) => x.slug === slug)
  return !!p && !p.builtin
}

export function PageDelete({ slug, onDeleted }: { slug: string; onDeleted?: () => void }) {
  const t = useT(M)
  const { snap, refresh, back } = useApp()
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = useRef(false)
  if (!deletable(snap.pageBand, slug)) return null
  const remove = () => {
    if (busy.current) return
    busy.current = true
    setFailed(false)
    api.deletePage(slug).then(() => {
      refresh()
      ;(onDeleted ?? back)()
    }, () => {
      setFailed(true)
      setAsking(false)
    }).finally(() => { busy.current = false })
  }
  if (asking)
    return (
      <span className="page-delete-ask" role="group" aria-label={t.deleteAsk}>
        <span>{t.deleteAsk}</span>
        <button type="button" className="living lk-do" onClick={remove}>{t.deleteYes}</button>
        <button type="button" className="living lk-open" onClick={() => setAsking(false)}>{t.deleteNo}</button>
      </span>
    )
  return (
    <>
      {failed && <span className="page-delete-failed" role="status">{t.deleteFailed}</span>}
      <button type="button" className="key page-delete" aria-label={t.delete} title={t.delete} onClick={() => { setFailed(false); setAsking(true) }}>
        <Icon name="trash" />
      </button>
    </>
  )
}
