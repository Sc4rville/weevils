# Status
<!-- Rewritten (never appended) when where the project stands changes, by the agent that landed the work. 50 lines at most. The italic line says when, by whom and at which commit. -->
_Updated 2026-12-26 by Codex · Journey checks (D-96)_
**Health:** on track; every open request was checked against what is served on 13 Dec (r1166), the rest is listed.
## Now
- The new interface serves the compact sidebar. The running server includes queue attribution and adaptive reasoning. The timer still needs the signed updater fix. Check the two apps and the server independently before reporting installation.
- For you distinguishes useful outcomes from finished attempts and checks every affected component (D-85). Requests and Proposals now use the same outcome rules (D-86). Next also groups direct questions and follow-ups beside active work (D-87). Inline answers still need installation and live verification. Provider handover and speed remain unverified in real use.
- Pending recorded searches show their redacted queries beside weevboss, tied to the effective source session and cleared by matching results or stopped activity (D-77). Physical-phone and completed-only provider-event limits wait in T-24.
- The weevil walks on a leaf, inspects a dewdrop, and yields immediately to the first posts. Loading, syncing and empty states have no visible captions. Conversation motion stays intact (D-48, D-51). Physical iPhone performance review waits in T-18.
- Themes for v1 include System first and 22 other choices, including Voxel Vale (D-95). Retired picks still map to their replacements. Physical-phone review waits in T-17.
- First launch and Settings share Connections for machines, AI accounts, GitHub and verified keys (D-92). Phone setup and
  conversation choices follow. The first real request ends onboarding. The new flow still needs live release verification.
- Every Claude Code and Codex session by project, on several machines (a main one, others through a tunnel), new work
  on the least busy or preferred one; a terminal one shows live, « Continue here » moves it into weevils (D-60).
- weevboss at the top: a request ledger that never loses an ask (`weevils asks`), goals, the person's own choices in For you, wake-ups on events; it runs on their connected AI and switches quietly when it runs out.
- For you: decisions, living links, a picture only when a post has a real one (D-37); a talk is one card answered in place, told at a mental age (D-31); a status is one card updated in place, a moment stays as written (D-54). Looks: D-29, D-36, D-38. What came back is shown in weevboss's thread as those cards, unseen ones counted over it (D-62, T-21).
- Chat pictures sit directly on the thread: open diagrams, quiet draw-in, matching status, timeline and meter blocks (D-79); physical-phone review waits in T-25.
- Recording in any composer offers edit, send and discard. Only explicit send delivers the combined draft and transcript (D-91, T-13).
- Conversations move the same everywhere: one layer, `src/ui/convo/` (D-32); you can always send: a message waits, shown, and « Send now » cuts the turn (D-40).
- Conversations kept, encrypted, in the person's own GitHub (weevbook vault, steps 1 to 3); one thread across engines (step 4) and the chat-app connector (step 5) are built but behind flags (docs/spec/README.md).
- Versions (docs/updates.md): work lands on `next` (the author's installs, the preview); `main` moves only when the
  author ships a version (`npm run ship`), taken quietly by every other install, rolled back if it does not start,
  their own changes brought back by their own agent, a clash asked first, a history to go back to (D-70, D-71). 1.1 waits on the author (T-2).
- This documentation protocol (docs/project-docs.md): `weevils docs` reads and writes it, session hooks bring it in.
- No Tempo since 17 Dec (D-68): every start goes at once, on the least busy machine; the person's limits (« 4 sessions
  at once », « nothing after midnight ») are rules weevboss keeps and follows. The monthly money cap stays.

## In progress

- Adaptive reasoning and shared private context for weevboss (D-81): repository checks, coordinated installation and natural after-deployment timing remain in T-7.
- One remaining machine (T-11, D-90) recovered the encrypted core and phone login in Docker. Standbys reuse local checkouts by origin (D-93). Connecting a second machine with the default relay and vault now [enables election](core-everywhere.md) automatically (D-94). The owner’s power-off test remains open.
- Talks in the card, landed 14 Dec: a real iPhone, Codex as the engine and what the scout raises are open (T-1, T-14).
- Calmer screens: connection blips that vanish once settled, no odd displays when a bug happens (T-4).
- The public repo's presentation: the new front page landed, being polished (T-5).

## Next

- The Linux journey found lost details in For you and broken task links on both channels. The report compares eleven recurring checks, including AI consent and the site’s phone layout, and ranks criticism separately from failures. Visual approval and the protected Mac run remain open (T-3).
- Decide which repos adopt this protocol after the pilot (T-6).
- What making one thread across engines the default needs (docs/spec/06-dispatch.md).

## Watch out

- « Done » means on `next` and served: check with `weevils landed <commit>` (D-27). `next-ui` is a dead branch: never commit there.
- Macs installed since 5 Dec can't self-update (bash 3.2): fixed on next, ships with the next release (T-9).
- Public repo: no personal value (names, domains, machines, keys) in code, tests, docs or commits; `npm run check` and the pre-push guard refuse them, never `--no-verify`.
- A launch goes through tmux in one 16 KB message (mux.ts `TMUX_COMMAND_MAX`, core.ts fitLaunch); the instructions every session gets (server/agent-launch.ts) take most of it: add nothing there; use hooks or the repo's own files.
- Never `tmux -L weevils kill-server`, never a test copy by hand next to a real install: `scripts/test-copy.sh`
  (Docker). Live behaviour is checked on a copy, never on the instance someone uses.
- Tests with `TZ=UTC`; under full load weevbook threads/sync/vault tests can fail on timing: rerun them alone.
