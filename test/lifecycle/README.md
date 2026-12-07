# Lifecycle tests

What happens to a weevils after its first install: updates, an uninstall, a new install, and the Node.js it runs on.
Each script ends with machine-readable results (JSON) and a markdown table; every step is PASS, FAIL or BLOCKED
(no outcome within its time bound: stopped, the next step runs) with its duration. Nothing hangs, and the access code
and login link never reach the results or the logs (masked).

## `after-install.sh`

Run as the user, on a machine where weevils was **just** installed with the public line. It changes that install:
never run it on a machine someone uses. On a GitHub Mac, `test/macos/fresh-install.sh` calls it at its end; on Linux,
`linux-public-line.sh` runs it inside each container. Portable bash 3.2 and BSD tools, no Node.js needed.

| step | proves |
|---|---|
| `preflight` | the service answers before anything |
| `update-modified` | a tracked file changed by hand, then `weevils-update --now`: it ends in time, the service still answers, and the outcome reaches the person (For you). Left alone with only a line in `update.log` is a FAIL: the install would stay on its version for good, silently. Runs first, so a newer version, when one is out, is there to be missed |
| `update-untracked` | an untracked file does not stop an update; the file is kept |
| `update-clean` | nothing changed: up to date (or moves to the newest version) in time, the service answers on its port |
| `node-after-update` | the server runs on weevils' own Node.js (`~/.local/share/weevils/node/`) |
| `uninstall` | `install.sh --uninstall`: service, units (systemd, launchd, crontab), commands and hooks gone, port free, the person's Claude Code conversations untouched, settings and access code kept |
| `reinstall` | the same public line again (a fresh terminal's environment): `status=ok`, service back, the app answers |
| `node-after-reinstall` | weevils' own Node.js again |

Results: `$WVCI_OUT/lifecycle.json` (`{platform, arch, startedAt, endedAt, steps: [{id, title, result, seconds, detail}]}`),
`lifecycle.md`, `logs/`. Exit code 1 when a step failed (blocked steps alone: 0). Settings: see the script's header
(`WVLC_BASE`, `WVLC_STEPS`, the bounds in minutes).

## `linux-public-line.sh`

Blank Linux servers in Docker on this machine, a regular sudo user each, nothing of weevils' needs installed:
`ubuntu-release` (the real released line, `curl -fsSL https://tryweevils.scarville.tech | sh -s -- --no-link`),
`ubuntu-commit` and `debian-commit` (this commit, through a local setup service), `plain-commit` (no systemd, the line
pasted as root). Each: the line, the service, the app, its own Node.js, then `after-install.sh` inside. On commit
machines a newer version is published before, so the updates really move. Results in `<OUT>/linux.json` (one entry per
machine × step) and `linux.md`; containers, networks and images it made are always removed (`KEEP=1` keeps them), and
the whole run stops at `LIMIT_MIN` (60).

`get-local.mjs` is that local setup service (`get/server.mjs` serving HEAD as a signed snapshot, like
`test/macos/get-service.mjs`), with one more commit that puts its throwaway signing key in `get/release-key.pub`, so
installs accept its updates. `results.mjs` merges the machines' results (`results.test.ts`).

## What they cannot prove

- Real macOS permission pop-ups, Gatekeeper and quarantine: GitHub's Macs run with SIP off and broad grants.
- A person's own Claude Code login (Claude Code is a stub on Linux unless `STUB_CLAUDE=0`; nobody signs in).
- The released line's updates: they only move when a new version is released during the run, which the test does not
  control (commit machines cover the move with the local service).
- A real VPS's network, firewall, provider image or reboot (run `test/docker/run.sh systemd` for the reboot).
- The phone side: the relay address is not claimed (`--no-link`).
