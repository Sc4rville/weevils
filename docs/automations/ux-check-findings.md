# UX check: open findings

For agents only (the owner never gets this file as a page or a post: [ux-check.md](ux-check.md), « Who reads what »).
The UX check automation keeps it up to date every run; whoever fixes one moves it to « Fixed » with the commit.
Reference for every chat box: weevboss's box. Last revision tested: `next` at `4f63aa60` (25 Dec 2026, run 18).
Older raw notes, traces and screenshots: `../reports/ux-consistency/` beside the automation's worktree (never
committed); runs up to 15 Dec are also on the branch `auto/find-ux-inconsistencies-156a`.

## Open

### F27 — on a phone, what the side bar opens (other than a conversation) opens hidden behind it (high)

- **Where:** `next/src/main.tsx`: since 63d9c37c (17 Dec, « the side bar pushes the screen along ») the side bar is
  drawn beside the stage, not inside it, and `.nx-pages` lives in the stage. `push(p, true)` adds the page but never
  closes the bar; only `open()` (a conversation) closes it once its slide has landed.
- **Steps (phone 390×844, touch):** side bar → the « + » of a project (new conversation), « New page », a page of the
  pages band, a project's « / » (files), « settings » or « your factory ».
- **Expected:** docs/next-interaction.md « Anything you open is pushed in from the right edge… It does not matter where
  it was opened from »: the page covers the screen, as a conversation tapped in the same side bar does; back shows the
  side bar again.
- **Actual (twice, `hidden-page.mjs`):** the side bar stays open (335 px), the page sits under it, only a 55 px sliver
  shows at the right edge. On « + », focus goes into the hidden « first message » box (on a real phone the keyboard
  comes up for a box nobody can see). A tap on the sliver closes the bar and the page is there, its box no longer
  focused. On a computer (≥ 760 px) the page lands beside the bar and is usable: intended (`beside`, ee6c920a).
- **Recommended:** on a phone, a page asked for from the side bar closes the bar once the page has landed, as `open()`
  does for a conversation (or is drawn above the bar); its back reopens the bar (`side: true` is already recorded).
- **22 Dec:** unchanged, twice: « + » of a project, « New page » and « settings » still open under the bar (55 px
  showing, the hidden first-message box focused).
- **23 Dec:** unchanged, twice, same numbers (side bar 335 px open, 55 px of the page showing, « + » focuses the hidden
  first-message box).
- **24 Dec:** unchanged, twice, same numbers on « + », « New page » and « settings » (`hidden-page.mjs`). Code read:
  the new Connections page (3450fe0a) already does what is recommended here, for itself only (`next/src/main.tsx`:
  `if (p.kind === 'connections' && !sideBeside) setSide(false)`, « on a phone the drawer covers the stage »). The fix
  for F27 is that same line for every page kind, not one more special case.
