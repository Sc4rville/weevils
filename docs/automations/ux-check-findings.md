# UX check: open findings

For agents only (the owner never gets this file as a page or a post: [ux-check.md](ux-check.md), « Who reads what »).
The UX check automation keeps it up to date every run; whoever fixes one moves it to « Fixed » with the commit.
Reference for every chat box: weevboss's box. Last revision tested: `next` at `c2d5f17c` (2 Jan 2027, run 24; same app code as `49a066b7`).
Older raw notes, traces and screenshots: `../reports/ux-consistency/` beside the automation's worktree (never
committed); runs up to 15 Dec are also on the branch `auto/find-ux-inconsistencies-156a`.

## Open

### F45 — an answer picked in For you is dropped without a word when you leave within 3 seconds (medium)

- **Where:** `src/ui/choice-card.tsx` `ChoiceCard`: the pick and its timer live in the card, and unmounting clears the
  timer. In next, For you unmounts as soon as weevboss's thread takes its place (`next/src/main.tsx`, `top`).
- **Steps (phone 390×844 and computer 1280×800, twice each, `decide.mjs`):** For you → a decisions post → tap « Friday »
  (the Send starts filling) → within a second tap « weevboss » at the top → wait 4 s → back to « for you ». Same with
  a reload instead of « weevboss », and with a session's question (« Load test », « Yes, run it »).
- **Expected:** the card's own rule, « a single answer is picked with a tap and goes by itself after a few seconds ». Staying
  on the page, it goes at 3.0 s and the card says « ✓ Friday ».
- **Actual:** nothing is ever sent and nothing says so. Back in For you the question stands unanswered, no answer marked.
  Someone who taps and moves on believes they answered, and the agent goes on waiting.
- **Same cause, answers that combine:** two ticked lamps, not sent yet, are gone after the same round trip, while words typed
  in a box are kept as a draft. A refused send (400) also clears the ticks: « laptop refused » shows over an empty list.
  In a session's thread the same kind of list keeps its ticks when refused (F34, 28 Dec).
- **Not run:** a conversation opened over For you within the 3 s, and a phone locked within the 3 s.
- **Recommended:** a picked answer outlives the card: leaving sends it at once, or the wait is held outside the component.
  Ticked answers are kept like a draft, and a refusal leaves them ticked. Fix together with F34, which gives the thread
  this same grace.

### F46 — « Your setup » says « Memory: nothing yet » when it could not load (medium)

- **Where:** `src/ui/own-setup.tsx` `OwnSetupPage`: on a failed `api.ownOverview()` it draws the page with the missing
  numbers read as zero (`o?.memory ?? 0`), asks once and never again.
- **Steps (phone and computer, twice each, `own-pages.mjs`; two things in memory on the rig):** side bar → « > » on your own
  column → « Your setup », the machine answering 502; then the machine answers again.
- **Expected:** a load that fails says so, as the memory and requests pages do with the same failure (« laptop did not
  answer », seen once on each size).
- **Actual:** « Memory — nothing yet », which is false. « Keys saved », « Your weevils’ code » and « Technical files » are
  missing, with no word about it. Still the same 9 s after the machine is back (one call in all); only reopening the
  page asks again. Slow (4 s), it shows the loading weevil: right.
- **Recommended:** keep the lines the app knows by itself (look, connections), leave out the memory count instead of saying
  zero, add the one plain line « didn’t load, trying again », and ask again on its own.

### F47 — a project's page says « Getting things ready… » when its requests could not load (low)

- **Where:** `src/ui/project-screen.tsx` `useLedger` (`.catch(() => undefined)`) and `ProjectRequests` (`!ledger` is always
  the loading weevil), against `src/ui/requests.tsx` `RequestsPage`, which reads the same list and keeps the error.
- **Steps (phone and computer, twice each, `own-pages.mjs`):** side bar → « > » on shop-app, the list answering 502; the
  requests page (from your own column) with the same failure as the comparison, once on each size.
