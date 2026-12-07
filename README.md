<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/logo-dark.webp">
    <img src="public/branding/weevboss.svg" width="88" alt="">
  </picture>
</p>

<h1 align="center">weevils</h1>

<p align="center"><b>Your own AI team, run from your phone.</b></p>

<p align="center">
  Talk to one agent, weevboss. It hands the work out to the AI you already pay for,<br>
  on every machine you own, and brings the results back to you.
</p>

<p align="center">
  <a href="https://tryweevils.scarville.tech">Website</a> ·
  <a href="#install">Install</a> ·
  <a href="docs/guide.md">Guide</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.webp">
  <img src="docs/media/hero-light.webp" alt="weevils on a laptop and a phone: weevboss splits a request into three jobs on three machines, and For you shows the first result with a picture">
</picture>

## Install

On the computer where your AI already works, a Mac or Linux:

```sh
curl -fsSL https://tryweevils.scarville.tech | sh
```

A few minutes later it shows a link and a QR code. Open it on your phone, add it to your home screen, and weevboss
sets up the rest with you in about a minute. Also: `npx weevils`, or paste `install https://github.com/Sc4rville/weevils`
into your AI agent (it follows [AGENTS.md](AGENTS.md)). Every option: [docs/install.md](docs/install.md).

## What it feels like

### Say it once

Write or say what you want. weevboss splits it into jobs, starts each one on the right machine with the right AI, and
keeps you posted in one calm thread. Tap any job to read along or step in.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/say-dark.webp">
  <img src="docs/media/say-light.webp" alt="weevboss's thread on a phone, next to the session it started: the checkout work, live">
</picture>

### Your whole team, at a glance

Every project and every agent, live, whichever machine it runs on. A green star while it works, a question mark when
it needs you, and the answer is one tap away.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/team-dark.webp">
  <img src="docs/media/team-light.webp" alt="The side bar with four projects and their agents, next to a session waiting for a yes or no">
</picture>

### Results come to you

Finished work lands in **For you**: what changed, a picture when there is one, and how far it was checked. Longer
write-ups become **Pages**. To think something through without stopping the work, open a **side talk** with
weevboss or with any session.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/foryou-dark.webp">
  <img src="docs/media/foryou-light.webp" alt="For you: a result with a phone screenshot of the shop, a question, and finished work from other projects">
</picture>

### Your conversations stay yours

Every conversation, from every machine, is kept encrypted in a private repository on your own GitHub. Pick any of
them up again on another machine, months later.

## How it works

```mermaid
flowchart TD
  you(["You, on your phone"]) -->|one message| boss["weevboss, your one agent"]
  boss --> laptop["Your laptop: a Claude session"]
  boss --> server["Your server: a ChatGPT session"]
  boss --> other["Any other machine of yours"]
  laptop --> foryou["For you: results, pages, questions"]
  server --> foryou
  other --> foryou
  foryou --> you
  boss -.-> vault[("Your GitHub: conversations, encrypted")]
```

weevils is a small service that runs on each of your machines. It drives the official coding agents you are already
signed in to (Claude Code and Codex today), so the work runs on your Claude and ChatGPT subscriptions, with no API
bill. Your phone reaches it with a private access code.

## Private by design

- **Self-hosted.** Your code, files and conversations stay on your machines and your own GitHub. Out of the box your
  phone reaches them through the weevils relay; your own domain or Tailscale keeps even that path yours.
- **Your subscriptions.** No API key needed, no per-token bill (voice dictation is the one paid extra, and optional).
- **You decide how much the agents do alone.** They work on their own by default; one switch in the app makes every
  agent ask you first.
- **Signed updates.** An install only moves to code signed by the weevils release key.
- **Easy to leave.** One command removes everything: `~/weevils/install.sh --uninstall --purge && rm -rf ~/weevils`.

What leaves your machine, how the phone link works and how to use your own domain instead: [SECURITY.md](SECURITY.md).

## Learn more

- [Guide](docs/guide.md): your first session, the `wv` command, voice, other agents, settings
- [Install](docs/install.md): options, macOS, several machines, uninstalling
- [Changelog](docs/changelog.md): what changed lately

## Contributing and license

Bug reports, fixes and translations are welcome: start with [CONTRIBUTING.md](CONTRIBUTING.md). Please report
security issues privately ([SECURITY.md](SECURITY.md#reporting-a-problem)). English and French throughout.
MIT license, see [LICENSE](LICENSE).
