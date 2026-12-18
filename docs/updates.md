# Versions, updates and going back

One scheme for every weevils: how a version is named, how it reaches an install, how an install checks it and goes
back when it does not work, and how a person's own changes survive it. `server/weevils-update` (the installs),
`scripts/ship.mjs` and `.github/workflows/release.yml` (the releases), and `server/updates.ts` (what the app shows)
follow this page; [release-workflow.md](release-workflow.md) is the same flow from a contributor's side.

## Three levels, never mixed

| level | what it is | who has it |
|---|---|---|
| **One install's own settings** | `~/.config/weevils/env` and the person's own layer: name, photo, theme, mode, channel, the author's `WEEVILS_AUTHOR=1` | that install only; never shipped, never in the repository |
| **next** (edge) | every commit that lands on `next` (every session's and automation's work) and passes the setup server's checks | the author's own install first (and anyone who picks edge) |
| **main** (stable, numbered releases) | `next` as it stood when the author said « ship it », numbered (`v1.1`, `v1.2`…) and signed by GitHub | everyone else, by default |

A change to one's own settings stays on that machine. A change that lands on `next` reaches the author's install
within 30 minutes, and everyone else's only once the author ships a version that holds it.

## A version

A version is one commit of weevils. Work lands on `next`; `main` moves only when the author ships, and every commit
of `main` is a numbered release. Each install follows one channel:

| channel | what it gets | signed by | for |
|---|---|---|---|
| **stable** (the default) | the numbered releases on `main`, `vMAJOR.MINOR.PATCH` | GitHub Actions, with the stable key (`get/stable-key.pub`) | everyone |
| **edge** (`WEEVILS_CHANNEL=edge`; the default of `WEEVILS_AUTHOR=1`) | every `next` commit that passed the setup server's checks | the setup server, with the release key (`get/release-key.pub`) | the author, and whoever wants each commit first |

- The first version is `v1.0.0`, the `main` of 7 Dec 2026. Each release adds one minor step (`1.1`, `1.2`…) unless
  the author names another number (`npm run ship -- 2.0`). A release is an annotated git tag `vX.Y.Z` on its commit
  (its message holds the notes) and a GitHub Release carrying `stable.txt` and its signature, the snapshot
  (`weevils.bundle`) and its signature.
- `stable.txt` is one line: `weevils-release stable <40-hex commit> <vX.Y.Z> <unix seconds>`, signed with
  `ssh-keygen -Y sign -n weevils-release` by the stable key. The setup server's manifests name their branch:
  `weevils-release main <40-hex commit>` (`/main.txt`) and `weevils-release next <40-hex commit>` (`/next.txt`),
  signed with the release key (`get/sign-main.sh`); next's snapshot is under `/next/`.
- The app shows a stable version as its number (« 1.1 ») and an edge one as its date and short commit
  (« edge · 7 Dec · abc1234 »).
- Until the installed version carries `get/stable-key.pub`, a stable install follows the setup server's manifest of
  `main`, as every install did before releases existed: `main` moves only on a release, so it gets the same
  versions. Once the key is there, a stable install takes signed releases only: a stolen setup-server key or a bad
  merge no longer reaches stable installs.
- An edge install sits on a local `next` branch, a stable one on `main`; changing channel moves it there where it
  stands, its own commits with it. Going back to stable waits for the first release past what is installed.

## Shipping a version, on the author's word

1. Every session and automation lands its work on `next` (`server/auto-merge.ts` landingBranch: `next` wherever a
   repository keeps one). The setup server checks each `next` commit (lint, tests, build: `get/follow-main.sh next`,
   the `weevils-get-next` timer) and signs it for edge; the author's install takes it.