- **Expected:** the same failure, the same words: the requests page says « laptop did not answer » and is right again within 9 s.
- **Actual:** the weevil and « Getting things ready… » 7 s after the refusal, nothing else. It asks again only after 30 s,
  then it heals; by the code, while the machine keeps refusing it says « getting ready » for good.
- **Recommended:** `useLedger` returns its error too; the project's page says it as the requests page does, with the same
  8 s before the next try.

### F48 — « done » and « drop » on a request do nothing and say nothing when refused (low)

- **Where:** `src/ui/requests.tsx` `RequestRow` `act` (`.catch(() => undefined)`), on the requests page; a project's page
  lists requests too (not run there).
- **Steps (phone and computer, twice each, `own-pages.mjs`):** requests → open « Faster checkout page » → « done », then
  « drop » and « really? », every change refused (400).
- **Expected:** as on the memory page, the nearest equivalent (a list, a row opened in place, « forget » in two taps): a
  refused write shows its reason a moment (seen for « + », « laptop refused », the words kept; « forget » read in the code).
- **Actual:** both calls go out, the row stays open exactly as it was, no word. « drop » still reads « really? » 1.5 s later,
  as if a tap were missing. Same family as F43 (silent refusals in the side bar).
- **Recommended:** the memory page's short note under the row, and « drop » back to rest once it was tapped.

### F49 — tapping a fact of a proposed automation writes « next: » in the box but leaves it unfocused (low)

- **Where:** `src/ui/auto-page.tsx` `ask`: `form.current?.querySelector('input')?.focus()`. In next every box is a
  `textarea` (`composerLook.multiline`), so nothing is found. Classic's one-line box is an `input` (read, not run).
- **Steps (phone and computer, twice each, `draft-auto.mjs`):** an automation talked over and not accepted yet → tap « next ».
- **Expected:** the code's own comment: « the field opens with « when : » typed in, you say what you want ». A suggestion
  tapped in weevboss's box puts its words in and the caret after them (read in `Composer`, `pickSuggestion`).
- **Actual:** « next: » is in the box, the focus stays on the fact tapped; what is typed next on a computer goes nowhere, and
  a phone needs one more tap to get its keyboard.
- **Recommended:** look for `textarea, input`, or let the box take the caret itself whenever a `draft` text is put in it.

### F42 — an automation's run page stays blank while it loads, and for good when the load fails (medium)

- **Where:** `src/ui/auto-page.tsx` `AutoRunPage` and `useRunDetail` (`.catch(() => undefined)`): « not here yet » and
  « refused » are both `null`, and the page draws nothing for either. Same page in next and classic.
- **Steps (phone 390×844 and computer 1280×800, twice each, `auto-run.mjs`):** side bar → autonomous → an automation →
  « See what it did » (the same page opens from « The N runs before »), the machine answering after 4 s, then refusing (502).
- **Expected:** docs/next-interaction.md: the weevil shows while a page's content loads; a load that fails says so. A
  repo's files page shows the machine's words when its list is refused (run 21, `files.mjs`); a conversation says it
  didn't load and tries again on its own.
- **Actual:** the head only (« Thursday, December 31 at 19:03 », « 12 min ✓ done ») over an empty page. Slow: no sign of
  loading until the text lands. Refused: still empty 6 s later, no word, nothing to tap, no second try (one call for the
  run). It reads as « this run did nothing ». The app already holds the run's own line (« Checked 14 prices, two went
  up. », shown on the page before) and does not use it here.
- **Recommended:** keep loading and failed apart in `useRunDetail`; the loading weevil meanwhile; on a failure the run's
  stored note plus the one plain line and the retry a conversation has.

### F43 — a refused switch, pin or « + » in the side bar goes back without a word; an automation's own switch says so (low)

- **Where:** `next/src/factory.tsx` `showProject`, `showDrawer` (`.catch(() => flipProject(…, null))`), `MachineBand` and
  `IntelBand` `turn` (`.then(load, load)`); `next/src/main.tsx` `create` (`.catch(() => undefined)`). Against
  `next/src/auto.tsx` `flip` and `remove`, which set a line.
