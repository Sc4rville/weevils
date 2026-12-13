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
| pattern | product / ops / support | ≥3 open requests saying nearly the same thing; ≥4 outside messages on one subject | the ledger, the mail bridge |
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
- Never a failure weevils can get past by itself (2026-12-13): an automation that keeps failing, a start that did not
  happen, a limit, a busy machine. weevils retries on its own (server/optimizers.ts `REST_MS`: a recurring automation at
  its next slot, a one-off after a rest, a start it failed again when weevils starts) and the night recap says it in
  one line. A card about a problem appears only when the fix truly needs the person (a payment, a password only they
  have, a taste choice), and it says that one thing. A failure talk raised before this rule leaves at once.

### Fresh (2026-12-07)

A talk's facts may be hours old; the state is not. Before a topic an agent brings is raised (`Talks.bring`, the
`POST /api/talks/post` route), and again every few minutes while a card is open (`recheck`, kicked off when For you
reads the talks, only when the topic's context changed), the model reads the topic against the live context below and
answers one question: is someone already on this exact subject (a session working on it, a request on it sent or
moving), or is it already done? Only asked when something moves on the project (`TalkContext.live`: a session working
or active in the last half hour, a request on the topic sent or moved in the last hours), so a quiet project costs no
read; a model that does not answer never blocks a talk.

- In hand before it is raised: not raised. `weevils talk` answers « Already in hand, no talk needed: … » with the
  session's name.
- In hand while open: the card and the room say so in one plain line (`TalkCard.handled`, « A session has been testing
  the Mac install on CI for 40 minutes. »), the room offers that session as its way out, and a card never opened
  leaves the stream within six hours (`HANDLED_FADE_MS`). When the state stops showing it, the line goes.

The context lists the sessions on the topic first (its words in their title or in what they are doing now), then the
most recent: a busy project has a dozen at work, and the one already on the subject must be in it.

## The room

`GET /api/talks/<id>` (the room's content: lines, options, outcome, a voice per role), `POST …/open`,
`POST …/say { text, via, option? }` (the person's line; the team answers), `POST …/act` (a fast exit, below), `POST …/settle` (wrap up),
`POST …/later` (set aside, never comes back). A word or a wrap-up speaks for the person: only a signed-in browser
(`server/boss-door.ts speaksForUser`); opening and setting aside are open to any signed-in device. Talks reach the
app as live For you items (`kind: 'talk'`, `talk: TalkCard`). A talk not opened yet leads the stream for twelve hours
(`LEAD_MS`, server/foryou.ts `arrange`), then takes its place in time; once opened it waits on nobody and sits at its
time like any post, so For you always opens on the newest results. An open choice (« 3 decisions for you ») follows the
same rule.

Tapping an option of a fork, an agreement, an idea, a pattern or a worth check settles the talk at once with that
choice. An option of a pushback, a « we need to talk », a next step, a briefing or a milestone (`ACTION_KINDS`) is an
action: it goes to weevboss at once (below).

### How the team talks (2026-12-07)

A partner who gets things done, not an interviewer: one to three short spoken sentences, no greeting and never the
person's name, at most one question and only when it cannot act without the answer, never asking again. Its default
move is to propose one concrete action. The model answers in a schema (`REPLY_SCHEMA`: `line`, `action`, `go`,
`exit`, `session`), and `spokenLine()` holds the line to it whatever the model writes (greetings cut, three sentences,
one question). An agent's talk opens with its headline and dek only (no generic « What do you think? »).

### In context

Each answer reads a small digest built from live state (`server/talks-context.ts`, about a thousand tokens, rebuilt
every five minutes per talk, never a transcript): the project's docs (status, open threads, the latest decisions,
purpose), what weevboss's memory, requests and thread say on the topic (the ledger's search), the latest lines of its
thread, and the sessions of that project with their state. When it disagrees with the talk's facts, the digest wins.

### Fast exits

Under the team's line the room offers its ways out (`Talk.exits`): the action it proposed (a do link, like an option),
« Continue in <session> » when a session already works on it (open link: the room closes and the session opens), and
« Take it to weevboss » when weevboss should take it, or after three exchanges with no action. A tap on the action, or
the person saying yes to it (`go`), calls `POST …/act { to: 'action' | 'boss', text? }`: the action is sent to
weevboss as the person's message (core `sendMain`, so it lands in the request ledger like anything they ask), with a
brief of the talk; the talk is settled with `outcome.sent` (or `outcome.boss`). The room then fills with the action
colours, rising from the bottom, the action written large in the room's own colour on it (still with reduce motion).

### Type

Labels in For you and in the room (who speaks, the project, a briefing's masthead, « or ») are sentence case, normal
tracking, small bold: never small spaced capitals. The talks' styles reset any theme's capitals on a card or in the room, and
`test/talks-type.test.ts` keeps it so. No underline in the room or on the cards (the typing field is a
soft tint, not a rule), and no separator lines: no rule above a masthead or a recap, none between figures or a
fork's paths (`test/talks-type.test.ts`).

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

The room ends on the team's last line, which says what was decided (the summary, or « Let it rest. Done… » for a
choice), and a quiet « Close »: no recap list, no « written to », no rule above it. Where it was written stays in the
outcome (`TalkOutcome.written`), unsaid.

## Bringing a talk (agents)

```sh
weevils talk "Two ways to open the shop" --kind fork --role product --project shop-app \
  --option "Subscriptions" --option "One-off orders" --fact "12 people asked for monthly boxes"
weevils talks
```

Rare, grounded in checked facts, signed by the fitting role. The calm rules refuse politely and say why, and so does
the fresh check (a subject already in hand is not raised).

A pushback names the position it pushes back on, in plain words, with `--against`: « You said the Mac install is
ready. » sits above its headline (« Not proven yet: no Mac fix ran on a real Mac »). Without it the card states no
stance: never a bare « I disagree » with nothing to disagree with.

```sh
weevils talk "Not proven yet: no Mac fix ran on a real Mac" --kind pushback --role critic --project weevils \
  --against "You said the Mac install is ready." --fact "Mac CI is frozen by billing"
```
