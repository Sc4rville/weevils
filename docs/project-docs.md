# The weevils documentation protocol

Any agent (Claude Code, Codex, any model, with or without weevils) should be able to pick up any project cold, from
the repo alone: what it is for, where it stands, what was decided and why, what is still open, what landed. People
should be able to read the same files on a phone. This page is the protocol: five short files per project, who writes
what and when, and how weevils carries it.

## The files

Each project keeps them in its own repo (its mother repo), in `docs/project/`:

| File | What it holds | Shape | Written by, when |
|---|---|---|---|
| `PURPOSE.md` | What it is for, for whom, what winning looks like (with a horizon), what it must **never** do, its principles | 60 lines at most, rarely changes | Only on the owner's word (a talk, weevboss, a request); the change is also a decision |
| `STATUS.md` | Where it stands now: health, now, in progress, next, watch out | **Rewritten**, never appended; 50 lines at most; a stamp line with date, author and commit | The agent that landed the work, when where the project stands changed |
| `THREADS.md` | Open threads: what waits on whom, the next step, the weevils request ids (`r12`) | One block per thread (`## T-4 · title`); 15 open at most; a closed thread leaves | Any agent, weevboss, talks: when work outlives a session or waits on someone |
| `DECISIONS.md` | Settled choices and **why**, what was set aside, where it was settled | Append-only, newest first (`## D-12 · YYYY-MM-DD · the decision in one line`); 7 lines each at most; superseded, never erased | Whoever settled it: the owner (talks, weevboss), an agent for a lasting technical choice |
| `LOG.md` | What landed, one dated line per outcome (not per commit), with request ids and the commit | Newest first, under month headings; past 150 lines the oldest month folds into one line | The agent that landed it |

And one entry point, the only part loaded every time: a marked block (`<!-- weevils-docs:start -->` …
`<!-- weevils-docs:end -->`) in `AGENTS.md` that says where the files are and the end-of-work rule. `AGENTS.md` is
read by Codex, Cursor, Copilot, Gemini CLI and most other agents; Claude Code reads it through `@AGENTS.md` in
`CLAUDE.md`. A repo whose `AGENTS.md` already serves another purpose (weevils' own is its installer's script) keeps
the block in `CONTRIBUTING.md` and points there.

### The formats

The parser reads only these tokens, never the labels around them, so a file in English or French, or edited by hand,
reads the same:

- a decision: `## D-<n> · <YYYY-MM-DD> · <title>`, then `- **Why:** …`, `- **Instead of:** …`, `- **From:** …`,
  `- **Status:** active` (or `active, replaces D-3`, or `superseded by D-14 (YYYY-MM-DD)`);
- a thread: `## T-<n> · <title>`, then `- **Waits on:** owner|agent|<who> · since <date>`, `- **Next:** …`,
  `- **Requests:** r12 r13`, `- **Updated:** <date>`; numbers are never given twice (closed ones are named in the log);
- a log line: `- <YYYY-MM-DD> · <what changed for the project> · <request ids> · <commit>`;
- the status stamp: `_Updated <YYYY-MM-DD> by <who> · commit <sha>_`.

## When to write

**Real work** is work that landed: merged on the main line, deployed, published, or a decision settled with the owner.
At its end, before stopping, short and dated, in the same commit as the work or right after:

1. one line in `LOG.md`;
2. its thread opened, updated or closed in `THREADS.md`;
3. a decision in `DECISIONS.md` when a choice was made that a later agent could otherwise undo;
4. `STATUS.md` rewritten when where the project stands changed, then its stamp.

Nothing for a question, an exploration, research without a result or unfinished work (a thread note at most). An
active decision is never undone without the owner: a new decision supersedes it, and the old one stays, marked.

**When to read**: `STATUS.md` before starting, always. `THREADS.md` to pick up work. `DECISIONS.md` before changing
direction, architecture or a convention. `PURPOSE.md` once. `LOG.md` to know what landed since a date. Not everything
every time: the files are small so that reading the right one is cheap.

## How weevils carries it

```mermaid
flowchart TD
  talk[Talks and weevboss: decisions with the owner]:::agent
  session[Sessions: work that landed]:::agent
  docs[docs/project in the repo]:::repo
  any[Any agent, any model, any machine]:::agent
  talk ==> docs
  session ==> docs
  docs ==> any
```

- **Sessions.** A Claude Code session weevils starts carries two hooks (`server/docs-hook.mjs`), active only in a repo
  that has `docs/project/STATUS.md`. At start, the session receives the rule, the status, the open threads and the
  active decisions, read from the repo. At a stop, if it committed, merged or pushed since its last stop and left
  `docs/project` alone, it is asked once to record the work (never twice in a row, never for the same stretch). A Codex
  session reads the same rule from `AGENTS.md`. The protocol is not in the sessions' system prompt: those instructions
  are already near what a terminal command holds, and a repo without the protocol pays nothing.
- **weevboss.** "Where are we at?" about a project starts from `weevils docs <project>`: the status with how many work
  commits it is behind the code, the open threads, the active decisions, the latest landed lines. A decision the owner
  settles with weevboss about a project goes into its `DECISIONS.md` at once (`weevils docs decide --project …`), with
  the request id. When weevboss briefs a session on a request already in its ledger, it names the id so the session
  can link it.