- **Steps (phone and computer, twice each, `auto-act.mjs`, `auto-act2.mjs`, every change refused with 400):** unpin
  « blog »; switch the machine « studio » off; « + » beside autonomous; then the switch and the delete on an
  automation's page.
- **Expected:** the same kind of tap, the same answer: on the automation's page the switch goes back and « Couldn’t change
  it. Try again. » shows; the delete says « Couldn’t delete it. It’s still here, try again. »
- **Actual:** the pin leaves then comes back, the machine's band leaves then comes back on, « + » blinks and opens
  nothing; no word in any of the three. The Intelligence switch and the category pins share the code (read, not run).
- **Recommended:** one short line under the band concerned, in the automation page's words, gone at the next tap.

### F44 — a reload while an automation answers puts your words back in its box as if unsent, though it got them (low)

- **Where:** `src/ui/auto-talk.ts` `send`: the call lasts as long as the answer, the question on its way is kept in memory
  only, and `server/optimizers.ts` `talkOne` writes it to the talk only together with the reply. So a reload aborts the
  call, `Composer` takes that for a refusal and keeps the words as a draft, while the server goes on.
- **Steps (phone and computer, twice each, `auto-act.mjs`):** an automation's Conversation (made from the app's own talk) →
  send a line → reload before the answer → open the talk again → wait for the answer.
- **Expected:** docs/next-interaction.md « Sent means gone from the box »: only a real failure gives the text back.
- **Actual:** the line is back in the box, the thread shows neither it nor « is working »; then the answer lands and the
  line is both in the thread, answered, and still in the box. One more tap asks for the same change twice.
- **2 Jan, weevboss and a session are right:** with the receipts answered as the real server does (`resend.mjs`, phone and
  computer, twice each), a reload mid-send leaves both boxes empty and the message goes once, whether the machine had
  taken it or not (the same identity is sent again within seconds). Until the thread has it, it shows nowhere after
  the reload; kept as not a finding, since a real machine lists what it holds (`waiting`), which this probe did not
  serve. So the fault is the automation's talk only.
- **Recommended:** the server writes the question to the talk when it receives it (marked as waiting), so the talk shows it
  and « is working » after a reload; a page being closed is not a refusal, so it leaves no draft.

### F39 — on a computer, a message sent from For you to a busy conversation is not shown waiting, then leaves the screen (medium)

- **Where:** `next/src/fy-side.tsx` (`BossSide`, `SessionSide`, `Conversation`): it draws the thread and this column's own
  stand-ins only. It never reads what the server holds (`Snapshot.mainWaiting`, `SessionDetail.waiting`), and its
  stand-ins live in the column, which unmounts when another post's conversation takes its place.
- **Steps (computer 1280×800, twice each, `held-fy.mjs`):** For you → a post whose conversation is working (weevboss's
  « Black Friday plan », the session « Black Friday banner ») → write a line in the box on the left, Enter; the server
  answers that it waits behind the turn → tap another post → come back to the first; then reload.
- **Expected:** docs/conversation-life.md, « Your message, while it waits »: held back (thinned, dashed edge) with
  « Send now », from the server's own queue, and « will read your message next » on the line at work. Weevboss's thread
  and the session's page show the same message held back with « Send now » (checked in the same run).
- **Actual:** the line shows as an ordinary message, with no waiting look, no « Send now », and the line at work only says
  « codex is working ». After reading another post it is gone, and still gone after a reload, until the agent reads it:
  it looks lost and invites a second send. Nothing is lost: the conversation's own screen has it. A message already
  waiting when For you opens never shows there either (`held.mjs`).
- **Intentional part:** the plain floating text with no bubble (docs/next-interaction.md « For you on a computer »).
- **Recommended:** pass both waiting lists to this column, drawn after the thread with `held`, `Mine` and `QueueTag` as the
  other conversations do, and `queued` to its `Presence`.

### F15 + F16 — on a phone, the reply under a For you post fails without a word and forgets what you typed (medium, reopened)

- **Where:** `src/ui/foryou.tsx` `PostSheet`: its own one-line `<input>`, not the app's box. Its `catch` only re-enables
  the arrow; its text is component state.
