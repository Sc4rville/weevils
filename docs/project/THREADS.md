# Open threads

<!-- One block per open thread; a closed thread leaves (its outcome goes to LOG.md). Edit only the lines of the thread you touch. 15 open threads at most. -->

## T-1 · Talks in For you write their outcomes through this protocol
- **Waits on:** agent · since 2026-12-07
- **Next:** Talks are now one card in For you (D-31, 14 Dec): outcomes still go through server/talk-outcomes.ts on « Wrap up » and by themselves after 30 minutes. Left: check on a real talk that a decision lands in DECISIONS.md; what the scout raises (templates next, milestone, briefing, idea got no answer on the owner's install: research in r1224) is the next lever, not the card.
- **Requests:** r1016 r1023 r1031 r1035 r1037
- **Updated:** 2026-12-14

## T-2 · Safe versioning: approved updates, rollback, one version scheme
- **Waits on:** owner · since 2026-12-07
- **Next:** Verify the signed timer update on a matching checkout and confirm both app versions, the running server and prior For you cards after a safe transition (D-85). Compare Requests and Proposals against current decisions and historical attempts (D-86). Preserve pending deliveries. built and on `next` (LOG 2026-12-07, D-16); the owner says when to ship 1.1 (`npm run ship`), which takes it to every install. After 1.1, the setup server serves /next from its own code: remove the interim Caddy routes for /next.txt and /next/.
- **Requests:** r1043 r1044 r1045 r1046 r1047 r1068 r1074 r1075 r1081
- **Updated:** 2026-12-18

## T-3 · The new-user path, checked on a fresh install
- **Waits on:** agent · since 2026-12-05
- **27 December** · Use a signed-in engine the person connected or offer sign-in. An open terminal alone cannot start the work timer. After 30 seconds the session names the prompt or explains the wait for output. Session startup.
- **27 December** · Keep reference numbers in short answers and distinguish idle from success. The journey checks the original line in view on both screens after a failed task, alongside the independent clutter review. r1561.
- **27 December** · Join local folders to known products before filtering Add. The journey opens Files on phone and desktop and checks the second repository still has its README after pinning the first. r1560.
- **27 December** · The moving menu and session used the status bar area. Both now start below it. On narrow screens the laptop and figure move above the phone. The voice scene clears the header and keeps its labels legible. r1566.
- **27 December** · The sidebar waited for two messages while the stars counted work immediately. The sky and machine totals now count working threads with a sidebar star, excluding offline sessions. r1563.
- **27 December** · Opening Connections with an AI selected must still wait for an explicit tap. A saved login can skip a second sign-in only after that choice. r1564.
- **26 December** · On both fresh Linux installs, each saved AI account waited for its own tap. Neither explains the reuse before that choice. On both sites the camera cutout obscures the session title at 390, 768 and 1440 px. No automatic AI connection reproduced.
- **26 December** · The star counter includes a working side quest immediately. The sidebar waits for two messages. The public release also hides a working project when unpinned. The counter check keeps the two cases separate.
- **26 December** · Only next explicitly excluded the missing-invoice attempt from results. Both Linux installs left a completed copy under “About to start”. The first Claude answer took about 1.6 seconds on each. The first Codex answer took over 10 seconds on both. The automation loaded in under a second but stayed behind the menu on the phone. The public GitHub family check passed. Private discovery remains unverified.
- **26 December** · The private journey report now groups five Opus perspectives by cause. On the release, the completed task was below the onboarding questions. Opening the finished session through the menu took three taps on the release and two on next in these runs. Switching theme took four on each. Suggestions remain evidence for review.
- **26 December** · The [subscription journey](../../test/journey/README.md) reached a correct Claude reply and completed Codex file on Linux on v1.1.1 and next. Both expanded For you cards dropped the batch suffix, parenthesized order number and the word “defaced”. Generated summaries vary. Browser checks reached all twelve screens at both sizes on each channel. Opus testers saw “No longer here” on a task link in both versions, and a done / in-progress mismatch in the release. Visual references await approval. Mac needs workflow permission, a protected environment and credentials. No gate.
- **23 December** · Connections works before chat. A disposable Linux pair joined from the phone layout, then a test issuer simulated approval and the Codex CLI confirmed the local login. Live account approval and the new screen on a physical Mac remain unverified (D-92).
- **Next:** On a clean Apple Silicon Mac (GitHub runner, 2026-12-07) the blank install is proven end to end up to Connect Claude: install, service, no protected-folder read, nothing copied or no AI used before consent, first screen, access-code page (mac-install workflow, every push to next). Left: an Intel Mac (tmux compiled from source, 32+ min, T-9 decision), the steps after Connect (a real sign-in), real 
- **Requests:** r960 r961 r967 r989 r994 r995 r996 r997 r998 r999 r1000 r1005 r1077
- **Updated:** 2026-12-26

## T-4 · Calmer screens
- **Waits on:** agent · since 2026-12-06
- **Next:** names, times and the away card landed on 2026-12-07 (0edcc149); one colour system for what can be tapped too (745a60d7, D-15); left: connection blips that vanish once settled, no odd displays when a bug happens. Tempo was removed on 17 Dec (D-68); physical-phone check remains.
- **Requests:** r1004 r1014 r1328
- **Updated:** 2026-12-17

## T-5 · The public repo's presentation
- **Waits on:** agent · since 2026-12-07
- **Next:** the new front page landed on 2026-12-07 (3f8dc0dd) and its session is polishing it; close the thread once it reports done.
- **Requests:** r1041
- **Updated:** 2026-12-07

## T-6 · Which repos adopt this protocol after the pilot
- **Waits on:** owner · since 2026-12-07
- **Next:** weevils and one client project are the pilots; the owner says which projects get `weevils docs init` next, or whether every new project starts with it.
- **Requests:** r1017
- **Updated:** 2026-12-07

## T-7 · weevboss on any AI model
- **Waits on:** agent · since 2026-12-05
- **Next:** Adaptive reasoning and shared durable context are in the running server (D-81, r1455). Check inline grouping, draft preservation, provider behavior and reconnect on a physical phone after installation (D-87). Verify settings, then collect natural after-deployment timing and quality samples by provider and complexity. Session model pickers now contain only model and reasoning choices (D-82); session actions remain in their own menu. It runs on Claude or Codex and switches between them; the relay is reliable since 2026-12-07 (r1082: paste delivery with Enter recovery, real Codex sign-in check, strongest model). Other models the person connects are not supported yet.
- **Requests:** r1006 r1155 r1455
- **Updated:** 2026-12-18

## T-9 · Mac & Linux hardening: a daily automation until 21 Dec
- **Waits on:** agent · since 2026-12-07
- **Next:** 11 Dec: the Mac file check has a per-process witness (Seatbelt trace of weevils' service, PASS on both Macs, run 48731109123); the install line itself is still only in eslogger's partial watch (Homebrew cannot run sandboxed), and eslogger is blind to reads of files older than its start. Released line's failures wait on T-2. Daily runs to 21 Dec.
- **Updated:** 2026-12-11
- **Requests:** r1095

## T-10 · Rare screens look designed (empty, error, loading, edge states)
- **Waits on:** agent · since 2026-12-07
- **Next:** Polish pass runs again since 13 Dec 03:12 Paris (it had sat failed since 9 Dec on a launch bug fixed but never deployed); its ledger takes the next screens until 14 December, then it pauses itself.
- **Requests:** r1112 r1113
- **Updated:** 2026-12-13

## T-11 · One machine left online can serve the entire app
- **Waits on:** agent · since 2026-12-08
- **Next:** Verify the owner’s separate power-off test. Disposable copies exercised [automatic activation](core-everywhere.md), takeover with the same phone login and recovery from the encrypted vault.
- **Requests:** r1526
- **Updated:** 2026-12-24

## T-12 · next has 13 red tests that block every automation landing
- **Waits on:** agent · since 2026-12-13
- **Next:** scripts/side-pins.test.ts and test/next-auto-{manage,overview,talk}.test.tsx fail on next since at least 7 Dec (13 tests, clean env too); any landing that runs them fails. Polish pass's session was sent to fix them on 13 Dec; check it landed, else fix them on next.
- **Updated:** 2026-12-13

## T-13 · The living conversation: what is left
- **Waits on:** owner · since 2026-12-14
- **Next:** The recording row (D-91) was checked at 320, 390 and 1440 px with simulated audio. Physical microphone and vibration remain unverified. Landed 14 Dec (6baafb34, D-32), then the waiting message and « Send now » on 15 Dec (e5156445, D-40). Left: the owner's look on a real phone (60 fps, the flight, the resting caret, the mic level, the dashed waiting bubble and its sign under a finger were only seen in a headless browser); a real message waiting on the live server was not watched (real Claude Code and Codex were stopped with a queue
- **Updated:** 2026-12-23
- **Requests:** r1215 r1216

## T-14 · Inline talks and made pictures: what is not proven yet
- **Waits on:** agent · since 2026-12-14
- **Next:** On a real iPhone: the mental-age dial under a finger and the keyboard pushing the card. Codex as the engine answering talks, and the yes/order reading through Codex (probed with Claude only). An action stored on a post (« Land it ») shows only in its sheet. « Not live yet » on a card was dry-run on a real feed, not yet watched turning plain after a restart.
- **Updated:** 2026-12-16

## T-15 · For you looks: read them after two weeks and remove what is never touched
- **Waits on:** agent · since 2026-12-16
- **Next:** From 2026-12-30: run weevils looks --days 14 on the owner's install and propose what to remove from the feed (kinds never looked at or tapped). Not seen yet on a real phone: time in view on iOS, the beacon when the app is left.
- **Updated:** 2026-12-16

## T-17 · Themes on a physical phone
- **Waits on:** agent · since 2026-12-17
- **Next:** First take out the lines they draw (outlined cards, bubbles and box, rules under rows and headings, Arcade's outlined send button, Ribbon's bars): docs/design/audit-2026-12-17.md items 1-3, D-53. Then the owner's check on a physical phone: Safari, touch feedback, reduced motion (Chromium and WebKit at 320, 390 and 1440 px already passed).
- Voxel Vale checked at phone and desktop sizes in Chromium and at phone size in WebKit. Include both modes on the next physical phone pass.
- **Requests:** r1349
- **Updated:** 2026-12-26

## T-18 · Living weevil: physical iPhone motion review
- **Waits on:** owner · since 2026-12-17
- **Next:** Check the wordless loading gait, miniature sync scene, resting character, first launch and arrival on a physical iPhone in Safari PWA, especially sustained 60 fps. The leaf and dew scene was checked across 39 palette variants in Chromium and WebKit. Both replaced it with a real post component using a simulated feed response. Audit: docs/design/motion-audit.md.
- **Updated:** 2026-12-17

## T-19 · Other machines' load: their tests never leave them, and their fixes wait for an update
- **Waits on:** agent · since 2026-12-17
- **Next:** A machine that is not the main one cannot send its tests and builds away (weevils-heavy asks /api/jobs/helpers, served only on the main machine; no path from it to the hub). Its own placement and gentle-cap fixes of 17 Dec reach it only once next's checks pass on the setup server and next.txt is signed (edge installs have taken nothing since 7 Dec). Next: a path from a linked machine to the hub's 
- **Updated:** 2026-12-17

## T-20 · Reply suggestions learn from use
- **Waits on:** agent · since 2026-12-17
- **Next:** On for the owner since 17 Dec (WEEVILS_SUGGESTIONS=1, live once weevilsd runs this commit). After a few weeks of events (reply-suggestions/events.jsonl): taken as is vs reworded vs own words by kind and place; then tune kinds/weights, retry ranked with affinity, and feed the same signals into weevboss's own style.
- **Updated:** 2026-12-17

## T-21 · Results shown in weevboss's thread (D-62)
- **Waits on:** agent · since 2026-12-17
- **Next:** Card words live (6dc3266b, D-69); left: a real-phone check, and whether cards older than 3 days need rewriting
- **Updated:** 2026-12-18
- **Requests:** r1422 r1423 r1431

## T-22 · Update questions and version history on real installs
- **Waits on:** agent · since 2026-12-18
- **Next:** Built and live on next (D-70, D-71). Left: see a real question on a released install once 1.1 ships (T-2), a physical-phone look at Settings → Version's history, and agents on users' installs committing each change with a plain subject (AGENTS.md asks it; not enforced).
- **Updated:** 2026-12-18

## T-23 · weevboss speaks less, says more: check it on real turns (D-72)
- **Waits on:** agent · since 2026-12-18
- **Next:** Live once weevilsd restarts on 44d29ae. Then read a day of real turns: one message per burst, his language, no narration, wake-ups silent unless they bring something, the guides read when needed (setup, machines, projects, For you, ledger) and not every turn. Routine replies are still ~38 words median in the replay against a 25-word aim: tighten the core's examples if real turns agree. Teach mode (blocks used to explain) to watch on real questions.
- **Requests:** r1426
- **Updated:** 2026-12-18

## T-24 · Live searches: physical-phone and provider-event review
- **Waits on:** agent · since 2026-12-18
- **Next:** r1469 is built and browser-checked at 320, 390 and 1440 px across the 22 catalog themes in Chromium/WebKit. Check an actual provider search on a physical phone. Native Codex searches recorded only after completion cannot be shown live; dynamic wrapper arguments remain unknown.
- **Requests:** r1469
- **Updated:** 2026-12-18

## T-25 · Open chat pictures on a physical phone
- **Waits on:** owner · since 2026-12-18
- **Next:** Confirm the open diagram and related blocks on a physical iPhone/PWA. Desktop and phone browser emulation cover console, light, dark, aurora and 2003; source, full screen and reduced motion are verified. No physical-device review is claimed.
- **Requests:** r1466
- **Updated:** 2026-12-18

## Quota continuity · ordinary threads and weevboss coverage
- **Waits on:** agent · since 2026-12-18
- **Next:** The running server includes the integrated f035db6f changes. Fixtures cover both directions and account-aware routing. Verify recovery during natural quota events, preserving original inputs, permissions, uncertain deliveries and scheduler ownership. No real provider handover has been observed in this check.
- **Requests:** r1007
- **Updated:** 2026-12-18

## T-26 · Compact sidebar on a physical phone
- **Waits on:** agent · since 2026-12-18
- **Next:** Check the installed compact sidebar on a physical phone. Synthetic Chromium/WebKit checks cover phone widths and desktop, both providers, compact/expanded history, live updates, focus and one scroll area. The installed interface is on next at 6692c67e.
- **Updated:** 2026-12-18