- **Talks** (For you's important conversations). Their outcomes go through the same files, never a second format:
  `projectDocs(w)` in `server/project-docs-http.ts` gives `decide(project, {title, why, instead?, requests?, from?,
  by?, supersedes?})`, `purpose(project, section, text)` (`summary`, `forWhom`, `winning`, `never`, `principles`) and
  `thread(project, {title, next, waits?, requests?})`. It finds the repo wherever it lives (the call goes to the
  machine that holds it), writes, and commits that one file when the checkout is on its default branch with nothing
  else pending in it; otherwise the change waits for the next agent's commit. Never a push. The same over HTTP:
  `POST /api/docs/decision`, `/api/docs/purpose`, `/api/docs/thread` with `{ project, … }`, and `GET /api/docs?project=`.
- **The request ledger** stays weevboss's exhaustive tracker of every ask; `THREADS.md` is the handful that matters to
  someone resuming the project, linked to it by request ids.

## The command

```sh
weevils docs                       # this repo: status, open threads, active decisions, latest landed
weevils docs <project>             # any project weevils knows, on any machine
weevils docs init                  # starts the protocol here (the five files, the AGENTS.md block, @AGENTS.md)
weevils docs log "Checkout works on phones" --request r40 --commit HEAD
weevils docs decide "Prices come from the database" --why "the sheet broke twice" --instead "keep the sheet" --supersedes D-3
weevils docs thread open "Real payments" --next "wire the provider's test mode" --waits owner --request r41
weevils docs thread update T-4 --next "key received, wire it" --waits agent
weevils docs thread close T-4 "Real payments live" --commit HEAD     # also writes the log line
weevils docs purpose never "Never charge a card twice"               # winning, summary, forWhom, principles
weevils docs stamp                 # STATUS.md's stamp: today, who, the current commit
weevils docs check                 # what rots: too long, behind the code, idle threads, duplicate ids (advice, never a gate)
weevils docs requests              # this session's request ids, from weevboss's ledger (on the main machine)
```

`decide`, `purpose` and `thread open` take `--project <name>` to write into another project through weevils.
Without weevils, the files are plain Markdown: follow the formats above by hand.

## Why this shape

What the research kept, and what it set aside:

- **One short entry file, loaded always; the rest read on demand.** `AGENTS.md` is the cross-tool standard (Linux
  Foundation's Agentic AI Foundation since December 2025). Measured effects of context files are mixed: broad
  overviews of the code raise cost without raising success, so nothing here restates the code's structure.
  ([agents.md](https://agents.md), [Claude Code memory](https://code.claude.com/docs/en/memory),
  [Gloaguen et al. 2026](https://arxiv.org/abs/2602.11988))
- **Decisions append-only, superseded never erased** (Nygard's ADRs, MADR): the "why" is what code cannot show, and
  it prevents "blind acceptance or blind reversal". One file with one-line headings, so the headings alone are an
  index; long rationale goes in a linked document (weevils' own `docs/adr/`).
  ([Nygard](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions), [MADR](https://adr.github.io/madr/))
- **A small "now" file, rewritten, stamped with date and commit**, so staleness shows: what keeps human status
  reports alive (Linear's project updates with a health value, Basecamp's hill charts, Oxide's RFD states) is a named
  owner, a fixed cadence, a tiny fixed format and a visible staleness signal. Here the cadence is the end of real work,
  the owner is the agent that landed it, and `weevils docs` says how many work commits the status is behind.
  ([Linear](https://linear.app/docs/initiative-and-project-updates), [Shape Up](https://basecamp.com/shapeup/3.4-chapter-13), [RFD 1](https://rfd.shared.oxide.computer/rfd/0001))
- **The stable "why" apart from the volatile "now"** (Diátaxis' lesson: never mix kinds in one file): `PURPOSE.md`
  and `DECISIONS.md` change rarely; `STATUS.md` and `THREADS.md` move. ([Diátaxis](https://diataxis.fr))
- **Git is the record of every step; the log keeps outcomes** (Keep a Changelog: newest first, dated, for readers, not
  a commit dump; its 2.0 draft: "machines can draft, humans curate", and no changelog check in CI).
  ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/))
- **The session ritual from Anthropic's long-running agent harness**: read the progress notes and the git log first,
  work, commit, then update the notes.
  ([Effective harnesses](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents),
  [Context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents))
- **Set aside**: a memory bank of six files read in full at every task (Cline; token cost, churn, a stale "active
  context" worse than none, and tools moving away from it: Kilo deprecated it, Cursor dropped auto-memories);
  per-feature spec ceremony for small changes (spec-kit: documents that repeat each other and drift after the code);
  tool-private memory as the source of truth (invisible to the next tool); `llms.txt` (made for websites, rarely read);
  docs edits as a required CI check (noise). ([Cline memory bank](https://docs.cline.bot/prompting/cline-memory-bank),
  [spec-kit](https://github.com/github/spec-kit), [Böckeler on SDD tools](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html),
  [llms.txt](https://llmstxt.org))

## Limits

- Codex has no hooks from weevils: it follows the `AGENTS.md` block without the start digest or the end nudge.
- Request ids come from weevboss's ledger, on the main machine: `weevils docs requests` answers there; a session on
  another machine gets them in its brief.
- `weevils docs check` advises; nothing blocks a commit or a merge on the docs.
- Adoption is per repo and deliberate (`weevils docs init`), never automatic.