- **Why reopened:** noted as fixed on 14 Dec from the code of the computer's side (`fy-side.tsx`, the standard box). The
  phone still opens the sheet with its own field, so both problems are still there on a phone; this file never listed them.
- **Steps (phone 390×844, twice, `sheet.mjs`; the same post on a computer as the comparison):** For you → tap « Fixed: two
  posts had a broken date » → type a 140-character reply → send while the machine refuses it (400) → tap the dim area →
  tap the post again.
- **Expected:** as in the computer's box for the same post: the text wraps, a refusal is said in the box, the words are
  still there after leaving the post and after a reload.
- **Actual:** the field stays one line and scrolls sideways (998 px of text in 286 px, only the end readable); the refusal
  shows nowhere, neither in the sheet nor on the post after closing (the words stay while the sheet is open); once the
  sheet is closed the words are gone. No mic and no « + » either, both present on the computer.
- **Intentional part:** the short sheet itself (« Little text, nothing to learn », its comment in the code).
- **Recommended:** the app's `Composer` in the sheet (`multiline voice sayErrors`), with the draft key the computer's side
  uses (`session:<id>`, `session:__main`). A mail keeps a box without files.

### F40 — « Send now » that fails says nothing, while the stop sign beside it says why (low)

- **Where:** `src/ui/convo/thread.tsx` `QueueTag` (`.catch(() => setGoing(false))`), against `useStopSign` in
  `src/ui/bits.tsx`. Both make the same call.
- **Steps (phone and computer, twice each, `held.mjs`; weevboss, a session, a side talk):** a message waits → « Send now »
  while the machine refuses (400) → then the box's stop sign, refused the same way.
- **Expected:** docs/next-interaction.md « Stop »: « The tap is never silent », every other outcome is one short line
  above the box; D-40 says « Send now » is that same stop.
- **Actual:** « Send now » comes back as it was with no word, in all three; the stop sign says « Not stopped yet (laptop
  refused): tap the square again. » By the code, no answer in 10 s and « already finished » are silent too (not run).
- **Recommended:** send the tag's tap through the box's stop sign logic, so both say the same outcomes in the same place.

### F41 — a side talk's line at work does not say it will read your waiting message next (low)

- **Where:** `next/src/side-talk.tsx`: its `Presence` gets no `queued`; `next/src/chat.tsx` and `src/ui/pages.tsx` pass it.
- **Steps (phone and computer, twice each, `held.mjs`):** a side talk answering, with a message of yours waiting.
- **Expected:** docs/conversation-life.md « At work »: « Will read your message next » when yours waits behind the turn.
- **Actual:** « weevboss is working » in the talk; « will read your message next » in weevboss's thread and a session. The
  waiting bubble and « Send now » are there in all three.
- **Recommended:** `queued={!!tagged}` on the talk's `Presence`.

### F36 — a first question you are writing in folds away when a result arrives in For you (medium)

- **Where:** `src/ui/foryou.tsx` `Stream` (since 5be7a860, 27 Dec, D-101): as soon as a result is in the stream, every
  first question with no answer yet becomes one row, « 2 optional setup questions ». « Untouched » is read from the talk
  (`!opened`, no lines), so a caret in the field or words typed but not sent do not count.
- **Steps (phone 390×844 and computer 1280×800, twice each, `setup-fold.mjs`):** For you with two first questions and no
  result, at the top of the page → type « A shop for hand-made lamps, and » in the first → a session's result arrives →
  go on typing.
- **Expected:** a card in use stays under the person's hands. The code's own comment says « Group only untouched
  onboarding questions », and `foryou-store.ts` holds newcomers back while the person reads further down.
- **Actual:** both cards leave at once, the focus falls to the page and what is typed next goes nowhere. The words typed
  before are kept: they are back in the field after a tap on the row, but the field is no longer focused. Scrolled
  120 px down, the result waits and nothing folds (twice on each size, `setup-fold-scrolled.mjs`): only the top of the
  page has the problem.
