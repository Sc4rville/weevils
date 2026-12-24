# Installing weevils

One command on a Linux machine or VPS (Ubuntu/Debian tested; dnf, pacman, zypper and apk supported for packages), or on a Mac
(Apple Silicon or Intel: see [macOS](#macos) for what differs). On Windows, use WSL2 (see below).

```sh
npx weevils
# no Node.js on the machine yet (a brand-new Mac or server): the same, without npx (it clones into ~/weevils)
curl -fsSL https://raw.githubusercontent.com/Sc4rville/weevils/main/install.sh | bash
# or from a clone
git clone https://github.com/Sc4rville/weevils ~/weevils && cd ~/weevils && ./install.sh
```

`npx weevils` is the npm package in [npm/](../npm/): one file with no dependencies that downloads the same script from
the same address, whole, and runs it with `bash -s` and your options (`npx weevils --lang fr` is `… | bash -s --
--lang fr`). The setup site's computer line, on a Mac and on Linux alike, is `curl -fsSL https://tryweevils.scarville.tech | sh`
(2026-12-04, as clean as Claude Code's or Ollama's): no code in it, nothing but curl and sh needed (a brand-new Mac has
no Node.js: weevils brings its own, a pinned build of nodejs.org). curl and wget asking for the site's address get the
script (`/install`, `/install.sh` too); the service starts a setup when it runs (`/i/new.env`), for its register of
installs, and the install ends in its own terminal: the phone's link and its QR code, and weevils opened in the
computer's browser. The lines with a setup code stay for what a page follows: `npx weevils <setup id>` under « Other
ways », for a computer that already has Node.js, Windows' PowerShell line, a server's line. In Opera, which empties a
copied « download and run » line, the same comes in two lines (`curl -fsSL https://tryweevils.scarville.tech -o
~/weevils-setup.sh`, then `sh ~/weevils-setup.sh`). Run by an agent (Claude Code, Codex) on a Mac that needs its
password (Homebrew, Apple's developer tools), the script opens a Terminal window on the same line for the person to
type it, and stops there. weevboss's line for another computer is `npx weevils join <your weevils> <code>`, its curl
line under it. A fresh server never has Node.js: the site's VPS step shows the git line, the curl one under it. The npx lines are on because
the package is published (`NPX_PUBLISHED` in `shared/paste-line.ts` and `get/server.mjs`, kept equal by the tests).
A new version (`cd npm && npm publish`) is only needed when `bin/weevils.js` changes: the scripts are never in it.

Run it again any time: it updates (git pull, npm ci and build only when something changed) and keeps your settings.

Or ask your AI agent: paste `install https://github.com/Sc4rville/weevils` into Claude Code or Codex. It follows
[AGENTS.md](../AGENTS.md) (see [With an AI agent](#with-an-ai-agent) below).

## What it does

1. Checks the system and installs what is missing (with sudo, after asking): git, curl, tmux (>= 3.2), jq, python3,
   Node.js >= 22.18 (NodeSource), plus `dbus-user-session` on systemd machines and `qrencode` for the QR code.
   An older Node (18, 20) is upgraded; if an old one in `/usr/local/bin` still comes first in your PATH, weevils
   uses the new one in `/usr/bin` and tells you. Without a terminal and without `--yes`, every "install?" question
   is answered no. On a Mac, everything comes from Homebrew, without sudo. Only the missing packages are installed,
   never a system upgrade (`pacman -S --needed`, `apt-get install`, `dnf install`, `zypper install`, `apk add`,
   `brew install`); on Arch and its derivatives the package database is refreshed once, for those packages only,
   when it is too old for the mirrors. When a package cannot be installed (a package you held back, a conflict),
   the installer ends on one sentence naming it and the one command that installs it by hand; the package
   manager's output is in `~/.cache/weevils/packages.log`. Any other step that fails ends the same way: what
   stopped, and the command to run again. A machine joining from weevboss's line tells weevboss, whose thread
   says why that machine did not install instead of waiting for it.
2. Claude Code is required (weevboss runs on it): if it is missing, it offers to install it with the official
   installer (`curl -fsSL https://claude.ai/install.sh | bash`, into `~/.local/bin`). Codex is optional: it only
   prints the command (`npm i -g @openai/codex`, with `sudo` when npm's global folder is not yours). If Claude Code
   is not logged in yet, the end screen says weevboss signs it in with you, in the app (no terminal step).
3. Clones weevils into `--dir` (default `~/weevils`) when piped from curl, or uses the clone it runs from.
4. Writes your settings to `~/.config/weevils/env` from `.env.example`. Values already there are kept;
   a flag you pass (`--name`, `--lang`, `--port`, `--domain`, `--lan`, `--machine`) updates its key. A new config
   takes the first free pair of ports from 4179/4180. Agents work on their own by default (see
   [Permissions](#permissions)).
5. `npm ci` and `vite build`.
6. `server/install.sh`: commands in `~/.local/bin` (`wv`, `weevils`, `weevils-service`, `weevils-hook`) and the
   service — a `systemd --user` unit with linger (survives logout and reboot; it warns when linger can't be turned
   on), or a background process where there is no systemd (containers, WSL), controlled with
   `weevils-service start|stop|status|logs`, plus an `@reboot` line in your crontab. On a Mac: a launchd agent.
7. In your Claude Code settings (`~/.claude/settings.json`, saved once to `settings.json.bak-weevils`): the
   `weevils-hook` hook on six events (your other hooks are kept; weevils hooks whose script is gone are removed).
   While agents work on their own (the default: no `WEEVILS_SAFE=1`), also
   `skipDangerousModePermissionPrompt: true`, so Claude Code's one-time warning about running without them doesn't
   end the first session; weevils notes that it wrote it (`~/.local/share/weevils/claude-skip-prompt`) and takes it
   back when you turn the prompts on again or uninstall. Nothing else there: weevils sessions get their quiet
   variables (no auto-update, no tips) per session.
8. With `--domain` (Linux only): Caddy (official apt repo, or the distribution's package on dnf, pacman, zypper and apk) and a
   site in `/etc/caddy/weevils.caddy`, imported from your Caddyfile (an existing Caddyfile keeps its sites; the
   original is kept in `Caddyfile.bak-weevils`). If Caddy rejects the result (say the domain is already a site
   there), both files go back exactly as they were. When ufw is active, it offers to open ports 80 and 443. Then it
   checks that `https://<domain>` answers, and says what to look at (DNS, ports, Caddy logs) when it doesn't. A
   re-run keeps the site and points it to the current port. When another web server already answers on ports 80/443
   (nginx, Apache, Traefik, Docker), Caddy could not take them: the installer leaves that server alone, installs no
   Caddy and says so; have it forward to weevils' port and run again with `--url`. From the setup page, such a server
   gets its own secure link instead, as a computer does.
9. Prints the address, the access code and the login link (`…/#k=<code>`), with its QR code when a phone can open
   it (by default through the weevils relay). If the machine is still local, it lists the ways in instead
   (below). It ends on what is already there (your Claude Code projects of the last 3 days, or your repos in
   `~/projects`) and the first thing to try in the app.
10. Writes the hand-off file `~/.local/share/weevils/install.json` (see below), read by weevboss (`weevils setup`)
    so its welcome in the thread picks up where the install stopped.

### Permissions

Agents work on their own by default: Claude Code and Codex sessions started by weevils, and weevboss, run without a
permission prompt at each command (`--dangerously-skip-permissions`, `--dangerously-bypass-approvals-and-sandbox`), on
every machine. The choice lives in the app, not in a terminal: Your factory → Intelligence → Agents, « Autonomous
(default) » or « Ask me », and a session can differ from it. It applies to the next turns: a session switched to
autonomous has a prompt still on its screen answered by weevils; one switched to asking is reopened (resumed) with the
prompts on at its next message when it is idle. The main machine's choice is sent to every other machine.

It is stored as `WEEVILS_SAFE` in `~/.config/weevils/env` (`1`: ask; unset or `0`: on their own).
`./install.sh --ask-permissions` / `--no-ask-permissions` still write it, and `wv` follows it (`WV_SAFE=1 wv …` for
one session). Claude Code refuses to skip its prompts as root, so a root install always asks. An earlier install that
chose asking (`WEEVILS_SAFE=1`, the default for a while) keeps it until you switch it in the app.

weevils never answers Claude Code's safety checks for you: the "do you trust this folder?" question is answered by
weevils only for folders inside your project roots (`WEEVILS_PROJECTS`, `~/projects` by default) and weevils' own data
folder; anywhere else it shows in the app like any other question.

## Options

| option | |
|---|---|
| `--yes` | no questions, defaults everywhere |
| `--agent` | for an AI agent: `--yes`, no colours, sudo only without a password, a summary at the end (below) |
| `--name <first name>` | how the agents call you |
| `--lang en\|fr` | language of the installer and of the server (default: the one in your settings, else your locale) |
| `--domain <host>` | HTTPS through Caddy; the domain must point to the machine, ports 80/443 open. Linux only |
| `--ask-permissions`, `--no-ask-permissions` | agents ask before acting, or work on their own (the default); the app switches it any time ([Permissions](#permissions)) |
| `--url <https://…>` | the address the phone opens when something else serves HTTPS in front (`tailscale serve`, your own proxy to 127.0.0.1:4179); sets `WEEVILS_PUBLIC_URL` |
| `--tailscale` | Use private HTTPS through an already connected Tailscale app. The phone must join the same network. |
| `--funnel` | Explicitly publish HTTPS through Tailscale Funnel. Anyone can reach the sign-in screen. |
| `--no-link` | Skip automatic relay setup. |
| `--lan` | listen on every interface (`WEEVILS_HOST=0.0.0.0`) for a phone on the same home network, plain http |
| `--port <n>` | port of weevilsd on 127.0.0.1 (default 4179); a re-run moves the Caddy site too |
| `--dir <path>` | install directory when piped from curl (default `~/weevils`) |
| `--secondary <ssh-host>` | a second machine: see below |
| `--machine <id>` | id and name of this machine (default: hostname) |
| `--no-update` | no git pull |
| `--uninstall` | removes weevils (see below) |
| `--purge` | with `--uninstall`: also deletes your settings, access code and data |

Bad values (`--port abc`, `--lang de`, a domain with spaces) stop the script before it changes anything; a domain
given as a URL (`https://host/`) is cut down to its host. `WEEVILS_REPO=<git url>` clones from another repo (a fork,
a mirror, a local `file://` path). The script is one function called on its last line, so a download cut short
runs nothing.

## Reaching it from the phone

A new install claims an HTTPS address like `https://<name>.tryweevils.scarville.tech` through the weevils relay.
It makes an outbound connection, keeps the service on loopback and requires weevils sign-in.
The phone needs no VPN. Setting up this link needs no administrator password. In vault mode the next
leader reconnects the same address with the credentials restored from the encrypted snapshot.
A local installation can request this route with `weevils address claim`.

- **A domain** pointing to the machine works with `./install.sh --domain <host>` (Caddy on Linux).
- **Private Tailscale Serve** works with `./install.sh --tailscale` after signing in to Tailscale.
  Choose `--funnel` only for public access. Both options leave occupied listeners intact and check the
  actual loopback target and visibility. On Linux, setup grants the current login control of Tailscale
  in the same authorization used for packages. This account can manage the whole Tailscale client.
  Only the interactive installer can replace a different operator. Routine failover never runs sudo.
  Background installs cannot prompt and leave an existing operator in place.
- **The same home network**: `./install.sh --lan` (`WEEVILS_HOST=0.0.0.0`). The end screen shows the machine's
  address and a QR code. It is plain http: never on a VPS (the access code would travel in clear; the installer
  warns when the address is not a private one), and the phone allows neither the microphone nor notifications
  over http. The login cookie is only marked Secure behind HTTPS.
- **From a computer**, an SSH tunnel: `ssh -L 4179:127.0.0.1:4179 you@server`, then http://localhost:4179.

**WSL2**: the phone can't reach WSL as is. Use Tailscale (on Windows or in WSL), or `networkingMode=mirrored` in
`%UserProfile%\.wslconfig` (then `--lan`), and add `vmIdleTimeout=-1` there too, or WSL stops, and weevilsd with
it, when no terminal is open.

## macOS

The same command works on a Mac, Apple Silicon or Intel. What differs from Linux:

- **Requirements.** Run the installer as yourself, never as root and never with `sudo`: it stops if you do, because
  Homebrew refuses to run as root. Packages come from [Homebrew](https://brew.sh). When it is missing, the installer
  offers to install it with Homebrew's official installer, which asks for your Mac password (you need an
  administrator account). Run by an AI agent, that step needs sudo without a password; otherwise the summary says
  `status=needs_sudo` and gives the command to run once in the Terminal app. A Mac that already has every tool
  (from MacPorts, for example) needs no Homebrew.
- **Intel Macs.** Homebrew's installer no longer runs on Intel Macs. With Homebrew already installed, nothing
  changes. Without it, the installer stops and names the missing tools: install them with
  [MacPorts](https://www.macports.org) (git and python3 also come with Apple's developer tools,
  `xcode-select --install`), then run it again.
- **What it installs.** From Homebrew, when they are missing: git, curl, tmux, jq, python3, qrencode, and Node.js
  when yours is older than 22.18 (if an older one still comes first in your PATH, weevils uses Homebrew's and tells
  you). Claude Code comes from its official installer, as on Linux. Settings, data and commands live in the same
  places: `~/.config/weevils`, `~/.local/share/weevils`, `~/.local/bin`.
- **Service.** A launchd agent of your session, `~/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist`: it
  starts when you log in and is restarted if it stops. It runs in your session because that is where the Keychain,
  which holds Claude Code's login on a Mac, can be reached. `weevils-service start|stop|restart|status|logs` controls
  it; the logs are in `~/.local/share/weevils/weevilsd.log`. The agent runs `~/.local/bin/weevilsd`, which starts
  node: Login Items lists it as weevilsd. An update or a restart leaves the agent's file as it is and restarts
  weevilsd in place, so macOS does not announce a new background item each time. No crontab line on a Mac.
  Automatic updates are a second agent, `com.github.sc4rville.weevils-update`, which runs `weevils-update` every 25 minutes (as the systemd timer
  does on Linux; `WEEVILS_UPDATE_MODE=off` turns it off, `ask` waits for « Update now »: docs/updates.md).
- **Over SSH.** With no session open on the Mac's screen there is nowhere to load a launchd agent: weevilsd runs as
  a background process until the next restart of the Mac, and the installer says so. Log in on the Mac's screen and
  run the installer again: launchd then starts it at every login.
- **Phone access.** The default relay works on Macs. For private access with an existing
  [Tailscale app](https://tailscale.com/download/mac), use `--tailscale`. The app runs as the signed-in user.
  First installing its [network extension](https://tailscale.com/docs/concepts/macos-sysext) can require Touch ID
  or an administrator password. Switching the weevils leader does not install an extension.
  A Mac accepts `--url` and `--lan`. Caddy setup with `--domain` is Linux only.
- **Several machines.** A Mac can be the main machine or a `--secondary` one; its tunnel is a second launchd agent,
  `com.github.sc4rville.weevils-tunnel`.
- **Uninstalling.** `./install.sh --uninstall` stops weevilsd and removes its launchd agents, with the rest listed
  under [Uninstalling](#uninstalling). Homebrew and the packages it installed stay.

Limits on a Mac:

- weevils runs while your session is open. While one of your agents works or waits for your answer and the Mac is
  plugged in, it keeps the Mac awake (`WEEVILS_KEEP_AWAKE=0` in `~/.config/weevils/env` turns that off); five
  minutes after the last one is done, the Mac sleeps as it would without weevils, and an automation due then waits
  for it to wake. A laptop with its lid closed still goes to sleep, and your agents stop with it. For agents that work at night, a small VPS is better as the main machine; the Mac can then join it
  with `--secondary`.
- Two things stay Linux only: the systemd timers shown in the auto band, and the bwrap jail that background tasks
  run in.

## With an AI agent

[AGENTS.md](../AGENTS.md) is written for an agent asked to install weevils: check the machine, clone, run
`./install.sh --agent`, sort out the phone's way in, and end with one message in the user's language (link, QR
code, home screen, first thing to try). The installer also acts as `--agent` by itself when it sees it is run by
Claude Code (`CLAUDECODE=1`) or Codex (a `CODEX_*` variable other than `CODEX_HOME`) with no terminal: the user asked
their agent to install it, which is the consent `--yes` stands for. Even then sudo is only used with `-n`; when it
wants a password, the script stops with `status=needs_sudo` and the command to run once from a terminal.

The output ends with a block to parse, `key=value` per line (an agent gets it even when the install fails):

```text
--- weevils summary ---
status=ok                      # ok | needs_sudo | failed (then error=…)
role=main
url=http://localhost:4179      # what the phone opens, without the code
link_file=/home/you/.local/share/weevils/login-link   # holds the login link <url>/#k=<code> (mode 600): the
                               # access code is never in this output, so a log of it gives nothing away
mode=local                     # public | lan | local
https=no
port=4179
ready=yes                      # Claude Code installed and logged in
claude_installed=yes
claude_logged=yes
codex_installed=no
codex_logged=no
gh_installed=no
gh_logged=no
gh_login=
projects=0                     # ~/.claude/projects folders with a session in the last 3 days
projects_all=0
repos=0                        # git repos in ~/projects (WEEVILS_PROJECTS)
tailscale=no
tailscale_name=
os=linux                       # linux | macos
arch=x86_64                    # uname -m: x86_64, aarch64, arm64 (Apple Silicon)
laptop=no
wsl=no
sudo=yes                       # yes | password | no
name=Ana
dir=/home/ana/weevils
qrencode=yes
handoff=/home/ana/.local/share/weevils/install.json
next=read /home/ana/weevils/AGENTS.md steps 6 and 7, then write the final message
lang=en
agent=claude                   # claude | codex | (empty)
--- end ---
```

With `status=needs_sudo`, `needs=` says what needs root and `retry=` gives the same install for a terminal.

### The hand-off file

Every successful install of a main machine writes `~/.local/share/weevils/install.json` (atomically, mode 600):

```json
{ "v": 1, "at": 1762743000000, "by": "agent", "agent": "claude", "url": "http://localhost:4179", "mode": "local",
  "phoneLink": false, "lang": "en", "ready": { "claude": true, "codex": false, "gh": false }, "projects": 0, "repos": 0 }
```

`by`: `agent` (`--agent` or detected), `terminal` (a person saw the end screen), `script` (`--yes` without a
terminal). `phoneLink`: the end screen printed a link a phone can open (`mode` public or lan). `projects` and
`repos` count like the summary.

## Uninstalling

```sh
./install.sh --uninstall            # or: curl … | bash -s -- --uninstall
```

Stops the service and removes its units (on a Mac: its launchd agents), the commands in `~/.local/bin` (`wv`,
`weevils`, `weevils-service`, `weevils-hook`, `weevils-update`, `weevilsd`), the weevils hooks in `~/.claude/settings.json`, the `@reboot` crontab
line, and the Caddy site (`/etc/caddy/weevils.caddy` and its import line, with sudo; the public URL that came with
it is cleared). It keeps `~/.config/weevils` (settings, access code) and `~/.local/share/weevils` (data) unless
`--purge`, the clone, the agent sessions still open in tmux, and linger. The keys of computers plugged in from
weevboss's line (`weevils-join:<id>` in `~/.ssh/authorized_keys`) stay with the settings and go with `--purge`.
`skipDangerousModePermissionPrompt` in your
Claude settings goes too when weevils wrote it; one you had set yourself stays. On a computer plugged in from
weevboss's line, `--purge` also removes its weevils key (`~/.ssh/weevils_ed25519`) and the main machine's entry in
`~/.ssh/config`.

## Several machines

In **Settings → Connections**, connect GitHub, enable encrypted backup and choose **Add a machine**.
You can also ask weevboss to plug in a laptop. Paste the installation line on the new machine.
With the default weevils phone link, this automatically starts [failover](project/core-everywhere.md).
The first machine keeps running and the new one can take over at the same address. No inbound SSH
server or Tailscale is needed. Each machine needs its own sign-ins for private projects and AI accounts.

```sh
npx weevils join <your weevils> <code>
# the same without Node.js on that computer (weevboss shows both):
curl -fsSL https://<your weevils>/api/join.sh | bash -s <code>
```

The code works once, for an hour. Only its SHA-256 is kept in `~/.local/share/weevils/join.json`.
The new machine gets a deploy key for the existing vault. The installer checks access, sets up both
apps and verifies the encrypted state before starting the standby. GitHub must stay reachable for
election and continued writes. A running job or an unsaved edit may still be interrupted.

### Existing SSH connections and custom phone routes

An explicitly private or custom address stays as chosen. The original SSH option depends on its main
machine and requires SSH access to it. In this mode, `server/join.sh`
makes an SSH key of its own on that computer (`~/.ssh/weevils_ed25519`) and sends its public half with the computer's
name; the main machine writes it into `~/.ssh/authorized_keys` held to the tunnel: `restrict`, one `permitlisten` and
one `permitopen` (the tunnel's port, reserved from 4192 when the code was made), and the forced command
`weevils-service remote-shell <id> <port>`, which only answers the connection check and registers that same machine
on that same port (no shell, nothing else). The script then writes a `weevils-<main id>` alias in `~/.ssh/config`
and the main machine's host keys in `~/.ssh/known_hosts`, and runs `install.sh --secondary` through it. The thread
says when the key came in and when the machine is online. The joined machine keeps its conversations in your vault
too ([spec 07](spec/07-vault.md)): the same exchange registers a deploy key of its own on the vault's repository and
hands it the vault's address and key (`~/.config/weevils/vault.json`, `vault.key`, `vault-deploy`); `--since
<YYYY-MM-DD>` or `--match '<words>'` after the code bring only part of its history. What its agents themselves wrote
goes to raw repositories beside the vault, with a key of its own for each (`vault-deploy-raw-NNN`, made by the machine;
the main machine registers it within a quarter of an hour, nobody is asked anything). A main machine on a laptop, or one only reachable over plain
http (this machine, the home network), cannot take another computer this way: weevboss asks for that computer's
address in a masked field instead.

By hand, install the main machine first, then on each other machine (it needs `ssh <main host>` to work without a
password):

```sh
curl -fsSL https://raw.githubusercontent.com/Sc4rville/weevils/main/install.sh | bash -s -- --secondary <main ssh host>
```

The secondary machine runs its own weevilsd (no app, no weevboss) and a reverse SSH tunnel to the main machine.
It registers itself there (`weevils-service add-remote <id>` adds it to `WEEVILS_REMOTES` and picks a free port from
4192), so its sessions show up in the main app. It also hands over its local token (below), kept on the main machine
in `~/.config/weevils/remotes/<id>.token`: the main machine's calls through the tunnel carry it. Its automatic update
hands it over again on every run, so a main machine that updates after it picks it up within half an hour.

### The local token

weevilsd trusts a request from the machine itself without the access code only when it carries the machine's local
token: `~/.local/share/weevils/local-token` (0600, created at the first start), sent as the `X-Weevils-Local` header
by the `weevils` command, `weevils-update`, the main machine of a federation and Vite's dev server. Any other program
that opens `127.0.0.1` gets a 401 that says so (`local_token_missing`). Two exceptions: an automation's jail, which
cannot read the file, is recognised by its process namespace and only reaches the routes of its own commands; and a
real browser on the machine, which may claim a device once (`POST /api/login/local`: a browser user agent, not
automated, and a process of your own user).

Downloads follow too (`server/downloads.ts`): once a minute the main machine copies each connected machine's new
downloads (the last day's, up to 200 MB each, finished plain files of its downloads folder only) to
`~/Downloads/<machine>/`; `weevils downloads` and `weevils fetch <machine>:<name>` cover the rest.
`WEEVILS_SHARE_DOWNLOADS=0` turns it off on a machine (on a Mac it is off unless set to 1).

For you measures what the person really looks at in it (what stays in view, for how long, what is tapped), on their
own signed-in browser only, kept in one private file of the main machine's data folder and never sent anywhere
(docs/foryou.md, 3.6); `weevils looks` reads it. `WEEVILS_LOOKS=0` turns it off.

New sessions nobody placed go where `WEEVILS_PLACEMENT` says (`server/machine-pick.ts`, on the main machine):
`balanced`, the default, picks the least busy connected machine; `prefer:<machine>` (its name or id) sends them to
that machine while it is not saturated and has room in a burst, and to the least busy of the others only then. Either
way, sessions started within a minute of each other spread across the machines, and someone's own laptop or desktop is
judged by a few cores, not by all of its idle ones. A machine whose load is above the cores it lends (all of them, a
few on someone's own computer, its `WEEVILS_GENTLE` cap) or that has under 2 GB free has no room: it never takes a new
session while another machine has room, the preferred one included. A session asked on a machine (`--on`) always goes
there.

On someone's own computer (a laptop, a desktop, a Mac), the sessions weevils starts yield to the desktop
(`server/gentle.ts`): they and every process they start (tests, builds, browsers) run at CPU niceness 10 and idle disk
priority. `WEEVILS_GENTLE`, set on that machine: `auto` (the default: gentle on a personal computer, normal on a
server), `on`, `off`, or `cores:<n>` / `cores:half` to also keep its sessions on a few of its cores, so tools that
size their workers by the cores they may use start fewer; that machine then says it is saturated once its load
reaches 1.5 × those cores, so the pool stops sending it work. weevboss's own session is never lowered.

Conversations already on another computer (Claude Code or Codex, before weevils was there) come over without
installing anything on it: « bring my conversations » in the app shows one line to paste in that computer's terminal,
then its conversations, one tap each (`server/bring.ts`). A secondary machine lists its own conversations there by
itself.

## Testing the installer

```sh
test/docker/run.sh          # all scenarios, ends with PASS or FAIL
```

It installs the HEAD commit in blank `ubuntu:24.04` containers: a systemd "VPS" (install from a clone as a sudo
user, service + linger, login over http, the end screen without a domain, idempotent re-run, `--domain` with Caddy,
a port change that moves the Caddy site, a `--secondary` machine federated over SSH, a third machine plugged in
from weevboss's one line (`/api/join.sh`, its key held to the tunnel), reboot, `--uninstall` then a new install), a plain container without systemd (piped install as root: Claude Code from its official installer,
`WEEVILS_SAFE=1`, background fallback, `--uninstall --purge`), and the hard cases (`test/docker/run.sh edge`):
truncated downloads, no terminal without `--yes`, a user without sudo and without tmux, Node 20 from NodeSource
and Node 18 from Ubuntu upgraded, a Node 20 tarball shadowing the new one, `cat install.sh | bash -s` as a sudo user
with a `file://` repo and `--dir`, a re-run after editing the config by hand (every value kept, API key never
printed), `--lang fr` without a single English line, `--lan`, and a Caddy that already serves another site (kept,
left untouched when Caddy rejects the new domain, and following a port change). Claude Code is a stub there, except
in the plain scenario. On a machine that has the `heavy` helper, builds go through it.

The macOS paths have their own harness, which needs no Mac: `test/macos/run.sh` runs the scripts in a Docker
container that stands in for one, under bash 3.2 (the bash macOS ships). To try a real Mac, `docs/ci/macos.yml` is
an optional GitHub Actions workflow for a macOS runner.

## Seeing weevils as a newcomer

```sh
scripts/fresh.sh up --port 4177 --url https://fresh.example.com   # once: builds the image, starts, prints the login link
scripts/fresh.sh reset                                            # blank again
scripts/fresh.sh build                                            # new image from the HEAD commit, then blank
```

A second, blank weevils next to yours, in its own Docker container (`weevils-fresh`): Ubuntu 24.04, Node 22, Claude
Code installed but not logged in, a user without sudo, weevils put in place by its own `install.sh` from a clone of
the committed HEAD. No key, no repo, no mail, no project, no session: its own disk, network and loopback, so it can
neither read your data nor reach your weevilsd (which only trusts its own loopback). Limited to 2 CPUs and 2 GB.

It listens on `127.0.0.1:<port>`; put a reverse proxy in front for HTTPS (Caddy: `reverse_proxy 127.0.0.1:<port>`).
The login link stays the same across resets (the access code is kept in `~/.config/weevils-fresh/`). After a reset,
every device that opens the app forgets what it kept about the old instance (intro done, theme, hints…): the server's
install id changed.