- **25 Dec:** unchanged, twice, same numbers on « + », « New page » and « settings ». One more page with the same
  behaviour, now reachable on the rig: a machine (Your factory › Machines › laptop) opens under the bar too (side bar
  335 px, the machine's page starting at 335 px, 55 px showing; `machine-phone.mjs`). Same cause, same fix.

### F28 — on a computer, Escape folds the side bar but not the recent strip's unfolded list (low)

- **Where:** `next/src/main.tsx` `RecentStrip` (a pointerdown away folds it; no key handler), against `next/src/keys.ts`
  (Escape closes the side bar « as a tap outside it does »).
- **Steps:** computer → open a conversation, back → the « + » on its strip (the other conversations unfold) → Escape.
- **Actual (twice, `escape.mjs`):** still unfolded (`aria-expanded` true); a click elsewhere folds it.
- **Recommended:** anything that folds on a tap outside folds on Escape too (side bar, recent list, peeks, popups
  already do).
- **22 Dec:** unchanged, twice (`aria-expanded` still true after Escape, false after a click elsewhere).
- **23 Dec:** unchanged, twice.
- **24 Dec:** unchanged, twice.
- **25 Dec:** unchanged, twice.

### F29 — the side bar's « See all » folds again each time the bar closes; « Autonomous » runs stay unfolded (low)

- **Where:** `next/src/main.tsx` `useBandRows` (since de840892, D-80): `more` is component state, lost whenever the side
  bar unmounts; `unfoldedRuns` in the same file is module-level so that an automation's runs « stay unfolded while the
  side bar is closed (on a phone it closes each time a run is opened, and going through runs one by one is the point
  of unfolding it) ».
- **Steps (phone 390×844 and computer 1280×800, twice each; a project with more than three conversations):** side
  bar → « See all » under the project → tap an older conversation → it opens and the bar closes → back / open the
  side bar again.
- **Expected:** the project's history still unfolded, as the automation's runs are after the same round trip: the
  person going through older conversations one by one does not tap « See all » again each time.
- **Actual (`see-all.mjs`):** « See all » folded again (`aria-expanded` false) after reopening the bar, on both sizes;
  the older conversation just read is no longer on show.
- **Intentional part:** D-80 says « Expansion is not persisted »: folded again after a refresh or a new launch is by
  design and is not part of this finding (also folded after reload in the probe, as decided).
- **Recommended:** keep « See all » for the app's lifetime the way `unfoldedRuns` does (a module-level set by project),
  still never written to the device, so it holds through the side bar closing and opening and is gone on a reload.
- **23 Dec:** unchanged, twice on each size (folded again after the round trip and after a reload).
- **24 Dec:** unchanged, twice on each size.
- **25 Dec:** unchanged, twice on each size.

### F30 — the interaction spec still says a repo shows only while pinned, the opposite of D-88 (low)

- **Where:** docs/next-interaction.md « Pins: you choose what is in the side bar »: « **A repo is in the side bar only
  while it is pinned**, whatever its conversations do », against D-88 (23 Dec, 64507246, `next/src/factory.tsx`
  `shownNow`/`busyProject`): a project whose conversation works or waits on you always shows, pinned or not.
- **Steps (computer 1280×800 and phone 390×844, twice each, `busy-unpin.mjs`):** side bar → unpin shop-app (two
  conversations working, one waiting on you) → unpin blog (all done).
- **Actual:** shop-app's band stays, its pin gone (and, unpinned, no pin to put it back from the side bar: Your
  factory's Projects is the way back, as for any unpinned repo); blog's band leaves. This is what D-88 decides, so the
  behaviour itself is **intentional, not a finding**. The finding is only that the spec this audit uses to tell
  intentional from inconsistent says the opposite, so the next agent reading it would call D-88's band a bug.
- **Recommended:** the agent who owns D-88 updates that spec line (« in the side bar while pinned, and always while
  one of its conversations works or waits on you; its pin mark says only whether it is pinned »). No UI change.
- **24 Dec:** D-89 (6d96414d, 23 Dec) replaced D-88: nothing pins a repo by itself; an unpinned project shows while one
  of its conversations works and 15 minutes after (`shared/side-bar-projects.ts`, next and classic). The spec was not
  touched, so it is now out of date in two places: the line above, and « **Never empty**: a repo is pinned once, the
  first time it shows up in use… (server/auto-pins.ts) », which D-89 removed (`server/auto-pins.ts` now only clears
  those pins once; the fresh-install pin of the three latest GitHub repos is still there and still right). Still docs
  only, still low. Recommended wording: « in the side bar while pinned, and while one of its conversations works and
  15 minutes after; nothing pins a repo by itself except, once, a fresh install's three latest GitHub repos ».
- **25 Dec:** spec unchanged (both lines still there), still docs only.

### F11 — next: the phone's back leaves the app, Escape closes nothing (high)

- **Where:** `next/src/main.tsx`: no `keydown` handler, no `history.pushState` (only `replaceState` of `#s=`).
- **Steps:** side bar → a session → the phone's back (or Escape on a computer).
- **Expected:** the session closes and weevboss shows again, as the chevron and the swipe do.
- **Actual:** back leaves weevils (Android's installed app closes); Escape does nothing.
- **Recommended:** one history entry per opened page; back and Escape close the top one.
- **18 Dec:** unchanged (still only `replaceState`; Escape closes the side bar only).

### F21 — a side talk loses a refused message and blames weevboss (medium)

- **Where:** `next/src/side-talk-data.ts` (`say` never throws), `side-talk.tsx` (« failed » turn under weevboss's name).
- **Steps:** new side talk → send while the machine refuses it (400), with or without photos.
- **Expected:** words and photos back in the box with a short error, as in weevboss's box.
- **Actual:** box empty (photos gone too), « weevboss — no answer, try again » with nothing to tap, drawn **above** the
  message it is about; offline, no sign of trouble for about 3 minutes.
- **Recommended:** a final refusal rethrows to the box (words and photos come back, `sayErrors`); the waiting turn is
  drawn in order.
- **18 Dec:** seen again (500 on a desk and a phone: the box is empty, no word of trouble 2.5 s later).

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
- **25 Dec:** seen on screen for the first time (the rig now answers `/api/factory`), twice on a phone and a computer
  (`machine-box.mjs`, `machine-phone.mjs`): a refused send (400 « laptop refused ») keeps the words in the box, as
  weevboss's box does, but « laptop refused » shows twice: once at the top of the page, once above the box. Still low.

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
- **18 Dec:** seen again: a cold load of `#s=` on a computer still leaves the session's box unfocused.

## Not covered yet (next rotation)

The session's model line on real data (on the rig its model request answers `{}` and the picker throws on the missing
`models`, so the page redraws with nothing open: a rig artefact, not a finding; check on real data). The held-back look of a message sent to a busy conversation (D-40) in every box; the For you reply box on a phone (the
rig's demo still never reaches it); the machine and automation talks live; For you dismiss; closing a side talk on a
phone; loading states of the automation overview; a saved chat opened in the app; find in the thread; the factory
rename field; the question card (one list, one Send); « Your setup » and « Open <repo> » from the side bar (on the rig
both land on weevboss's screen with no page: check on real data before calling it a finding).

Covered on 25 Dec (run 18): no product change in the boxes or screens since run 17 (eight commits, all fleet, install
and server, plus one Connections string). The lead parked on 24 Dec, « a machine's first-message box has no mic », is
**not a finding**: `Composer` takes `voice = true` by default (`src/ui/bits.tsx`), so leaving it out keeps the mic.
Read on screen this time: the rig's `/api/factory` answered `{}` and a machine's page tripped on `v.machines` (a rig
artefact: a real weevilsd always sends `machines`), so the rig now answers it with the demo's three machines. On a phone
and a computer, twice each (`machine-box.mjs`, `machine-phone.mjs`): the machine's box shows « dictate » and « send »
like weevboss's; no « + » for files, as the new-conversation box (its call takes text only), not reopened; Enter adds a
line on a phone, as in weevboss's box, and sends on a computer; it does not scroll sideways; a refused send keeps the
words. Two things seen, both already open: the error said twice (F22) and, on a phone, the page under the side bar
(F27). F27, F28, F29 re-run twice: unchanged. F30: spec unchanged. Code unchanged since 24 Dec: F11, F21, F23, F24,
F13, F18, F2, F19, F20, F25, F26.

Covered on 24 Dec (run 17): one product change in the boxes since run 16: D-91 (0c4540fb), dictation with ✓ (keep to
edit), ↑ (send with the draft) and × (drop the recording only) in every box. Probed twice on a phone and a computer with
a fake microphone and a faked transcription (`mic.mjs`): weevboss, a session, a side talk, a new conversation in a repo
and a new page all show the same three controls while recording; ✓ appends the words to the draft and sends nothing;
↑ sends draft and words in one message and empties the box (the two first-message boxes move on to their new
conversation or page, as a plain send does); × leaves the box as it was and sends nothing. Consistent with weevboss's
box, no finding. The new-conversation box shows no « + » for files, as already noted in November (its create call
takes no files): unchanged and not reopened. F27, F28, F29 re-run twice: unchanged. D-89 read against the spec: F30
updated. Code read, unchanged since 23 Dec (the composer's changes are the dictation only; its draft and focus code is as it
was): F11, F21, F23, F24, F13, F18, F2, F19, F20, F22, F25, F26.

Covered on 23 Dec (run 16): one product change since run 15 (D-88, the working band). F27, F28, F29 re-run twice:
unchanged. D-88 on a phone and a computer: intended, spec out of date (F30). Closing a side talk on a phone and a
computer, twice each (`side-talk-close.mjs`): shrinking (« ‹ » on a phone, « — » on a computer) keeps the unsent words
and reopening brings them back with the box focused, as weevboss's box keeps a draft; Escape in its box shrinks it, as
the spec says; the cross closes it at once with no question and its unsent words go with it, as the spec says (« the
cross closes it »): consistent, no finding. Code read, unchanged since 22 Dec: F11, F21, F23, F24, F13, F18, F2, F19,
F20, F22, F25, F26.

Covered on 22 Dec (run 15): F27 and F28 again (unchanged); the session's new « ⋯ » actions panel on a phone and a
computer: it stays open through Escape, a tap in the thread and a send, closes when the model line opens and on a
reload. Same as the model line and the classic session's options panel, an inline panel under the head and not a
popup (nothing folds it on a tap outside), so no finding. The side bar's « See all » / « Show less » (F29; not kept
after a reload, as D-80 decides). Code read, unchanged since 18 Dec: F11, F21, F23, F24, F18, F2, F19, F20, F22, F25,
F26.

Covered on 18 Dec (run 14): the same probe on weevboss, a session, a side talk, For you reply (computer), a new
conversation in a repo and a new page; every side bar action on a phone and a computer; Escape on the side bar and
the recent list. Consistent: Enter, Shift+Enter, wrapping, no sideways scroll, the box after a send and drafts after a
reload, as on 17 Dec.

## Fixed

(none yet recorded here; earlier fixes are in the dated notes: F3, F9 → D-30, F10 partly.)