- **Recommended:** a question that has the focus or a draft counts as touched and stays a card; the others fold.
- **Small extra (low):** the row only opens. It has no `aria-expanded` and disappears once tapped, so it offers no way to
  fold the questions again, while the app's other folding rows (« See all », pages, a decisions post) toggle. After a
  reload they are folded again.

### F37 — a project's files page changes under you when its other folders are found (low)

- **Where:** `src/ui/pages.tsx` `FilesPage` (since 4316284c, D-100): opened from a project's « / » in the side bar, it
  asks for the project's other folders after it opened and draws the one it knows meanwhile.
- **Steps (phone and computer, twice each, `files.mjs`):** shop-app, with a second folder shop-site that has no activity
  → side bar → « / » on shop-app, the folders' answer delayed by 1.5 s on the rig.
- **Expected:** one page from the start, as Your factory's Projects is written to give once it has the folders (it
  passes them along; read in the code, not run), or the loading weevil until the page knows what it is.
- **Actual:** the files of shop-app show first (title « shop-app »: src, package.json, README.md), then the page turns
  into « Folders » (shop-app, shop-site) in place, with nothing tapped; a tap at that moment can land on another row. The
  delay is the rig's: on a fast machine it may be only a flash (not measured on real data).
- **When the lookup is refused:** the files of the known folder stay and nothing says that the others were not read.
- **Recommended:** wait for the lookup before choosing between files and folders (the loading weevil meanwhile), or keep
  the files on screen and add the other folders to them; never swap one for the other.

### F38 — a session's page says « is working » under « Waiting for its first reply » (low)

- **Where:** `src/ui/pages.tsx` `SessionPage` (49a066b7, D-102) passes `working` to the thread without looking at
  `startup`; `src/ui/threads.tsx` and `src/ui/calm.tsx`, changed in the same commit, both hide the working line then.
- **Steps (phone and computer, twice each, `startup.mjs`):** open a session the server marks « started, no output yet »
  (`status: working` with `startup`), with and without its first message in the thread.
- **Expected:** one state, said once, as the two other views of a session are written to do (read in the code, not run).
- **Actual:** the heading says « Claude started. Waiting for its first reply. · 1 min » and the thread's foot says
  « claude is working · 1 min ».
- **Recommended:** the same `!s.startup` condition on the thread's working line in `SessionPage`.
- **To check on real data, not a finding:** when the machine waits on « trust this folder », the page names it but offers
  nothing to tap (seen on the rig, whose made-up session carries no choices).

### F34 — a session's question sends a mis-tap at once in its thread; the same question in For you waits 3 s (medium)

- **Where:** `src/ui/session-question.tsx` (the single-answer line: `choose` sends the key on the tap) against
  `src/ui/choice-card.tsx` (`CHOICE_GRACE_MS`, used by the same question under its For you post, `foryou-answer.tsx`).
  The thread page next uses (`src/ui/pages.tsx` `SessionPage`), a thread (`threads.tsx`) and the calm view all take
  `SessionQuestion`.
- **Steps (phone 390×844 and computer 1280×800, twice each, `question.mjs`):** the demo's « Load test » session waits
  on « Yes, run it · Not now ». (A) For you → its post → tap « Yes, run it » → within a second tap « Not now ». (B) the
  same session's thread → tap « Yes, run it » → try « Not now ».
- **Expected:** b8bb25f6 (17 Dec) gave single answers a grace « so a mis-tap is no longer sent », and the changelog tells
  the owner « When an agent asks you to choose … tap one (a short grace lets you change your mind) »; choice-card.tsx
  says the answers are laid out « the same way wherever a question waits on the person ». The same question should
  forgive the same mis-tap wherever it is answered.
- **Actual:** (A) the pick changes, nothing goes for 3 s, then only `choice:2` (« Not now ») is sent at 3.9 s and the
  post says « ✓ Not now ». (B) `choice:1` (« Yes, run it ») is sent 70–90 ms after the tap and the line leaves at once:
  no way to change it, and nothing in the thread says which answer went. Here the mis-tap starts a 10-minute load test.
