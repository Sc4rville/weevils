# Log

<!-- What landed, newest first, one line per outcome (not per commit): date · what changed for the project · request ids · commit. Past 150 lines, fold the oldest month into one line. -->

## 2026-12

- 2026-12-10 · The Mac check's file watch is proven live (a new canary file each second, then one every 20 s, a drain before stopping), measures what eslogger loses (test/macos/es-filter.mjs) and calls a clean trace PARTIAL when events were lost or cut off; lookups left out (eslogger fell minutes behind with them) · 924d351
- 2026-12-09 · A Codex session in a terminal, and weevboss on Codex, now offer the model and reasoning choice like Claude sessions (account's own catalog, switched between turns, confirmed from Codex's screen); the person's pick for weevboss holds over D-17's default; no catalog shows a plain sentence · 107df85
- 2026-12-09 · Hardening run of 9 Dec: the lifecycle Node.js check looks past the restart loop that wraps the server without systemd (three false failures); with the Mac lsof fix, the systemd harness fix and the Mac test's Connect and canary waits, the day's red results are fixed on next, to be proved by tomorrow' · r1095 · 23a4835
- 2026-12-09 · On a Mac weevils no longer runs lsof's walk through every open file of the person's processes (Photos, Messages, Safari… read as stats on the Mac CI): netstat and ps say what listens and who is on a connection, lsof only reads the working folder of named dev servers; a test refuses any other lsof ca · 6a3d184
- 2026-12-09 · The Mac check's eslogger canary, when missed in its first 40 s, is judged again on eslogger's whole output: its buffer held the line on quiet Intel runners (false failures 7–9 Dec) · r1077 · 2c43d35
- 2026-12-09 · Linux systemd harness green again (118/118): a newly plugged-in machine is announced only once its Claude Code has answered there (it was offered a sign-in it did not need); six checks read today's product (weevils' own Node.js, install.json by, auth-status stub, self-matching pgrep, flaky apt on th · 0240c80
- 2026-12-09 · The Mac check waits past the « Connecting Claude, a few seconds… » line after the tap (60 s at most) and logs how long it lasted, so a slow Intel runner is judged on the sign-in screen · r1077 · b0b101e
- 2026-12-09 · Hardening run of 8 Dec: Linux on next passes every install, update and reinstall check; harness fixes (detached clone, two stale wording checks) and the Intel warning now says an hour or more (still compiling at 50 min) · r1095 · 8cbd171
- 2026-12-09 · Intel Mac install checks get 100 minutes for the line and 130 for the job: at 50 minutes Homebrew was still compiling cmake, so Intel's real first-install time is measured once on a finished run · r1077 · b9d187a
- 2026-12-08 · The core on every machine, one leader: lease on a witness on the hub, live mirror, takeover, saturation handover, hand-back; app passed to the leader; tested with two Docker machines (kill, saturation) · dc89a87
- 2026-12-08 · The person's own column has « / »: their config folder and their layer in the repos' explorer, read-only; settings show names only, keys their name only (server/own-files.ts). Before, the column had no explorer and the machine's explorer refuses that folder. Needs a weevilsd restart for its two rout · r1131 · b4de448
- 2026-12-08 · Intel Mac install checks get 50 minutes for the line and 75 for the job: Homebrew compiles tmux there for about 40 minutes, so the old 32-minute limit judged an unfinished install · r1077 · 2502169
- 2026-12-08 · The weevils command waits up to 60 s for a busy weevilsd and says « slow to answer » instead of a traceback or an empty list; a full session id needs no snapshot; the updater treats a slow weevilsd as busy, never as down (hardening run 2026-12-08, cli-snapshot-timeout) · 4de141f
- 2026-12-08 · Jailed automations start again on Linux: their launch no longer overflows tmux's 16 KB command (jail options read from a file, start message fitted to the room left, full brief beside the report) · 7955154
- 2026-12-08 · Another machine's tunnel no longer outlives its connection: its session on the main machine ends within 2 s when its sshd goes (it looped twice a second for ever: 93 piled up and weevilsd on the VPS restarted 34 times in 30 h, 7–8 Dec); weevilsd ends any left over (weevils-service reap) at start and · ab5e011
- 2026-12-07 · Updates paused by the person's own changes (git could not commit them): a day later For you says so with « Update and keep my changes » / « Update without my changes » (weevils-update --keep/--drop; drop keeps them on weevils-kept/<date>, never deleted); same taps in Settings → Version; Linux lifecy · 1f97a15
- 2026-12-07 · The updater parses in macOS's bash 3.2 again (broken since 5 Dec on main: no Mac updated itself), with a test that refuses the construct; an Intel Mac is told its first install takes about 40 min · r1095 · 76b2904
- 2026-12-07 · For you opens on the newest results: only a talk not opened yet or an open choice leads, for 12 hours at most (server arrange + the app no longer hoists talks); next opens For you on a /#foryou link · r1117 · 329a985
- 2026-12-07 · Mac install checks on next are never cancelled by a later push (one newest run waits): sessions merging all day had left next untested · r1077 · 72dad5e
- 2026-12-07 · install.sh brings OpenSSH for update checks on its own, after the required tools: a tool that fails is named alone · r1095 · 6da54cd
- 2026-12-07 · A new user's Mac install is checked on GitHub's free macOS runners (.github/workflows/mac-install.yml, test/macos/fresh-install.sh): the public line with no Node.js on the PATH, service and logs, an Endpoint Security trace of every file access (no read of Music, Downloads, Desktop, Documents, Pictur · r1077 · 11d2046
- 2026-12-07 · Install lifecycle scenarios (update, modified install, uninstall, reinstall; Linux public line in containers) in test/lifecycle; weevilsd's systemd unit never gives up restarting; OpenSSH brought at install so updates can be checked; package-manager harness follows the installer's wording · r1095 · f55a4d4
- 2026-12-07 · Scrolling back has no end: weevboss's thread, sessions and For you bring their older part page by page as the top (For you: the end) comes near, with no button and no jump; what the models read is unchanged. Needs a weevilsd restart for the server side. · r1101 r1102 · 91caf7b
- 2026-12-07 · Phone notifications mask secrets in their title and body, like the threads; the access-code link is untouched (weevsav push-secrets-clear) · 9f8ccec
- 2026-12-07 · Rare screens, first pass: a machine that doesn't answer is no longer taken for a sign-out (calm line, retries alone), « reconnecting… » when the connection drops, the sign-in in the catalog with plain sentences, deleted page and conversation links say they are gone, For you and requests never blank while loading, a missing picture says so, the home-screen app is named weevils with its icon; the daily « Polish pass » automation carries on until 14 December · r1112 r1113 · b415891
- 2026-12-07 · One pin on every Your factory category (Machines, Intelligence, Projects, Sessions, Tempo, Autonomous, Pages): pinned, a band of its own colour in the side bar, its pin filled with the « do » colour; a repo of Projects has the pin where its switch stood (same effect); pinning the new categories waits for a weevilsd restart · r1110 r1111 · 90cbfdc
- 2026-12-07 · The next branch now exists on the public repository (from main); a daily Mac & Linux hardening automation is scheduled until 21 Dec 2026 · r1095
- 2026-12-07 · Automations: one clean page (centred, one colour, four plain facts: state with its switch, « Every day at 8:00 », the next run as a real time, the last run with its results), Conversation opens the real session where it was made and coded with the automation's name as its back, new or changed automa · r1104 r1105 r1106 r1107 · 905a646
- 2026-12-07 · Behind the web proxy, a reused idle connection no longer comes back 502 (the cause of a sign-in screen flashing up on a signed-in phone): the server keeps idle connections longer than the proxy does; and the running checkout replays the decisions weevils commits in it instead of freezing on next · 969ff61e
- 2026-12-07 · The relay is reliable: a long message reaches Codex on the first try (paste, then Enter, Enter again if it stays in the box), no more unknown-screen card, waiting messages go to Codex at once, Codex counts as connected only by its own check, it runs its strongest model at high effort, and weevboss's · r1082 · 99adae2
- 2026-12-07 · Diego's support issues fixed on next: secrets masked in threads with a copy control, « needs you » answered from For you on a phone, a copy button on session replies, published pages' pictures always show, app links (exp://) tappable; the server half (API masking, pages) waits for a weevilsd restart · r1083 · 40bca34
- 2026-12-07 · Side talk titles on hover float as thin, small ink words, no box; a feathered page-colour veil only on narrow screens (next branch) · r1091 · abdeb18
- 2026-12-07 · Work lands on `next` (the author's installs and the preview follow it); `main` moves only when the author ships a version with `npm run ship` (changelog, tag, GitHub builds and signs), which every other install takes quietly with a health check and rollback; 1.0 tagged as the base; the 48 h auto-promotion is dropped · r1044 r1045 r1046 r1047 r1068 r1074 r1075 · c7f73b11
- 2026-12-07 · After an update, the person's own changes come back by their own agent (rebased, health-checked; on failure set aside on a named branch with a « Reapply my changes » button, never blocking the update) · r1081 · 36ce35d4
- 2026-12-07 · The author's install shows two columns at the top of the side bar (weevils: what waits on next and the released version; then their own, under their name and photo); every other install one, their own · r1072 r1073 · b0e86128
- 2026-12-07 · Stale backlog sweep: 143 requests checked against commits, pages and transcripts; 119 closed, 9 reopened with notes, 15 drop candidates listed for the owner · r1069
- 2026-12-07 · 143 stale requests checked on evidence: 119 closed, 9 still open (onboarding ones wait on T-3), 15 drop candidates left for the owner; table on the private page stale-backlog-cleanup (closes T-8) · r1069
- 2026-12-07 · what you write is a compact soft bubble on the right, read normally, and replies are plain text across the column, in every thread and theme (replaces the right-aligned lines of r1056) · r1057 · 3858ab7
- 2026-12-07 · your messages sit on the right and read from the right in every thread (weevboss, sessions, side talks, For you's conversation), the agents' on the left · r1056 · 9de5593
- 2026-12-07 · weevboss's band no longer names its engine (the word sat on the stars) and the « use ChatGPT » tag is gone; weevboss's AI is chosen in its model picker, among the engines the person connected, opened from Settings › weevboss runs on · r1052 r1053 r1054 · 4c123d6
- 2026-12-07 · Agents page: « which agent? » first; one copy of a self-contained message for agents with a terminal, the connector for ChatGPT/Claude.ai, live « just said hello »; exposed key revoked · r1051 · 6a81f3f
- 2026-12-07 · Documentation protocol: five files per project in docs/project, `weevils docs`, session hooks, weevboss reads it, an entry point for talks; weevils and a client project are the pilots · r1017
- 2026-12-07 · Colour means tap: every link wears one of four colours, what does nothing is plain bold (D-15) · r1040 · 745a60d7
- 2026-12-07 · Each session row in a drawer names its machine, quietly · r1050 · 77eeb79e
- 2026-12-07 · The public front page: one sentence, the real app on a laptop and a phone, the one-line install; the long parts move to docs/guide.md · r1041 · 3f8dc0dd
- 2026-12-07 · Calmer threads: a name only when the author changes, the time once after a pause, one card for what piled up while you were away · r1001 r1013 r1021 r1022 · 0edcc149
- 2026-12-07 · The conversation backup is silent once its first copy is done · r1015 · c7b772fa
- 2026-12-07 · Placement is a setting of each install; bursts spread; a personal computer stays responsive · r1048 · 5b2f026d
- 2026-12-05 · The person connects their AI themselves; weevboss runs on it and switches quietly when it runs out; a small word shows which AI works where · r994 r995 r1007 r1008
- 2026-12-05 · A Mac no longer asks for Apple Music after the install (the disk view leaves ~/Library alone)
- 2026-12-05 · Updates find the clone the install was made from, wherever it is
- 2026-12-04 · The onboarding happens once, at first launch, in about a minute · r989
- 2026-12-04 · One clean install line on Mac and Linux, no code after it · r970
- 2026-12-04 · On a Mac, agents stop triggering macOS permission prompts
- 2026-12-02 · A photo sent to a session shows itself; « needs you » only for a real decision; a saturated machine gets no new work
- 2026-12-01 · Paste one line, land on « Welcome to weevils »; weevboss and side talks answer a « hi » in about 2 seconds
- 2026-12-01 · A question only the person can answer lands in weevboss's thread too

## Before

- 2026-11-08 → 2026-11-30 · From the first working version to a public install: see [changelog.md](../changelog.md)
