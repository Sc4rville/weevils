# Open threads

<!-- One block per open thread; a closed thread leaves (its outcome goes to LOG.md). Edit only the lines of the thread you touch. 15 open threads at most. -->

## T-1 · Talks in For you write their outcomes through this protocol
- **Waits on:** agent · since 2026-12-07
- **Next:** the talks adapter (server/talk-outcomes.ts) calls `projectDocs(w)` from server/project-docs-http.ts for decisions, purpose and threads, instead of the ledger's trace.
- **Requests:** r1016 r1023 r1031 r1035 r1037
- **Updated:** 2026-12-07

## T-2 · Safe versioning: approved updates, rollback, one version scheme
- **Waits on:** owner · since 2026-12-07
- **Next:** built and on `next` (LOG 2026-12-07, D-16); the owner says when to ship 1.1 (`npm run ship`), which takes it to every install. After 1.1, the setup server serves /next from its own code: remove the interim Caddy routes for /next.txt and /next/.
- **Requests:** r1043 r1044 r1045 r1046 r1047 r1068 r1074 r1075 r1081
- **Updated:** 2026-12-07

## T-3 · The new-user path, checked on a fresh install
- **Waits on:** agent · since 2026-12-05
- **Next:** On a clean Apple Silicon Mac (GitHub runner, 2026-12-07) the blank install is proven end to end up to Connect Claude: install, service, no protected-folder read, nothing copied or no AI used before consent, first screen, access-code page (mac-install workflow, every push to next). Left: an Intel Mac (tmux compiled from source, 32+ min, T-9 decision), the steps after Connect (a real sign-in), real 
- **Requests:** r960 r961 r967 r989 r994 r995 r996 r997 r998 r999 r1000 r1005 r1077
- **Updated:** 2026-12-07

## T-4 · Calmer screens
- **Waits on:** agent · since 2026-12-06
- **Next:** names, times and the away card landed on 2026-12-07 (0edcc149); one colour system for what can be tapped too (745a60d7, D-15); left: connection blips that vanish once settled, no odd displays when a bug happens.
- **Requests:** r1004 r1014
- **Updated:** 2026-12-07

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
- **Next:** it runs on Claude or ChatGPT and switches between them; the relay is reliable since 2026-12-07 (r1082: paste delivery with Enter recovery, real Codex sign-in check, strongest model). Other models the person connects are not supported yet.
- **Requests:** r1006
- **Updated:** 2026-12-07

## T-9 · Mac & Linux hardening: a daily automation until 21 Dec
- **Waits on:** agent · since 2026-12-07
- **Next:** Intel now finishes the install (79 min, run 48188605784) and passes every check but the Connect screen, taken too early; since b0b101e1 the check waits past the interim line and logs its length: tomorrow's matrix proves it (over 60 s would be a product finding). 9 Dec: the Linux systemd harness, 7 red, is green again (one real fix, six stale checks); the intermittent lsof reads of private ~/Librar
- **Updated:** 2026-12-09
- **Requests:** r1095

## T-10 · Rare screens look designed (empty, error, loading, edge states)
- **Waits on:** agent · since 2026-12-07
- **Next:** the first pass landed (LOG 2026-12-07); the « Polish pass » automation takes one to three screens a night until 14 December from its ledger (factory empty drawers and hard-coded words first, once the pins work has landed), then pauses itself.
- **Requests:** r1112 r1113
- **Updated:** 2026-12-07

## T-11 · Core on every machine: turn it on, then witness move and lighter witness
- **Waits on:** agent · since 2026-12-08
- **Next:** built on next, off by default (WEEVILS_LEAD=1 on both machines after updating, hub restarted first); then moving the witness and re-joining spokes to a new hub (the VPS move), a lighter witness for a starved hub, three-machine relay
- **Updated:** 2026-12-08