2. When the author says « ship it » (« take all these changes and ship a 1.1 »), weevboss runs, in weevils'
   checkout: `npm run ship` (`-- 2.0` for a number of their own, `-- --notes <file>` for their own words,
   `-- --dry-run` to see first). It refuses when `main` has commits `next` lacks, when `next` has nothing new, or
   (next to the setup server) when its checks found `next`'s commit red or have not finished. Otherwise it tags `next`'s commit with the notes (the
   changelog's sections new since the last version, in plain words) and pushes `main` onto it with the tag,
   together and fast-forward only.
3. The tag starts `.github/workflows/release.yml`: only a tag on `main`; that commit installs and builds; the
   snapshot and `stable.txt`, signed with the stable key held in the repository's secret `WEEVILS_STABLE_KEY`, both
   checked against that commit's `get/stable-key.pub` (no key, nothing goes out); the GitHub Release, its notes the
   tag's. The setup server's `main` gate publishes the same commit for installs that predate the stable key.
4. Installs take it by themselves (below): quietly, while no agent works, health check and the way back included, and
   one « What's new » card a week at most.

Setting it up, once: `get/setup-stable-key.sh` makes the stable key (its private half straight into the secret, its
public half in `get/stable-key.pub`, to commit on `next`). Nothing else ships a version: no schedule, no automatic
promotion.

## An install updating

`weevils-update` runs every 20 to 30 minutes (a systemd timer, a launchd agent, a crontab line).

- **When** (`WEEVILS_UPDATE_MODE`): `auto` (the default) installs by itself, only while no agent is working; `ask`
  checks the signed release, then waits for « Update now » in Settings (Settings → Version); `off` never looks.
  `WEEVILS_AUTO_UPDATE=0`, the older setting, means `off`.
- **What is accepted**: a manifest whose signature checks against the key of the version installed now, naming a
  commit that descends from the installed one (never backwards, never sideways), and not a version this install
  already left (failed, or gone back from).
- **When another tool has already fast-forwarded the clone** to the exact signed commit, the updater checks
  the recorded history and asks the running server for its startup commit. A clean checkout ahead of that
  server still goes through the usual update mode and idle checks. The running commit is the rollback point.
  The updater leaves local edits alone and waits if the service identity is unknown or changes during the check.
  It records the target only after the same healthy process reports the signed commit and both app builds
  match. If an external install already meets these checks, the updater can repair its record without a restart.
  This check reconciles versions. A snapshot of idle sessions cannot prevent new messages during a restart.
- **Separately deployed apps.** Before an automatic Git installation, the updater checks both app build
  stamps against the rollback commit. If either app was built from a revision outside that history, it
  waits and leaves the installed files in place. After an external fast-forward it also waits if an existing
  app lacks a stamp. A snapshot installation uses a different Git history and skips this ancestry check.
- **Recovery across the introduction of the operation journal.** If the new version fails its checks,
  the updater refuses to automatically reinstall a dispatcher that predates the journal. That dispatcher
  cannot enforce new account stops or recognize uncertain deliveries. The failed revision stays on disk
  and is skipped on the next check. Keep its private records intact for recovery.
- **The person's own changes are kept, and never hold an update back** (the merge protocol): commits made on top of
  weevils (an agent's change to the interface, say) are carried onto the new version; changes never committed are
  committed first, so nothing is ever left loose. One that no longer fits, or with which the new version does not
  start, is set aside on a branch `weevils-kept/<date>` and the new version goes in without it (a security fix is never
  kept out by someone's changes); one calm line says so. Then, once, the person's own agent brings them back
  (`server/reapply.ts`): in a clone of the checkout under weevils' data (never the running checkout), it reads their
  commits and what the new version changed in the same places, rebuilds them on the version installed keeping both
  sides (a change of look goes to their own layer instead, below), runs the typecheck, the related tests and the
  build, pushes the branch `weevils-reapply/<date>` back and hands it to `weevils-update --take`. That installs it
  exactly like an update, health check included; if weevils does not start with it, it goes back to the version
  without it and parks the branch. Settings → Version then says « Your own changes are set aside on <branch>. » with
  « Reapply my changes », which starts the same agent by hand. `WEEVILS_REAPPLY=0` turns the automatic try off; it
  never runs while updates are off. A working copy (another branch) is never moved, and Settings says why its updates
  wait: never silently. Other worktrees (an agent's or an automation's copy) never hold an update back: it moves this
  checkout only, never them.
- **When an update meets your own changes, weevboss asks** (2026-12-17). Before anything moves, the updater merges the
  person's own changes (their commits on top, and files changed but never committed) with the new version in a scratch
  index, never in the checkout. Then, in plain words, one card in « for you » (its taps the same in Settings → Version):
  - their changes and the new version touch the same lines: « It changes the same place as your change « X ». » with
    **Keep my version** (this version is skipped, theirs stays; the next one comes as usual and asks again if it
    meets them the same way), **Take the new one** (installed clean, their change kept on a branch `weevils-kept/<date>`,
    never deleted, never brought back by itself) or **Rebuild my change** (installed now, their change set aside and
    rebuilt on it by their agent, as below);
  - on the stable channel, a version that fits their changes: « There's a weevils update: apply it, keeping what you
    added? » with **Yes, keep what I added** (carried as below). On edge (a version every few minutes) it is carried
    without asking;
  - in « Ask me » mode, every version ready is the same card, with **Update**.
  A question waits two days at most: unanswered, the version goes in by itself, their changes carried (or set aside and
  rebuilt) — never stuck. The card is retired once the question is answered, here, in Settings, or by itself. Without
  changes of their own, nothing is asked: the update goes in quietly, as always.
- **A security fix never waits.** `get/security-fixes` holds one line per security fix (« 2026-12-17 what it fixes »),
  added in the commit that lands the fix. A version whose file has a line the installed one lacks goes in at once: no
  question, not even in « Ask me » mode (« Never », the person's own choice, still never looks). Their changes are
  carried, or set aside and rebuilt by their agent, and one line in « for you » says a security fix went in.
- **Changes git cannot even commit** (a lock left by a git that died, a conflict half-way) are the one case where the
  person's own changes hold updates back: the update stops (`own-changes`) and touches nothing. A day later, one post in
  « for you » says updates are paused because of their changes, with two taps (the owner's choice, 2026-12-07), the
  same two in Settings → Version: « Update and keep my changes » (`weevils-update --keep`: a lock older than ten
  minutes goes, their files are taken as they are beside git's index, then carried like any other change, set aside
  and brought back by their agent if they no longer fit) and « Update without my changes » (`--drop`: everything of
  theirs kept on a branch `weevils-kept/<date>`, never deleted and never brought back by itself, and the new version
  goes in clean). A fresh lock (git at work right now) stops either tap with nothing changed, said in « for you ». If
  the new version does not start, the version before comes back with their changes in place. Only the person's own
  tap acts, never an agent's.
- **Health check**: after the installer, weevilsd must answer on its port with the new version within two minutes
  and still be the same process 30 seconds later. If it does not, the update tries once more without the person's own
  changes (set aside as above); if that does not start either, it goes back to the version before by itself, and that
  version is not tried again. One calm line in « for you », never a red alert.
- **Going back**: Settings → Version → « Go back to 0.3 » (`weevils-update --previous`) installs the version before
  and skips the one left, so the next look does not come straight back to it. The next newer version installs as
  usual. The version before is kept in git (`refs/weevils/previous`), so it is there even for a snapshot install.
  Going back assumes the version before still reads today's data: a change to stored data adds, never renames or
  drops, so the version before keeps working on it.
- **State**: `~/.local/share/weevils/update.json`, written only by `weevils-update`, read by weevilsd for Settings:
  channel, mode, the current and previous versions, a version waiting for « Update now », why updates wait, the
  changes set aside, the last outcome, when it last looked and last updated, and what keeps it behind (`problem`,
  since when; `busy_since` while agents keep working).

### Refreshing a stalled edge updater

An older timer may reject an externally advanced checkout before reaching the idle check.
On a Git installation using the file lock, run the following from the clean installation
root with the setup service’s `next.txt` and adjacent `next.txt.sig`. Start with verification
only. Use the second command to replace just the timer executable.

```sh
python3 scripts/bootstrap-updater.py /path/to/next.txt
python3 scripts/bootstrap-updater.py /path/to/next.txt --apply
```

The check requires the signed revision to match `next` exactly under both the running
and target release keys. It checks ancestry of the running service, recorded versions and
both installed apps. It refuses to overwrite a locally modified updater. Under the timer
lock it keeps a private, content-addressed copy of the old executable, checks for drift,
then renames the new file into place. It never invokes the executable or installer, consumes
an update request, publishes assets, changes version records or restarts services. The
next scheduled run still follows the chosen update mode and all regular update checks.

If either app is newer than the running service, the regular installer can still defer to
protect a separately deployed interface on rollback. Keep its verified files and hashes.
For a coordinated service update, first verify a quiet window including accepted inputs,
active transports, provider queues and direct arrivals during the transition. Preserve
private state and outstanding delivery evidence. Keep both existing interfaces available
until the replacement daemon reports its exact revision and compatibility with those
clients. Only then publish matching builds and recheck both served manifests. If the
daemon can't safely be changed or verified, retain all evidence for recovery. Never
restore older account or delivery state to make a version check pass.

## Your weevils, versioned

On anyone's install but the author's, the top of the side bar is the person's own weevils: their config, their layer
and the weevils code installed on their machine, as one. Its « / » files hold the code as the folder « weevils »
(server/own-files.ts: what git holds in the install's checkout, and the files their agent added; read-only there, its
settings and key files under the same rules as their config). A change they ask weevboss for is made in that code, or
in their layer for a look, and committed with a plain subject (AGENTS.md says so to the agent), so it is a version of
its own.

Settings → Version (« Your weevils » on their page) lists that history, newest first: their own changes by their own
words (« Change the logo · you · 17 Dec »), the weevils version under them, the versions this install ran before, and
what it left when it went back. Each row has « Go back to this version » (asked once more in place):
`weevils-update --to <commit>` checks that the commit is a row of this history (one of their changes on the version
installed, that version, or a version recorded in `update-history.tsv`, each kept alive by a ref
`refs/weevils/at/<time>`), keeps whatever it leaves on a branch `weevils-kept/<date>` and as a row of the history,
installs it with the health check, and comes back where it was if weevils does not start there. Going back to an older
weevils skips the one left, like « Go back »; the next newer version installs as usual. Never a dead install.

## Never stuck in silence

An install a week behind with nobody knowing (2026-12-07) is the failure this section is for.

- **Every stop says why.** Each look that does not end up to date records a short reason and since when: no release
  reachable, a signature or note that does not check, a version going sideways, a download that fails, the person's
  own changes in the way, a version that does not start here, agents always working. Up to date clears it.
- **The updater is watched.** weevilsd starts the update check itself when it has not run for two hours (a stopped
  timer or launchd agent), at most once an hour. A timeout leaves the running service alone. After two connection refusals,
  the updater can start a failed systemd service or ask launchd to start a loaded job without killing
  an existing process. It leaves stopped systemd services alone and defers the update during recovery.
- **Stuck is said once, calmly.** A reason that lasts (a day; three for versions that do not start, two for agents
  always working, six hours without any check) shows in Settings → Version with one button that fixes most causes
  (« Update now », which runs the check itself and does not wait for a quiet moment; agents keep running), the two
  choices above for the person's own changes, or « Ask weevboss » when weevils lost its own folder; and one line in
  « for you » per episode, never red, that opens it (with the two choices on it, for the person's own changes).
- **The line repairs.** Running the setup page's install line again on a snapshot install brings today's version,
  whatever stopped it, the person's changes kept on a branch: the way out for an install whose updater is too old to
  fix itself.
- **The maintainer sees it.** Each install linked through the relay reports its version (docs/stable-address.md): one
  private page lists every install, its version, its last update, and the ones that need a look.

## What's new

Never one card per release. At most one « What's new » card in « for you » every 7 days, written while the app is
open (so a person back after a gap finds it on their next visit), merging every release since the last card into 3
plain lines from `docs/changelog.md`. Nothing when nothing changed.

## The person's own layer

Two layers, kept apart so most updates need no merge at all: **what is theirs and not code** (settings and keys in
`~/.config/weevils/env`, weevboss's memory, their themes and touches, automations, pages) lives outside the checkout
and no update ever touches it; **their code changes** (commits on top of weevils, in its checkout) are what an update
carries, and the only thing it can ever ask about (above). Agents put a change of look in the layer, never in the code.

What a person makes their weevils look like lives outside the code, so an update never touches it
(`server/custom-layer.ts`, docs/themes.md « A theme of your own »): `~/.config/weevils/custom/` holds their themes
(`themes/my-<name>.css`, every rule under `[data-theme='my-<name>']`; the `my-` prefix never meets a built-in theme)
and their touches over every theme (`style.css`). CSS only, checked when it is read: no `@import`, no `url()` but a
`data:` one, 64 KB a file; a file that breaks a rule is left out whole, with its reason. Their automations and their
pages band already live in weevils' data folder. The layer is backed up, sealed with the vault key, in their vault on
their GitHub (`refs/custom/layer`), and brought back on a machine whose layer is empty. If it hides the app, or the
app does not stay up twice in a row with it, the app opens without it for an hour (or until it changes) and says so
in one plain, dismissible line; `#safe` in the address does the same by hand.

Changes made to weevils' own code on the machine are a different thing: the updater carries them over, or sets them
aside on a branch (above). Agents are told to put a person's own look in the layer, never in the code.
