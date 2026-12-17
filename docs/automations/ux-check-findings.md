# UX check: open findings

For agents only (the owner never gets this file as a page or a post: [ux-check.md](ux-check.md), « Who reads what »).
The UX check automation keeps it up to date every run; whoever fixes one moves it to « Fixed » with the commit.
Reference for every chat box: weevboss's box. Last revision tested: `next` at `97720e0a` (17 Dec 2026, runs 12–13).
Older raw notes, traces and screenshots: `../reports/ux-consistency/` beside the automation's worktree (never
committed); runs up to 15 Dec are also on the branch `auto/find-ux-inconsistencies-156a`.

## Open

### F11 — next: the phone's back leaves the app, Escape closes nothing (high)

- **Where:** `next/src/main.tsx`: no `keydown` handler, no `history.pushState` (only `replaceState` of `#s=`).
- **Steps:** side bar → a session → the phone's back (or Escape on a computer).
- **Expected:** the session closes and weevboss shows again, as the chevron and the swipe do.
- **Actual:** back leaves weevils (Android's installed app closes); Escape does nothing.
- **Recommended:** one history entry per opened page; back and Escape close the top one.

### F21 — a side talk loses a refused message and blames weevboss (medium)

- **Where:** `next/src/side-talk-data.ts` (`say` never throws), `side-talk.tsx` (« failed » turn under weevboss's name).
- **Steps:** new side talk → send while the machine refuses it (400), with or without photos.
- **Expected:** words and photos back in the box with a short error, as in weevboss's box.
- **Actual:** box empty (photos gone too), « weevboss — no answer, try again » with nothing to tap, drawn **above** the
  message it is about; offline, no sign of trouble for about 3 minutes.
- **Recommended:** a final refusal rethrows to the box (words and photos come back, `sayErrors`); the waiting turn is
  drawn in order.

### F23 — a For you talk card swallows what you write while it wraps up (medium)

- **Where:** `src/ui/talk-store.ts` (`sayInTalk` while `wrapping`/`acting`), `talk-card.tsx` (arrow stays live).
- **Steps:** a talk card → send a line → « Wrap up » → while it says « Writing down what we keep », send another line.
- **Expected:** the line waits behind the wrap-up and goes with it (D-40: never refused while busy), or at least is
  kept and says why it did not go.
- **Actual:** nothing sent, nothing said; the card ends and the words vanish with the field.
- **Open question (owner, 16 Dec):** with the wrap-up, or to weevboss's thread? Until answered: keep the words and say so.

### F24 — on a computer, a photo dropped on a For you talk card lands in another conversation's box (medium)

- **Where:** `src/ui/file-drop.ts` `dropTargetFor`: the walk up from the drop reaches `<body>`, which contains every box,
  and takes the last one on screen (the left pane's reply box).
- **Steps:** computer, For you with a session post on the left and a talk card open → drop a photo on the card's field.
- **Expected:** the drop is refused there (cursor « no », a quiet « photos can't go here »).
- **Actual:** the photo joins « Reply to <session> » on the left; the next send there takes it to that session.
- **Recommended:** a drop inside a conversation that takes no files is refused; only a drop outside any conversation
  falls back to the nearest box.

### F13 — English words in a French weevils (medium)

- **Where:** strings written straight in `next/src/main.tsx` (« Autonomous », « N done », « Untitled », sign-in),
  `next/src/pages.tsx` (« pages », « A page for… », the rotating ideas, the box label), `next/src/factory.tsx`.
- **Recommended:** take them from the same i18n files as the rest of the app.

### F18 — the new-page box empties itself when the idea is refused (medium)

- **Where:** `next/src/pages.tsx` (`start` catches the error and returns normally).
- **Steps:** side bar → « + » beside pages → an idea → send while the machine refuses it.
- **Expected/actual:** the text should come back with the box's own error; it is lost.
- **Recommended:** rethrow after resetting busy; `sayErrors` instead of the separate line.

### F2 — a session shows a refused send in a strip above its box, weevboss inside the box (low)

- **Where:** `src/ui/pages.tsx` `SessionPage` (`FootError` + `Composer` without `sayErrors`), used by next.
- **Recommended:** one place in every next box: inside the box (`sayErrors`), as weevboss, side talks, talk cards and the
  For you side do. Nothing is lost today; only the look and the place differ.

### F19 — a refresh keeps an open session but drops every other page (low)

- **Where:** `next/src/main.tsx`: only a session writes its place in the address.
- **Recommended:** the top page writes its place (`#auto=<id>`, `#p=pages`, `#p=files`…) and is reopened on load.

### F20 — the automation's talk looks like an older chat (low)

- **Where:** `next/src/auto.tsx` `TalkPage`: classic `Messages`, no bubbles, no « + », error line above the box.
- **Recommended:** next's message component; the « + » only if the talk can take a file.

### F22 — a machine's first-message box says its error twice (low)

- **Where:** `next/src/factory.tsx` (a `role="alert"` line on the page and `sayErrors` in the box).
- **Recommended:** drop the page's own line.

### F25 — after a refresh a draft keeps its words but loses its photos, silently (low)

- **Where:** `src/ui/bits.tsx` `Composer`: words in `sessionStorage` (`draftKey`), photos only in memory.
- **Recommended:** keep the photos with the draft (IndexedDB), or a quiet line after the reload: « your 3 photos
  weren't kept, add them again ». A taste call for the owner if it ever matters; not urgent.

### F26 — on a computer, going back or opening from a link leaves no box focused (low)

- **Where:** `src/ui/bits.tsx` focus effect runs on `[key]`; going back does not change the key. A cold load of `#s=`
  focuses the page heading.
- **Expected:** like a tap into a conversation: its box is ready to type in.
- **Recommended:** focus the box on back and on opening from a link; if the heading focus on a cold load is for screen
  readers, write that exception in docs/next-interaction.md.

## Not covered yet (next rotation)

The held-back look of a message sent to a busy conversation (D-40) in every box; the For you reply box on a phone; a
new conversation in a repo; the machine and automation talks live; dismissals (closing a side talk, For you dismiss);
loading states of the automation overview; back on a phone; a saved chat opened in the app; find in the thread; the
factory rename field; the new looks on the boxes above.

## Fixed

(none yet recorded here; earlier fixes are in the dated notes: F3, F9 → D-30, F10 partly.)
