# Purpose

<!-- weevils documentation protocol: what this project is for. Changes only when the person decides (record it in DECISIONS.md too). No code layout here: the code shows that. 60 lines at most. -->

## In one sentence

An app on your phone to watch and drive the Claude Code and Codex sessions running on your own machines, with
weevboss, an assistant at the top that reads them and passes work on, on the subscriptions you already have.

## For whom

People who run coding agents, technical or not, and want to follow them, answer them and start work from a phone,
on one machine or several (a laptop, a server), without paying for an API.

## Winning looks like

No date set by the owner yet. The goals they gave weevboss:
- Open source, with a public link anyone can test.
- Anyone goes from one public link to their own working weevboss, in about a minute.
- Radically simple to read: no terminal noise, short plain texts.
- Results arrive as living links (small private pages), and every repo has a clear place.
- Any agent resumes any project from its repo alone (this protocol).

## Never

- Never an API cost: weevils drives the official `claude` and `codex` commands the person is logged in to.
- Never sends files, code, conversations, keys or passwords anywhere; never opens a router port.
- Never updates itself to code weevils' release key did not sign.
- Never asks the person to type what the machine can get (a key, a token, a code, an address).
- Never a personal value in the public code: names, domains, machines and keys live in the person's config.
- Never jargon, ids or terminal noise in what the person reads.

## Principles

- The server is the source of truth; the phone is a window onto it.
- Security first: reaching the server with the access code is shell access to the machine.
- The look: flat full-width colour bands, bold type, sharp corners, no shadows, no permanent help text.
- One product, one repo; English and French side by side for every string.
- What reaches `main` ships to every install: each change answers "is this for everyone, or is it mine?"

## Where the rest lives

- [README.md](../../README.md): what it does, never does, how to remove it · [SECURITY.md](../../SECURITY.md)
- [vision.md](../vision.md): the look and the interaction · [plan.md](../plan.md): the original plan
- [CONTRIBUTING.md](../../CONTRIBUTING.md): setup, checks, product or personal · [changelog.md](../changelog.md)
- [spec/](../spec/README.md): conversations owned by the person (weevbook) · [adr/](../adr/): its decisions in full
