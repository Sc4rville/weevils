# Pages inside weevboss's thread (2026-12-17, r1354)

The owner asked for rich, scrollable interfaces inside weevboss's chat: a result seen where it is told, not one tap
away. The rule of r1349 holds: it joins the existing design, adds no chrome, and the thread stays a thread.

## The first slice (shipped)

A reply of weevboss that links one of this weevils' pages shows the page itself right under it
(`next/src/page-peek.tsx`, drawn from `next/src/chat.tsx` boss()):

- **Live and scrolling.** The page runs in the same sandboxed frame as a page opened full width (`src/ui/living-link.tsx`
  WebPage): no same-origin, so nothing in it can act on weevils. It scrolls inside its own height, the thread around it
  (`overscroll-behavior: contain`).
- **No line around it.** Its own ground sets it apart (docs/design/contrast-not-lines.md); the bubble's radius; the
  reading column's width. Height `min(64dvh, 600px)` on a phone, `min(70dvh, 680px)` on a wide screen: the reply above
  and the box below stay in view.
- **Only the newest.** The two newest replies with a page carry one, each page once, under the newest reply that
  links it. Older replies keep their link, which opens the page full width as before. A frame is lazy-loaded.
- **Not a proposal.** A proposal is drawn by the app (docs/LINKS.md « Proposals »), never framed; a page deleted since
  shows nothing (usePageHere).

Also fixed on the way: a page opened from its address showed a title made of its slug (« weevils 11 »); it now shows
its real title once the list of pages is known (WebPage).

## What comes next (not built)

Each step only when the one before has been used for a while.

1. **A page opened from its frame.** A tap on the frame's corner opens it full width, the same as the link; today the
   link above does it, so nothing is added yet.
2. **Pages that answer in the thread.** A page posts a choice (`postMessage` with a small schema: `{ weevils: 'answer',
   text }`); the app puts it in the box for the person to send, never sends it alone. A proposal's « Build the N I
   ticked » is the model: a choice goes back to the session only by the person's tap.
3. **Rich replies without a page.** A reply's own structured blocks (a table to sort, a before/after, a choice) drawn by
   the app in the bubble, from the same vocabulary as the pages kit (`skills/weevils-pages/kit/`), so a short answer
   needs no page at all.
4. **Classic UI.** The same frame in src/ (the classic app), once next has proved it.

Never: an auto-playing frame, a frame for every link, a page that sends a message by itself, a frame outlined or
captioned.
