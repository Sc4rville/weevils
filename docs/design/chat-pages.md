# Pages inside weevboss's thread (2026-12-17, r1354)

The owner asked for rich, scrollable interfaces inside weevboss's chat: a result seen where it is told, not one tap
away. The rule of r1349 holds: it joins the existing design, adds no chrome, and the thread stays a thread.

## The first slice (shipped), reworked on 17 Dec (r1398–r1407)

The owner saw the first slice at 21:10 (« c'est moche ça »): a Markdown report framed as a foreign black document,
with its own scroll bar, underlined purple links, and the thread's round down arrow lying over its text. At 21:18:
« la page tu me l'incrustes sur le chat weevboss en mode style mockup fin écran ». So, since r1398–r1407:

- **A small phone at the end of the reply.** A reply of weevboss that links one of this weevils' pages ends with the
  page in For you's own phone mockup (`src/ui/foryou-mockup.tsx`), lying flat (no tilt), at most half the screen's
  height (`next/src/page-peek.tsx`). Inside, the page as a phone shows it, shrunk: drawn at 390 px and scaled.
- **A tap opens it.** The whole phone is one link to the page, full width; nothing inside takes a tap, nothing
  scrolls inside: the thread scrolls.
- **In the theme when the app draws it.** A page made from a Markdown file is drawn by the app (its words fetched by
  `GET /api/pages/<slug>/markdown`), in the theme's ground, type and link colours; a proposal shows its why and its
  options with their boxes. Any other page keeps its own look (its look comes from its subject), sandboxed
  (`allow-scripts` only, never same-origin).
- **Only the newest.** The two newest replies with a page carry one, each page once. Older replies keep their link.
- **Nothing over the words.** The « new below » arrow is no longer a button floating over the thread: in weevboss's
  thread it takes the place of the find row's back sign, over the box (`next/src/find.tsx`).

## Results in the thread (r1398–r1407)

What came back is drawn, not told (`src/ui/results.tsx`, `shared/results.ts`): weevboss writes a ```results block
(one For you id per line) and the app draws each result as its For you card, with its picture, before/after, clip,
link and answers. What waits on the person comes first, then what is done, then what is not finished as one quiet
line in its post's colour; three at a time, the rest behind « N more », in place. A card under the eyes counts as seen,
on every device, as in For you; so does a session opened (its report read there) and a page opened. Over weevboss's
thread, one quiet line counts what was not seen yet (« 5 new results »); a tap unfolds them at the thread's end.

## Open chat pictures (2026-12-18, r1466)

Diagrams and other drawn replies sit on the message's background. No surrounding panel, dotted grid, outline or
painted connector label. Diagram nodes are typography; connectors leave real transparent space around their words
through an SVG mask, including on textured themes. Font measurement and responsive direction still determine the
layout. The smallest details stay at least 13 px after scaling; larger charts scroll rather than become illegible.

Connectors draw once on entry, without moving the nodes, with a bounded delay; reduced motion shows the complete
picture immediately, even while the observer waits. Desktop source and full-screen controls appear on hover or
keyboard focus. On touch, the whole diagram opens full screen, where source and close stay available. Escape closes
it and focus returns to its opener.

Status, meter, timeline, comparison and link blocks share the open layout. A faint wash is reserved for attention,
the current step or the result of a comparison. Results still reuse the real For you posts (D-62), with space between
them and no enclosing panel. The diagram and block renderers are shared by both apps and Markdown pages.

## What comes next

Each step only when the one before has been used for a while.

1. **Pages that answer in the thread.** A page posts a choice (`postMessage` with a small schema: `{ weevils: 'answer',
   text }`); the app puts it in the box for the person to send, never sends it alone. A proposal's « Build the N I
   ticked » is the model: a choice goes back to the session only by the person's tap.
2. **Rich replies without a page.** A reply's own structured blocks (a table to sort, a before/after, a choice) drawn by
   the app in the bubble, from the same vocabulary as the pages kit (`skills/weevils-pages/kit/`), so a short answer
   needs no page at all. Started (D-72): `status`, `meter`, `timeline`, `compare` and `cards` fences are drawn
   borderless in the bubble (shared/blocks.ts, src/ui/blocks.tsx); a table to sort and a choice are left.
3. **Classic UI.** The same frame in src/ (the classic app), once next has proved it.

Never: an auto-playing frame, a frame for every link, a page that sends a message by itself, a frame outlined or
captioned, a scroll bar inside the thread, a control lying over the thread's words.
