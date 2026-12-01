// The small flip between a thing's own screen and its conversation (an automation, a machine), no box: « Conversation »
// at the bottom right of the screen's head band; on the conversation, the thing's own glyph alone, the last item of
// the session's head row. Found in the page by its caller (the head moves with each flip).
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Flip({ host, children, onClick, label }: { host: HTMLElement | null; children: ReactNode; onClick: () => void; label: string }) {
  if (!host) return null
  return createPortal(<button className="nx-flip" onClick={onClick} aria-label={label}>{children}</button>, host)
}