- **Intentional part:** the look. A single-answer question in a thread is one plain line of links by the owner's rule
  of 1 Dec (« ya pas besoin de ces gros blocs », d587adad), and b8bb25f6 kept it that way on purpose (only a question
  whose answers combine became the card there). Not part of this finding.
- **Recommended:** keep the line of links, give it the card's behaviour: the tapped answer is marked, goes after
  `CHOICE_GRACE_MS`, another tap meanwhile changes it; once gone, the line says « ✓ <answer> » until the session moves
  on, as the For you post does. Or, if the thread is meant to be instant, say so in choice-card.tsx and the changelog.
- **Small extra, same card everywhere:** a refused answer (400) brings the card back with the pick cleared (the card
  is unmounted while « sent » and mounted fresh), so the person picks again; a refused box keeps its words. Low.
- **28 Dec:** code unchanged. A question whose answers combine, in the thread, keeps its picks when refused
  (`multi-dismiss.mjs`): that is the behaviour to copy for the small extra above.
- **2 Jan:** code unchanged. The card's grace has a hole of its own (F45): fix both together.

### F35 — the Voxel Vale theme dresses every chat box except a side talk's (low)

- **Where:** `src/ui/dress.css` (a7605103, 26 Dec): the ground strip and the valley between the buttons are drawn for
  `.nx-composer` and `.nx-stage .page-foot` only; a side talk's box (`.nx-talk-field`) gets only the quieter placeholder.
- **Steps (phone and computer, twice, `vale.mjs`, `vale2.mjs`, theme voxelvale):** weevboss's box, a session's box, the
  new-page and new-conversation boxes, then a side talk.
- **Expected:** docs/themes.md « The valley fits between the composer's buttons »: every box to write in wears it, as
  weevboss's does (the reference).
- **Actual:** weevboss, session, new page and new conversation boxes show the turf strip and the valley with its weevil;
  the side talk's box beside them is plain (no strip, no valley) on both sizes.
- **Recommended:** add the side talk's box to the two dress rules (its row has the same « + … mic, send » shape), or
  write in docs/themes.md that a side talk stays undressed. Look only; nothing behaves differently.

### F31 — the back sign (« your earlier message ») loses its place when the thread starts at the bottom (medium)

- **Where:** `next/src/find.tsx` (`FindBar`, the effect « Back at the bottom of the thread by hand », line 179): it
  resets the step and clears the ink edge on any scroll event within 8 px of the bottom, and it cannot tell the
  person's own scroll from the sign's own smooth glide (`bring`, `behavior: 'smooth'`), whose first frames start there.
- **Steps (twice each, `find-back.mjs`):** weevboss's thread scrolled to the bottom (as it opens), no search → tap the
  up chevron over the send arrow, three times.
- **Expected:** docs/next-interaction.md « Find in the thread »: each tap steps back to your message before, the one
  reached marked with an ink edge; at the oldest the sign is spent. It starts again from the newest only when *you*
  scroll back to the bottom.
- **Actual:** on a phone (390×844, the demo thread scrolls 125 px): tap 1 marks the newest (no scroll needed); tap 2
  glides up to the older one but the mark is gone and the step forgotten; tap 3 glides back down to the newest, mark
  gone again: the sign ping-pongs and never stays on an older message. On a computer with a short window (1280×520):
  tap 1 glides 28 px and loses its mark, so every step costs one tap more. On 1280×800 the demo thread does not scroll
  and it works. With reduced motion (the glide becomes a jump, one scroll event far from the bottom) all three taps
  behave as specified on both sizes: the glide is the cause. Side talks share `FindBar`, so the same is expected there
  (not probed: the rig's talk is too short to scroll).
- **Recommended:** ignore the scroll events of the sign's own glide (a flag set by `step` until the glide settles, or
  only reset on a scroll that moves *down* to the bottom), so only the person's own return to the bottom starts over.

### F32 — on a computer, Ctrl F in a side talk opens the find of weevboss's thread, not the talk's (low)

- **Where:** `next/src/main.tsx` (the Ctrl F / ⌘ F handler, line 644) takes the first `.nx-find` in the panes, which is
  always the thread's, wherever the focus is.
