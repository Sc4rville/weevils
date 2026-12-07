# Talks

A talk is an important conversation the person's team brings them in For you: a designed card ("we need to talk
about this") that opens a calm room — big bold lines, voice first, one topic, a brainstorm rather than a chat. Every
outcome is written into the project's documentation, so nothing the person says is lost.

Contract: `shared/talks.ts`. Server: `server/talks.ts` (store, room, settle, routes), `server/talks-scout.ts` (what
is worth a talk, the calm rules; pure), `server/talks-facts.ts` (the facts, read from the live server),
`server/talk-outcomes.ts` (where outcomes are written), `server/i18n/talks.ts` (every word). App:
`src/ui/talk-card.tsx`, `src/ui/talk-room.tsx`. Main machine only.

## Made from real state, never invented

The scout runs at most every 30 minutes, only while the app looks at For you. It reads facts and fills
deterministic templates: no model writes a card, no number or name is made up. The model (the AI the person runs,
Claude or Codex, through `fast.ts smart`) only speaks inside the room, from the talk's facts and the project's
PURPOSE/STATUS documents, told to use no other numbers.

| kind | role | when | from |
|---|---|---|---|
| first | product / CEO / critic | a new user: no goal in the ledger, no PURPOSE.md anywhere | "Tell me what you're building", "What does winning look like in 90 days?", "What do you never want to do again?" |
| briefing | CEO | an active project with a stated goal, once a week | PURPOSE.md "Winning looks like", else the ledger goal its requests serve; commits of the week (git), requests done |
| pattern | product / ops / support | ≥3 open requests saying nearly the same thing; an automation that failed ≥3 times in a week; ≥4 outside messages on one subject | the ledger, the automations' runs, the mail bridge |
| next | product | something verified as shipped in the last two days | requests closed done with a landed commit, work landed on main by itself; the room proposes the logical next step |
| idea | you | the person's own request, open and untouched for two weeks | quoted verbatim, with its date |
| milestone | growth | a round number reached (10, 25, 50, 100…) | requests done; commits of an active project (from 100) |
| worth | finance | an active project took ≥40% of the week's spend for ≤2 commits | spend entries mapped to projects, git |
| agree | ops | a setup choice that depends on how the person works | the main AI ran out twice in a week with another connected; a computer carried heavy work while a server sat idle |
| fork, pushback, plain | product, critic, CEO | an agent brings it | `weevils talk` |

Roles are only how a topic is framed and coloured (a slot of the theme's palette, never the red end); underneath it
is weevboss.

## Calm by design

- At most three open talks, at most one "We need to talk".
- The scout raises at most one new talk a day (`TALK_GAP_MS`); a new user's three first questions come together, and its
  first round after weevils starts fills the stream up to the cap. A topic an agent brings with facts (`weevils talk
  … --fact`) may come at once; without facts it waits for the daily gap like the scout.
- On a full stream, a topic an agent grounds in facts takes the place of the scout's oldest talk not opened yet (never
  a new user's first questions, never an opened talk or another agent's); that one steps aside and may come back later.
- Only about projects active in the last two days (a project-less first, agree, idea, milestone or pattern is fine).
- The same kind about the same project at most once in its cooldown (a briefing weekly); the same topic never twice
  in 60 days, a first question or an agreement never twice.
- An unopened talk fades after four days, a talk left mid-way too. No counter, no red, no badge.

## The room

`GET /api/talks/<id>` (the room's content: lines, options, outcome, a voice per role), `POST …/open`,
`POST …/say { text, via, option? }` (the person's line; the team answers), `POST …/settle` (wrap up),
`POST …/later` (set aside, never comes back). A word or a wrap-up speaks for the person: only a signed-in browser
(`server/boss-door.ts speaksForUser`); opening and setting aside are open to any signed-in device. Talks reach the
app as live For you items (`kind: 'talk'`, `talk: TalkCard`), leading the stream.

Tapping an option of a fork, an agreement, an idea, a pattern or a worth check settles the talk at once with that
choice.

## Nothing said is lost

On settle, the model extracts what the person decided, asked and said about the project's purpose; every line is
checked against the person's own words (`groundedIn`: their words, and a "no" stays a "no") and dropped when they did
not say it. An answer like "I don't know, later" writes nothing. Then `server/talk-outcomes.ts` writes, through the
documentation protocol (docs/project-docs.md, `server/project-docs-http.ts projectDocs`):

- decisions → the project's `docs/project/DECISIONS.md` (`decide`, signed `owner`, from `talk <id>`);
- purpose (first talks: building → summary, 90 days → winning, never again → never) → `PURPOSE.md` (`purpose`);
- asks → the request list (the ledger), the person's words as the quote, and an open thread in `THREADS.md` linked
  to the request id (`thread`);
- an agreement → its setting, from a whitelist (`relay.mode`: switch on its own, ask first, or wait;
  `WEEVILS_PLACEMENT`: one machine first, or the least busy), or a rule weevboss follows ("ask me each time"), plus a
  decision.

A project with no repo, or a repo that has not adopted the protocol, falls back to weevboss's ledger (its decision
trace, its notes). Only weevils' own "let's agree" talks carry a setting: an option an agent brings never does.

The room shows the recap and where it was written.

## Bringing a talk (agents)

```sh
weevils talk "Two ways to open the shop" --kind fork --role product --project shop-app \
  --option "Subscriptions" --option "One-off orders" --fact "12 people asked for monthly boxes"
weevils talks
```

Rare, grounded in checked facts, signed by the fitting role. The calm rules refuse politely and say why.
