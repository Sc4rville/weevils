# Using weevils

The everyday guide: what the install leaves on your machine, your first session, voice, other agents, settings and
the security habits worth having. Installing: [install.md](install.md). The full security notes:
[SECURITY.md](../SECURITY.md).

## What it does, what it never does

- **It does**: install in your home folder (`~/weevils`), run a small service on `127.0.0.1`, add its hooks to
  `~/.claude/settings.json`, and let your phone reach that service with a private access code. A new install with
  no domain of its own gets a stable public address through the weevils relay
  (`https://<name>.tryweevils.scarville.tech`), so your phone reaches it from anywhere: the machine then answers
  from the Internet, behind the access code (`--no-link` keeps it to itself; Tailscale later, privately).
- **It never** opens a port on your router (on a server with `--domain`, it opens 80 and 443 in an active ufw, after
  asking), and never updates itself to code that weevils' release key didn't sign. The install never asks for a
  password unless a system tool is missing, and then only for that one command.
- **Remove it**: `~/weevils/install.sh --uninstall --purge && rm -rf ~/weevils`.

## Your first session

1. Scan the QR code (or open the link) on your phone: you are signed in.
2. Add it to the home screen (iPhone: Share → Add to Home Screen; Android: ⋮ → Install app).
3. weevboss greets you at the top and sets you up in about a minute, one tap per step (your AI, your phone, your
   conversations). Then ask it anything: "what are my projects up to?"
4. Ask weevboss to start work, or start a session yourself on the machine, in one of your repos (they live in
   `~/projects` by default; change it with `WEEVILS_PROJECTS`):
   ```sh
   cd ~/projects/my-app && wv "fix the failing test"
   ```
   `wv` alone opens Claude Code, `wv codex` opens Codex, `wv ls` lists sessions, `wv a` attaches to one.
5. The session shows up under its project. Tap it to read along and reply.

Sessions opened in a plain terminal (without `wv`) are hidden: weevils can't write to them safely.

## Voice

- **Dictation** (the mic button): needs an OpenAI API key (`OPENAI_API_KEY`, paid per use) and HTTPS.
- **Spoken replies** (tap the logo to talk to weevboss): free with [edge-tts](https://github.com/rany2/edge-tts)
  (`pipx install edge-tts`), or nicer with Cartesia (`CARTESIA_API_KEY`).

With an OpenAI key, quick answers and spoken summaries also use OpenAI; without one they use your AI subscription.

## Other agents

Other agents (a bot, a web agent, a CI job) can write to weevboss and read its replies with an agent key made in the
app's settings; ChatGPT and Claude.ai go through the connector. How: [agents.md](agents.md). The older e-mail bridge
([email.md](email.md)) is deprecated and off by default.

## Settings

One file outside the repo, `~/.config/weevils/env`, created by the installer from
[`.env.example`](../.env.example), which explains every setting. After a change: `weevils-service restart` (for the
port or the domain, run `./install.sh` again).

## Security habits

- **The access code is shell access.** Anyone with it can type into your agents. It lives in
  `~/.config/weevils/secret`; keep it private.
- **Agents work on their own by default**: they never wait for you, and can run any command as you. In the app, Your
  factory > Intelligence > Agents > **Ask me** makes them ask first, on every machine: Claude Code's and Codex's
  permission prompts then reach your phone and you answer them there. A session can have its own choice, from its
  page. Claude Code refuses to skip its prompts as root, so a root install always asks. weevils never accepts Claude
  Code's safety checks for you; it answers "do you trust this folder?" only inside your project folders.
- **Use HTTPS** (`--domain`, or Tailscale with `--url`) for anything beyond your home network.
- **Programs on the machine need its local token**: weevils trusts a request from the machine itself without the
  code only when it carries `~/.local/share/weevils/local-token` (0600), which the `weevils` command, the updater and
  a second machine's tunnel send. Any other program that opens `127.0.0.1` is asked to sign in. If you put a proxy
  other than the installer's Caddy in front, it must send `X-Forwarded-For` (nginx:
  `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`).
- **Lost a phone?** `rm ~/.config/weevils/secret && weevils-service restart`: a new code is made and every device
  signed in with the old one is signed out. Sign in again with the new code (`cat ~/.config/weevils/secret`).
- The machine page shows a few facts about the machine (CPU, memory, disk). It looks up the hosting provider online
  only if you set `WEEVILS_DISCOVER=1`. The quota page reads your Claude Code / Codex login to show your usage.