- **Steps (computer 1280×800, twice, `find.mjs`):** open a side talk, send a line, the focus in the talk's box → Ctrl F.
- **Expected:** « Find in the thread (and in each side talk, the same) … Ctrl F / ⌘ F opens it on a computer »: the
  find of the conversation you are in (the talk's), as its own magnifier does.
- **Actual:** the thread's find field opens on the left, the talk's stays closed; to search the talk the person has to
  reach for its magnifier. Everything else in the talk's find matches the thread's (typing, count, Enter, Escape,
  back sign). Small extra: the talk's field is also labelled « find in the thread ».
- **Recommended:** Ctrl F opens the find of the pane that holds the focus (or the last one used), falling back to the
  thread's; the talk's field says « find in this talk ».

### F33 — Escape in a machine's name field also closes the whole side bar (low)

- **Where:** `next/src/factory.tsx` line 387 (`MachineBand`: Escape puts the old name back) does not mark the key as
  taken, so `next/src/keys.ts` `closesSideBar` (« unless something already took it … and says so ») closes the bar.
- **Steps (phone 390×844 and computer 1280×800, twice each, `rename.mjs`):** side bar → your factory → Machines → hold
  « laptop » → type a new name → Escape.
- **Expected:** the rename is cancelled and the side bar stays where it was, as Escape while dictating cancels only
  the dictation in every box (`src/ui/bits.tsx`: `preventDefault` + `stopPropagation`).
- **Actual:** the name goes back (nothing sent, right) and the side bar closes at once (0 px), so the person has to
  open it and unfold the factory again.
- **Recommended:** `e.preventDefault()` in that Escape handler. The rest of the field is consistent: hold opens it
  focused with the name in it, Enter and leaving it save (one call each), a long name scrolls inside the single line
  and stops at 40 characters.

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
- **1 Jan:** first seen live on the rig (`auto-talk.mjs`, phone and computer, twice each). It behaves as weevboss's box: empty
  at once, a second line sent while it answers shows at once and is answered in order, a refusal or an answer that failed
  gives the words back with one line of why (above the box, as noted). One more difference of look: two lines on their way
  are both simply faded, nothing says the second waits behind the first.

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
- **1 Jan:** one more case, on a plain tap: an automation's Conversation opened on a computer (mouse or Enter, twice each,
  `auto-act.mjs`) focuses its heading, not its box, while a session opened by a tap has its box focused.

## Not covered yet (next rotation)

The session's model line on real data (on the rig its model request answers `{}` and the picker throws on the missing
`models`: a rig artefact, check on real data). A message waiting in a
machine's conversation (D-40); the other outcomes of « Send now » (no answer, already finished); the machine's talk live; a
saved chat opened in the app; a conversation opened over For you, or the phone locked, while a picked answer waits its 3 s
(F45); older messages that fail to load when scrolling back; the Connections, usage and version pages when they don't
load; Voxel Vale on the machine box; a session waiting on a trust or update prompt, on real data (F38).

Covered on 2 Jan (run 24): no app change since run 23, so all of it went to rotation, on a phone and a computer, twice each
unless said: a decisions post (`decide.mjs`): F45; the person's own pages and a project's page, slow and refused
(`own-pages.mjs`): F46, F47, F48; a new automation's first talk (`draft-auto.mjs`): F49; a reload mid-send with receipts
(`resend.mjs`): F44 narrowed. « Your setup » and « Open <repo> » do open on the rig: on a phone they land under the side
bar (F27), probably why the 18 Dec run saw no page. Consistent: the new automation's box wraps a long text and takes a
new line as weevboss's; a refused suggestion says why and comes back to be tapped again; a refused ✓ or × says why above
the box and both stay. The memory page keeps its error until something moves in the app and does not ask again by itself
(seen 9 s, once on each size): not counted, a live machine moves often. The other open findings were not re-run: their
code is unchanged.

