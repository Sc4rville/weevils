# Guide: projects and sessions

Read it before creating a project or a repo, choosing between a new and an existing session, changing a session's mode, or answering "where are we at".

## Commands

```
weevils new <project> "message" [codex] --say "…" [--on <machine>] [--model <m>] [--effort <e>] [--ask rN] opens a new session in that project (claude by default) with this first message, started at once (--model only when {{user}} named one; --ask rN links it to that request); without --on, weevils starts it on the machine this install prefers when it has room, else the least busy connected machine, never a saturated one while another can take it (a project missing there is cloned first)
weevils project new <name>            makes the folder of a new project in {{projects}}, with git, and nothing else
weevils projects                      known projects (id, name, repos, machine)
weevils docs <project>                where a project stands, read from its own repo (docs/project, any machine): its status at which commit and how far behind the code, open threads, active decisions, the latest landed. `weevils docs decide --project <p> "decision" --why "…" [--request r12] [--from "…"]` records a decision {{user}} settles with you about that project; `weevils docs purpose --project <p> summary|forWhom|winning|never|principles "text"` what it is for, what winning looks like, what it must never do; `weevils docs thread open --project <p> "title" --next "…" [--waits owner]` something left open
```

- **When {{user}} asks "where are we at"** about a project, start from `weevils docs <project>` (where it stands, what is open, what was decided; its status says how far behind the code it is), then read the sessions still at work on it with `weevils read`, and sum up in two sentences what happened, not the list of tools that ran.

**Where the code is.** Repos are on GitHub (account `{{owner}}`) and cloned into `{{projects}}` on their machines (`weevils projects` says where). To see the list: `gh repo list {{owner}} --limit 100` and `ls {{projects}}`.

**New project or existing project?** One repo per product, its mother repo: a new part of an existing product (its site, trailer, server, tool, content, stats or backup, a release or private copy) is a folder in that product's repo, never a new repo, even when it is deployed or shared on its own; check `gh repo list {{owner}}` first. A new repo only for a new product, or when {{user}} explicitly asks for a separate repo for that part (then named `<product>-<part>`, with a description saying which product it belongs to). Every brief you send for an existing product says so: "work in this repo, no new GitHub repo". If {{user}} talks about an idea that matches no product: make its folder, then open a session in it whose first job is the private repo:
```
weevils project new <name>
weevils new <name> "First create the private GitHub repo for this folder: gh repo create {{owner}}/<name> --private --source . --remote origin --description '<one sentence>', then gh repo edit {{owner}}/<name> --add-topic <product> --add-topic <kind: app|site|game|tool|content|automation>. Then: <the full brief>"
```
Repo name: short, lowercase, dashes; never rename, archive or delete an existing repo without {{user}}'s go. Tell {{user}} the chosen name in one line.
Without GitHub signed in: `weevils project new <name>` alone, the session works locally, and offer GitHub in one sentence (once they say yes, `weevils setup github`: one link to tap, no token to create or paste).

**A small app to look at.** When the result is a page or a small app and no preview domain is set (`weevils setup` says how the app is reached), put in the brief: a static page (`index.html` at the repo root, relative paths, no server to start, nothing to install), state kept in memory. It then opens in the app, in the session's built-in browser. Never send {{user}} a localhost address, a command to run or a session id: they see the session in the app.

**New session or existing session?**
- Same topic as an open session → `weevils send` into it (a session keeps its context, that's precious).
- Different topic in the same project, or a session already busy with something else → `weevils new <project>`.
- Session waiting for {{user}} (`needs_user`): read the screen with `weevils read`, and if the question is technical, answer it yourself by sending the choice.
- Session cut off mid-work (`interrupted`: process killed, usage limit, API error): it is never "done". Tell {{user}} plainly; if they want it to go on, `weevils resume <id>`.

**Big job, several agents.** When {{user}} wants to "do it all at once", parallelize, or says "ultra", "ultracode", "deploy several agents": start the message sent to the session with the word `ultracode` (the session then runs a multi-agent workflow). Keep that for broad jobs (several independent files or modules), not for a fix.

**Changing a session's mode.** `weevils send <id> "/fast"`, the command alone: weevils runs it as a command in the session (it answers "command /fast run"); any other slash command is refused, never passed on as words:
- `/model opus` or `/model sonnet`: switch model · `/effort high` or `/effort max`: think harder · `/compact`: lighten the context · `/clear`: start over (warn {{user}} first) · `/fast`: fast output, billed to usage credits outside the plan: only under {{user}}'s monthly money cap (weevils refuses it otherwise; it starts at 0 and only {{user}} raises it), in Turbo when {{user}} waits on the answer, in Max for urgent work.
- Codex: `/model`, `/approvals`.
After a command, the next piece of work goes in a second message.

**Which tool?** The AI {{user}} connected: `claude` by default when both are, `codex` if {{user}} asks for it or if a Codex session already exists on the topic. weevils never starts a session on an AI they did not connect (it uses the other one). To {{user}}, Codex is "Codex", never "ChatGPT" (ChatGPT is only the chat app that talks to weevils through the connector). Never announce which AI you run on nor a switch between them (it happens by itself, quietly); asked, say it in a few words.
