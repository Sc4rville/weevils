# Versions, updates and going back

One scheme for every weevils: how a version is named, how it reaches an install, how an install checks it and goes
back when it does not work, and how a person's own changes survive it. `server/weevils-update` (the installs),
`docs/ci/promote.yml`, installed as `.github/workflows/promote.yml` (the releases), and `server/updates.ts` (what the app shows) follow this page.

## Three levels, never mixed

| level | what it is | who has it |
|---|---|---|
| **One install's own settings** | `~/.config/weevils/env` and the person's own layer: theme, mode, channel, the maintainer's `WEEVILS_CHANNEL=edge` and `WEEVILS_EDGE_REPORT=1` | that install only; never shipped, never in the repository |
| **edge** (`main`) | every commit that lands on `main` and passes the setup server's checks | the maintainer's own install first (and anyone who picks edge) |
| **stable** (numbered releases) | an edge commit that ran 48 hours cleanly on the maintainer's install, numbered and signed by GitHub | everyone else, by default |

A change to one's own settings stays on that machine. A change that lands on `main` reaches edge installs within 30
minutes, and stable installs only once it has proved itself on edge.

## A version

A version is one commit of weevils' `main`. There are two channels, and each install follows one:

| channel | what it gets | signed by | for |
|---|---|---|---|
| **stable** (the default) | numbered releases, `v0.MINOR.PATCH` | GitHub Actions, with the stable key (`get/stable-key.pub`) | everyone |
| **edge** (`WEEVILS_CHANNEL=edge`) | every `main` commit that passed the setup server's checks | the setup server, with the release key (`get/release-key.pub`) | whoever builds weevils and wants each commit first |

- The number goes up by one minor step per release (`0.2.0`, `0.3.0`…); a patch step only for a release cut again
  from a fix. A release is a git tag `vX.Y.Z` on its commit and a GitHub Release carrying `stable.txt` and its
  signature, the snapshot (`weevils.bundle`) and its signature.
- `stable.txt` is one line: `weevils-release stable <40-hex commit> <vX.Y.Z> <unix seconds>`, signed with
  `ssh-keygen -Y sign -n weevils-release` by the stable key. An edge manifest stays as it was:
  `weevils-release main <40-hex commit>` (`get/sign-main.sh`), served by the setup server.
- The app shows a stable version as its number (« 0.4 ») and an edge one as its date and short commit
  (« edge · 7 Dec · abc1234 »).
- Until the installed version carries `get/stable-key.pub`, a stable install follows the edge manifest, as every
  install did before releases existed. Once the key is there, a stable install takes signed releases only, never the
  setup server's manifest: a stolen setup-server key or a bad merge no longer reaches stable installs.

## From `main` to stable, without a button

1. A commit lands on `main`. The setup server checks it (lint, tests, build: `get/follow-main.sh`) and signs it for
   edge.
2. An edge install that reports (`WEEVILS_EDGE_REPORT=1`, the maintainer's own; it needs `gh` signed in with write
   access to the repository, the checkout's origin or `WEEVILS_EDGE_REPO=<owner>/<repo>`) sets a GitHub commit status
   `weevils/edge` on the commit it runs (`server/edge-report.ts`): `pending` from its start, `success` once it ran 48
   hours with no rollback and no crash (restarts allowed: the clock is kept per commit), `failure` when it was rolled
   back, gone back from by hand, or crashed (a weevilsd of that commit that ended without a stop signal). A failure
   stays: that commit never goes out.
3. `promote.yml` runs every 6 hours (`scripts/promote.mjs`). It takes the newest `main` commit whose `weevils/edge` is
   `success` and whose first `weevils/edge` status is 48 hours old, newer than the last release; runs the checks
   again on it; builds the snapshot; signs it and `stable.txt` with the stable key held in the repository's secret
   `WEEVILS_STABLE_KEY`; checks both signatures against that commit's `get/stable-key.pub` (no key, nothing goes
   out); tags it and publishes the release, its notes being the changelog's sections new since the last release.
   Nothing for the maintainer to press.
4. The maintainer can **hold** every release (the workflow disabled), **skip** one commit (its `weevils/edge` set to
   `failure`, « skipped by the maintainer »), or **promote now** (the workflow run by hand on a commit: it skips the
   48 hours, never a commit that failed on edge). Each is one tap in Settings on the reporting install
   (`GET`/`POST /api/updates/release`).

Setting it up, once: `get/setup-stable-key.sh` makes the stable key (its private half straight into the secret, its
public half in `get/stable-key.pub`, to commit), and `docs/ci/promote.yml` is copied to `.github/workflows/promote.yml`
(pushing a workflow needs a token with the « workflow » scope, like `docs/ci/ci.yml`).

## An install updating

`weevils-update` runs every 20 to 30 minutes (a systemd timer, a launchd agent, a crontab line).

- **When** (`WEEVILS_UPDATE_MODE`): `auto` (the default) installs by itself, only while no agent is working; `ask`
  checks the signed release, then waits for « Update now » in Settings (Settings → Version); `off` never looks.
  `WEEVILS_AUTO_UPDATE=0`, the older setting, means `off`.
- **What is accepted**: a manifest whose signature checks against the key of the version installed now, naming a
  commit that descends from the installed one (never backwards, never sideways), and not a version this install
  already left (failed, or gone back from).
- **The person's own changes are kept**: commits made on top of weevils (an agent's change to the interface, say) are
  carried onto the new version. One that no longer fits it is set aside on a branch `weevils-kept/<date>`, the new
  version goes in without it, and one calm line says so; weevboss can bring it back. Changes never committed are
  committed first onto that branch, so nothing is lost. A working copy (other worktrees, another branch) is never
  moved, and Settings says why its updates wait: never silently.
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

## Never stuck in silence

An install a week behind with nobody knowing (2026-12-07) is the failure this section is for.

- **Every stop says why.** Each look that does not end up to date records a short reason and since when: no release
  reachable, a signature or note that does not check, a version going sideways, a download that fails, the person's
  own changes in the way, a version that does not start here, agents always working. Up to date clears it.
- **The updater is watched.** weevilsd starts the update check itself when it has not run for two hours (a stopped
  timer or launchd agent), at most once an hour. weevilsd itself, silent at two looks in a row while its service
  should run, is restarted by the updater (one the person stopped stays stopped).
- **Stuck is said once, calmly.** A reason that lasts (a day; three for versions that do not start, two for agents
  always working, six hours without any check) shows in Settings → Version with one button that fixes most causes
  (« Update now », which runs the check itself and does not wait for a quiet moment; agents keep running), or « Ask
  weevboss » for the person's own changes; and one line in « for you » per episode, never red, that opens it.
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
