# Status

<!-- Rewritten (never appended) when where the project stands changes, by the agent that landed the work. 50 lines at most. The italic line says when, by whom and at which commit. -->

_Updated 2026-12-08 by claude (session 6ba59c11) · commit dc89a876_

**Health:** on track, with a backlog: about thirty onboarding requests wait for a check on a fresh install before
they can be closed.

## Now

- One install line on Mac and Linux; the onboarding runs once at first launch (the person connects their own AI, then
  the phone, then whether to keep their conversations) and ends at their first real request.
- The app shows every Claude Code and Codex session by project, on several machines (a main one and others through a
  tunnel); new work goes to the least busy machine, or to a preferred one (a setting of each install).
- weevboss at the top: a request ledger that never loses an ask (`weevils asks`), goals, the person's own choices
  gathered in For you, wake-ups on events; it runs on the AI the person connected and switches quietly when it runs out.
- For you: posts, pictures, clips and decisions; results as living links (`weevils page`).
- Conversations kept, encrypted, in the person's own GitHub (weevbook vault, steps 1 to 3); one thread across
  engines (step 4) and the chat-app connector (step 5) are built but behind flags (docs/spec/README.md).
- Versions (docs/updates.md): work lands on `next` (the author's installs, the preview); `main` moves only when the
  author ships a version (`npm run ship`), taken quietly by every other install, rolled back if it does not start,
  their own changes brought back by their own agent. Base 1.0; shipping 1.1 waits on the author (T-2). The author's
  install shows two top columns (weevils, then their own); every other install one, their own.
- This documentation protocol (docs/project-docs.md): `weevils docs` reads and writes it, session hooks bring it in,
  and talks or weevboss record a decision with `projectDocs(w).decide` (server/project-docs-http.ts) or
  `weevils docs decide --project <p>`, which lands in that project's DECISIONS.md. weevils and a client project pilot it.

## In progress

- The core on every machine, one leader (docs/project/core-everywhere.md, T-11): built and tested on two Docker
  machines, off until switched on (`WEEVILS_LEAD=1`) on the VPS and the PC.
- Talks in For you: important conversations with the owner, their outcomes written through this protocol (T-1).
- Calmer screens: connection blips that vanish once settled, no odd displays when a bug happens (T-4).
- The public repo's presentation: the new front page landed, being polished (T-5).

## Next

- Check the new-user path on a fresh install and close what it proves (T-3).
- Decide which repos adopt this protocol after the pilot (T-6).
- What making one thread across engines the default needs (docs/spec/06-dispatch.md).

## Watch out

- Macs installed since 5 Dec can't self-update (bash 3.2): fixed on next, ships with the next release (T-9).
- Public repo, `next` reaches the author's installs, `main` every install: no personal value (names, domains,
  machines, keys) in code, tests, docs or commits; `npm run check` and the pre-push guard refuse them, never `--no-verify`.
- A launch goes through tmux in one 16 KB message (mux.ts `TMUX_COMMAND_MAX`, core.ts fitLaunch); the instructions
  every session gets (server/agent-launch.ts) take most of it: add nothing there; use hooks or the repo's own files.
- Never `tmux -L weevils kill-server`, never a test copy by hand next to a real install: `scripts/test-copy.sh`
  (Docker). Live behaviour is checked on a copy, never on the instance someone uses.
- Run time-sensitive tests with `TZ=UTC` (the install gate runs in UTC). Under the full suite's load, weevbook
  threads/sync/vault tests can fail on timing: rerun them alone before calling it a regression.
