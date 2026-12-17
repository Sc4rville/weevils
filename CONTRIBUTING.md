# Contributing

Thanks for helping. Bug reports, small fixes and translations are all welcome.

**In short**

- Set up with `npm install`, then work against a throwaway server, never someone's live one ([Setup](#setup)).
- Run `npm run check` before a pull request ([Before a pull request](#before-a-pull-request)).
- Work lands on **`next`**, never on `main`: `main` moves only when the author ships a version (`npm run ship`,
  [the release workflow](docs/release-workflow.md)). Branch from `next`, rebase on `next`, push to `next`;
  a pull request targets `next` too (`gh pr create --base next`).
- « Landed », « on next », « live »: only after `weevils landed <commit>` says so (the commit is an ancestor of `next`
  and, for weevils' own code, in what the install serves: both built apps and the running server). No other branch is
  « next »: a commit on a side branch (the old `next-ui` was one, 2026-12-13) has not landed, whatever a screen showed.
  `weevils ask done` refuses a note whose commit is not there yet (server/landed.ts).
- This repository is public: product goes here, generic; anything personal stays in config
  ([Product or personal](#product-or-personal)).
- Every string the user reads goes through the English and French catalogs ([Rules of the house](#rules-of-the-house)).
- Every UI change fits the design system already there: nothing added, clear alignment, no freestyle
  ([Fit the system](docs/design/fit-the-system.md), [Contrast, not lines](docs/design/contrast-not-lines.md)).
- Security issues: privately, never in a public issue ([SECURITY.md](SECURITY.md#reporting-a-problem)).

<!-- weevils-docs:start -->
## Project docs (weevils protocol)

Where this project stands lives in `docs/project/`, short and dated. Read before working:
- `STATUS.md` first, always: where it stands, what is next, the traps.
- `THREADS.md` to pick up work: what is open, who it waits on, weevils request ids (r12).
- `DECISIONS.md` before changing direction, architecture or a convention: settled choices and why. An active decision is not undone without the person: it is superseded.
- `PURPOSE.md` once: what it is for, for whom, its principles, what it will never be.
- `LOG.md` to know what landed since a date.

When real work lands (merged, deployed, or a decision settled), before you stop: one dated line in `LOG.md`, its thread opened, updated or closed in `THREADS.md`, a decision in `DECISIONS.md`, and `STATUS.md` rewritten if where it stands changed; in the same commit or right after. Nothing for questions, exploration or unfinished work (a thread note at most). The rules: [the protocol](https://github.com/Sc4rville/weevils/blob/main/docs/project-docs.md). With weevils, `weevils docs` does all of this.
<!-- weevils-docs:end -->

## Setup

```sh
npm install
npm run dev     # the app on http://127.0.0.1:4178 with hot reload, /api proxied to a weevils server on :4179
```

The app needs a running server. To run a throwaway one next to a real install (its own home, tmux server and ports,
no weevboss), build the app and start it:

```sh
npm run build
scripts/test-copy.sh up mytest 4410     # in its own Docker container: own HOME, data, ports and tmux server
scripts/test-copy.sh link mytest        # its login link
scripts/test-copy.sh tmux mytest ls     # tmux inside the copy only
scripts/test-copy.sh down mytest
```

Never start a test copy by hand next to a real install, and never run `tmux -L weevils kill-server`: with a
`TMUX_TMPDIR` that doesn't exist yet, tmux falls back to the real server and closes every live agent session (it
happened twice on 2026-11-14). The launcher needs Docker and refuses to start without it; on a real install the tmux
guard (`server/tmux-guard`, installed as `~/.local/bin/tmux`) refuses such a command anyway.

`scripts/fresh.sh up` runs a complete blank install in a Docker container instead (what a newcomer sees).

## Before a pull request

```sh
npm run check   # typecheck (app + server), i18n check, shell syntax, tests
```

If you touch `install.sh` or `server/install.sh`, also run the installer end to end in blank Ubuntu containers
(needs Docker, takes a while): `test/docker/run.sh`. The shell scripts run on a Mac too, under its bash 3.2 and BSD
tools: `test/macos/run.sh` checks that without a Mac, in a Docker container that stands in for one, and
`docs/ci/macos.yml` is an optional GitHub Actions workflow for a real Mac.

Tests never touch your real `~/.config`, `~/.claude` or weevils data: they run with a temporary `HOME`. Check a live
behaviour (a session cut mid-work, a notification) on the throwaway server above, never on the instance someone uses
every day. If a test session has to run on a real instance anyway, start its brief with `[test]`: it shows in the app
but never notifies and never posts in weevboss's thread. A live weevils also refuses anything that speaks to weevboss
as the user (a message, live voice, a For you tap) unless it comes from a browser signed in with the access code: a
script, `curl` or an automated browser on the same machine gets a 403, even though loopback is trusted for the rest.
Agents and the `weevils` command still write there, signed with their name. Live voice and weevboss tests run on
`scripts/test-copy.sh`, which lets the copy's own scripts in (`WEEVILS_ALLOW_LOCAL_VOICE=1`). The one test
that talks to a live server is opt-in: `WEEVILS_LIVE_TEST=1 npx vitest run test/live`.

## Layout

- `server/`: the server (Node 22, TypeScript run directly, almost no dependency). It reads the Claude Code / Codex
  transcripts, receives the Claude Code hooks, drives the `wv-*` tmux sessions, and serves the app and the API.
- `src/`: the app (React, Vite, Motion). `shared/`: types and helpers used by both.
- `install.sh` (the installer), `server/install.sh` (commands, hooks, service), `server/wv` (the `wv` command).
- `test/docker/`, `test/macos/`: installer tests (Linux, macOS). `scripts/fresh.sh`: a blank install in Docker.

## Product or personal

This repository is public, and what lands on `next` ships to every install with the next version. So every change
answers one question first: is this for everyone, or is it mine?

- **Product** (here, on `next`): features, UI, behaviour, conventions, prompts, docs. What the owner asks for is
  product unless it names something of theirs: build it for every weevils user, generic, with a default that works on
  a blank install.
- **Personal** (never here): names of people, agents and private projects; domains, addresses, home folders, host
  names, machines and providers' accounts; e-mail addresses; keys, tokens and access codes; the content of one's feed,
  memory, reports and automations. It lives in that person's config, outside the repository: `~/.config/weevils/env`
  (settings, `WEEVILS_*`), `~/.local/share/weevils/` (data, memory, what they reviewed for their own feed), or a
  private repository of theirs.
- **A feature that needs a personal value gets a setting** with a sane default (an environment variable, a file in
  the data folder): never a constant in the code, never a feature that only works on one machine. Removing or hiding
  the feature is not the fix.
- **Examples and fixtures are neutral**: `/home/user`, `user@example.com`, `alex`, `shop-app`, `203.0.113.7`. Commit
  messages and pull request texts are public too: no first name, no private project name, no quote that carries one.
- **Commits carry a GitHub noreply e-mail**, never a personal address (`scripts/install-hooks.sh` sets it).

The guard enforces it in two places:

- `npm run check` runs `scripts/check-public.mjs` over the tracked files: real home folders, real-looking mailboxes,
  private keys, files that only belong on a machine, and the traces of the machine it runs on (its home folder, host
  name and public addresses). The publish gate runs the same check before an install gets a commit.
- `scripts/install-hooks.sh`, once per clone, installs a pre-push hook that checks every push to the public
  repository: built on the public history, the same rules on what the push adds (lines and commit messages), the
  owner's own markers, noreply identities, and gitleaks for secrets when it is installed (commits written before the
  guard existed, `enforcedSince`, are spared those two rules only). The owner's markers (names,
  domains, private projects) are one regular expression per line in `~/.config/weevils/public-guard.txt`: they stay
  out of the repository, like what they name. `node scripts/check-public.mjs --audit` lists where they already are.

Never push around the guard (`--no-verify`). A deliberate fake carries `public-guard:allow` on its line with the
reason (`gitleaks:allow` for a fake secret); a new neutral example or an accepted exception goes in
`scripts/public-guard.json`.

**From private to public.** Work that is not ready, or not for everyone, stays in a private repository (automations
push their `auto/*` branches there). To publish a piece of it: branch from the public `next`, bring the commits over
(cherry-pick; never a merge of a private history), run `npm run check`, push that branch to the public repository and
merge it onto `next` (a pull request there for an outside contributor). Nothing reaches public `next` any other way,
nothing is ever force-pushed, and `main` only ever moves by `npm run ship`.

## Rules of the house

Session controls, delivery and activity must follow the [shared product contract](docs/product/session-contract.md), for both agents and a fresh profile.

All shared improvements also follow the [canonical release workflow](docs/release-workflow.md): implement, test,
commit and push in `Sc4rville/weevils`; integrate approved workers' contributions into `next` (never `main`, which only
moves when the author ships a version).
Keep personal configuration and secrets outside source. RC2 is an immutable historical snapshot, not today's product.
Generate release candidates from a canonical source SHA with `scripts/release.py`; do not maintain a separate OSS
feature copy. Always distinguish canonical, candidate, tested and running revisions. No publication is implied.

- **Every user-facing string goes through a catalog**, English and French side by side with the same keys:
  `src/i18n/<area>.ts` for the app, `server/i18n/<area>.ts` for the server. `npm run i18n:check` catches hard-coded
  strings. To add a language, add it to `Lang`, `LANGS` and `LANG_NAMES` in `shared/i18n.ts`, then a block in every
  catalog; the shell scripts and weevboss's prompt (`server/orchestrator.<lang>.md`) have their own strings.
- **The look**: flat colour bands, bold type, sharp corners, no shadows, no permanent help text. A UI change is built
  from the pieces already there, on their columns and their scale, with no chrome and no look of its own
  ([Fit the system](docs/design/fit-the-system.md)); it stands out by contrast, never by a line
  ([Contrast, not lines](docs/design/contrast-not-lines.md)).
- **Nobody types what weevils can get.** Before a field asks for anything (a key, a token, a code, an address), in
  this order: take it where it already is on the machine (`server/key-sources.ts`); a sign-in by one link when the
  provider has one (`weevils setup github`, `weevils setup npm`), with weevils saying when it is done; and only then a
  masked field, always with the link to the exact page that creates the thing next to it (`shared/key-sources.ts`) and
  a paste button. Never a command, never "go to your settings". A new provider gets its line in that catalog.
- **Small commits**, `type(scope): what and why` (`fix(install): …`, `feat(app): …`). Many existing commit messages
  and code comments are in French; new ones can be in English.
- No new runtime dependency without a good reason.

## Security

Anyone who can reach the server with the access code can type into your agents, which is shell access on the
machine. Please report security issues privately, as [SECURITY.md](SECURITY.md#reporting-a-problem) explains, rather
than in a public issue.