Covered on 1 Jan (run 23): no app change since run 22, so all of it went to rotation: an accepted automation's screens, on
a phone and a computer, twice each, with an automation made up for the rig (`auto-lib.mjs`): F42, F43, F44; F20 and F26
extended. Consistent: its talk's box (see F20); a refused switch or delete on its page comes back with one line saying so;
the overview keeps its facts when its runs don't load (they come with the snapshot). Voxel Vale dresses the talk's box as
weevboss's (F35 is the side talk's only). Kept as **not a finding**: Escape leaves « Delete …? » open; on a computer it
closes the side bar beside the page, which is that key's written job, and « Keep it » is there. The other open findings
were not re-run: their code is unchanged.

Covered on 29 Dec (run 22): no app change since run 21 (its own findings commit only), so all of it went to rotation. A
message that waits behind the turn (D-40), served by the rig, in weevboss, a session and a side talk on a phone and a
computer, and in For you's left conversation on a computer, twice each (`held.mjs`, `held-fy.mjs`): F39, F40, F41.
Consistent in weevboss, a session and a side talk: held back at the foot, one « Send now » for all that wait, the box
empty after the send, a second message held back with the first, the look leaves once they are read. The For you reply on a phone against the computer's (`sheet.mjs`): F15 + F16 reopened. The other open findings
were not re-run: their code is unchanged.

Covered on 28 Dec (run 21): six product commits since run 20 (D-97 to D-102). Probed twice on a phone and a computer: the
optional questions row (F36), a project's files (F37; a refused list shows the machine's words, seen twice on the phone
and once on the computer), a session before its first reply (F38). Rotation: a question whose answers combine in a thread
(`multi-dismiss.mjs`): nothing goes before « Send my 2 picks », then one key per pick and the submit; a refusal keeps the
picks and says why: consistent, no finding. Closing an alert in For you: gone at once and after a reload. When the
machine refuses the call it stays closed on that device and no error shows; kept as **not a finding**, since a closing is
a choice this device remembers (`notice-store.ts`: « the app never clears a user's choices »). Read only: Connections
opened on an AI now waits for a tap (D-97) and the stars count the side bar's working conversations (D-98), both decided.
The other open findings were not re-run: none of the six commits is about them.

Covered on 27 Dec (run 20): one product change since run 19, the Voxel Vale theme (a7605103), plus server and journey
tests. Rotation: the question card, the same live question answered from its For you post and from its session's
thread, phone and computer, twice each, sent and refused (`question.mjs`): F34. A refusal on either side keeps the
question answerable and shows the machine's words (For you under the card, the thread in its strip: the place differs
as in F2, not reopened). Voxel Vale on every box (`vale.mjs`, `vale2.mjs`; the rig needs the `demo_theme` cookie, the
snapshot's theme wins over the device's): F35. The banner image of the demo's first post is broken on the rig (no
media served): rig artefact. Code unchanged since run 19 in the boxes and screens of F31–F33, F27–F30, F11, F21, F23,
F24, F13, F18, F2, F19, F20, F22, F25, F26: not re-run.

Covered on 26 Dec (run 19): no product change since run 18 (one install test commit). Rotation: find in the thread,
in a side talk and in a session, on a phone and a computer, twice each (`find.mjs`, `find-back.mjs`): magnifier,
typing, the count, Enter, Escape, an empty field left closes, Ctrl F: consistent between thread and talk except F31
and F32. On a phone Enter steps and puts the keyboard away (the field blurs), so a later Escape has nothing to close:
as written in `find.tsx`, not a finding. A session's page has no find signs and Ctrl F there leaves the browser's own
find: the spec scopes find to weevboss's thread and side talks, so intentional, not a finding. The factory rename
field (`rename.mjs`): F33; on the rig a saved name reverts on the next load because the rig's `/api/factory` always
answers the demo's names (rig artefact; the call is sent). Not re-run this time (code unchanged since run 18): F27,
F28, F29, F30, F11, F21, F23, F24, F13, F18, F2, F19, F20, F22, F25, F26.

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

(none yet recorded here; earlier fixes are in the dated notes: F3, F9 → D-30, F10 partly. F15 and F16 were noted there
as fixed on 14 Dec: true on a computer only, reopened above for the phone.)
