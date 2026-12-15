# Talks

A talk is an important conversation the person's team brings them in For you: a claim about their projects that could
be wrong, with what shows it and its number when there is one, or news worth telling. A talk is **one card of the
stream**: the announcement on top, told at the person's
« mental age », and right under it a field to write in. The answer is written there, under their eyes, and the card
grows downward as the conversation goes. No other page, no room, no modal: the whole talk lives in the feed. Every
outcome is written into the project's documentation, so nothing the person says is lost.

Contract: `shared/talks.ts` (`Talk`, `TalkCard`, `TalkTelling`, the ages, the draft keys), `shared/foryou.ts`
(`ForYouItem.talk` is the whole `Talk`). Server: `server/talks.ts` (store, thread, tellings, settle, routes),
`server/talk-model.ts` (the model that writes), `server/talk-stream.ts` (an answer read while it is written),
`server/talks-scout.ts` (what is worth a talk, the calm rules; pure), `server/talks-facts.ts` (the facts, read from the
live server), `server/talks-context.ts` and `server/talk-material.ts` (what the model may read),
`server/talk-outcomes.ts` (where outcomes are written), `server/i18n/talks.ts` (every word, and the prompts). Main
machine only.

## Made from real state, never invented

The scout runs at most every 30 minutes, only while the app looks at For you. It reads facts and fills
deterministic templates: no model writes a card's headline, no number or name is made up. The models only write from
the talk's facts and the live context below, told to use no other numbers.

| kind | role | when | from |
|---|---|---|---|
| first | product / CEO / critic | a new user: no goal in the ledger, no PURPOSE.md anywhere | "Tell me what you're building", "What does winning look like in 90 days?", "What do you never want to do again?" |
| pattern | product / ops / support | ≥3 open requests saying nearly the same thing; ≥4 outside messages on one subject | the ledger, the mail bridge |
| worth | finance | an active project took ≥40% of the week's spend for ≤2 commits | spend entries mapped to projects, git |
| agree | ops | a setup choice that depends on how the person works | the main AI ran out twice in a week with another connected; a computer carried heavy work while a server sat idle |
| news | product (or the role that signs it) | something just happened and is worth telling | an agent brings it with `weevils talk --kind news` |
| fork, pushback, plain, next | product, critic, CEO | an agent brings it (a next step is told as a proposal) | `weevils talk` |

Every talk an agent brings comes with at least one fact (`--fact`): what shows it, with its number when there is one.

The scout raises nothing else (2026-12-15): no « X is done. What's next? », no weekly « where it stands », no round
number reached, no old request of the person's brought back: they stated nothing that could be wrong. Those kinds
(`next` from the scout, `briefing`, `milestone`, `idea`) stay in `TalkKind` so a stored talk still loads and an old card
still draws; one the scout raised before and the person never wrote in leaves the stream at once (`fade`), one they
wrote in is wrapped up as usual.

Roles are only how a topic is framed and coloured (a slot of the theme's palette, never the red end); underneath it
is weevboss. Every kind shows its own headline, a « we need to talk » (`plain`) too: the card is the talk, there is
nowhere to keep the topic for.

## Calm by design

- At most three open talks, at most one « we need to talk ».
- The scout raises at most one new talk a day (`TALK_GAP_MS`); a new user's three first questions come together, and its
  first round after weevils starts fills the stream up to the cap. A topic an agent brings (always with its facts)
  may come at once.
- On a full stream, a topic an agent brings takes the place of the oldest talk that can step aside: one of
  the scout's not written in yet (never a new user's first questions), which may come back later, or news nobody
  wrote in, which does not come back. Never a talk the person wrote in, never another agent's question.
- News asks nothing, so it has an end of its own: once the person saw it (`POST …/open` from their own signed-in
  browser, never a capture's), news nobody writes in leaves six hours later (`NEWS_SEEN_MS`, its `fadesAt` moves).
  Three news cards never hold the stream for days.
- Only about projects active in the last two days (a project-less first, agree, pattern, news or an agent's fork,
  pushback or plain is fine).
- The same kind about the same project at most once in its cooldown (a worth check weekly, a pattern or a next step
  every few days); the same topic never twice in 60 days, a first question or an agreement never twice.
- A talk nobody wrote in fades after four days, a talk left mid-way too, but never before what the person wrote in it
  was wrapped up (« Nothing said is lost »). No counter, no red, no badge.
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
- Never asked of news: it tells what was done, so « already done » is the news itself. News is raised without that
  read and is never marked « in hand » afterwards.
- In hand while open: the card says so in one plain line (`TalkCard.handled`, « A session has been testing the Mac
  install on CI for 40 minutes. »), offers that session as its way out, and a card nobody wrote in leaves the stream
  within six hours (`HANDLED_FADE_MS`). When the state stops showing it, the line goes.

The context lists the sessions on the topic first (its words in their title or in what they are doing now), then the
most recent: a busy project has a dozen at work, and the one already on the subject must be in it.

## The card is the talk

Talks reach the app as live For you items (`kind: 'talk'`), and each item carries the **whole talk**
(`ForYouItem.talk: Talk`): its card (headline, dek, the kind's own art, options, `handled`), the person's mental age
and the telling at that age when it is written, its thread (`lines`), the ways out (`exits`), `thinking` and `writing`
while the team writes, and the `outcome` once settled. `GET /api/talks/<id>` answers the same.

- **The announcement** is `telling.headline` and `telling.text` (below), or the plain `headline` and `dek` until a
  telling exists.
- **The thread** starts empty: the headline is never said twice. What the team would say first (the scout's opening,
  an agent's `--line`) is kept apart (`opening`): the model reads it before the thread and a telling is written from
  it, it is never a line. `lines` holds what the person wrote and what the team answered, and nothing else. A team
  line is light markdown: its key words in **bold**.
- **Writing**: `POST /api/talks/<id>/say { text, via, option? }`. The person's line is kept at once, as they wrote it:
  its line breaks stay (one blank line at most between two), up to 6 000 characters (`SAID_MAX`). Then the team answers
  (next section). `POST …/warm` when the caret enters the field (the answer's process starts ahead), `POST …/open` when
  the card is first seen, `POST …/act` (a fast exit), `POST …/settle` (« Wrap up »), `POST …/later` (« Not now »: set
  aside, never comes back).
- **Who may**: a word, a tap on an action or a wrap-up speaks for the person: only their own signed-in browser
  (`server/boss-door.ts speaksForUser`). Seeing a card, the caret in its field, asking for a telling, the mental age
  and setting a talk aside say nothing in their name: any signed-in device.

A talk the person has not seen yet leads the stream, for twelve hours at most (`LEAD_MS`, server/foryou.ts
`arrange`). Seen (`seenAt`: their own browser kept the card in view, never an agent's capture of the app), it keeps
its place for half an hour, and again for half an hour after each line (`TALK_HOLD_MS`): a card never slides away
under the eyes or in the middle of an answer. Then it sits at its time like any post: a talk read and left never
holds the top, and For you opens on the newest results. An open choice (« 3 decisions for you ») leads the same
twelve hours.

In the app (src/ui/talk-card.tsx, talk-store.ts, talk-age.tsx): the card draws from its item alone, on the page's own
ground, the role's colour as one accent. The thread is the living conversation layer (src/ui/convo/,
docs/conversation-life.md): your line leaves the field and lands as your own bubble, the answer's words come in as they
are written, then the line takes their place from the same word. The field is the shared box to write in, dressed quiet,
never focused by itself on a phone. A talk that ends under the eyes (wrapped up, a yes or an order that started work:
the card then says what started, in the action's words, or just where it went when the person's own line right above
says it) stays for the
visit. A long talk found again shows its last four lines, the earlier ones behind one quiet link.

Tapping an option of a fork, an agreement, a pattern or a worth check settles the talk at once with that choice. An
option of a pushback, a « we need to talk » or a next step (`ACTION_KINDS`, which still names the retired briefing and
milestone for their old cards) is an action: it goes to weevboss at once (below).

### How the team answers

A partner who gets things done, not an interviewer: one to four short sentences (up to seven when the talk is told in
depth, mental age 13 and 14), no greeting and never the person's name, at most one question and only when it cannot act
without the answer, never asking again. When the person asks something, its default move is to propose one concrete
action; when they agree to act or tell the team to do something, even in a way the team would not, the work starts
(`[[go]]`, « Fast exits »), never argued nor confirmed again, and the answer is a few words, never a question. Two to
four key words in bold, never a whole sentence. Told at the person's mental age, with the same level guide as the
tellings.

It stays on what the person wrote and on the news: another request or a session that works on something else is
never brought up as « the next step ». A thank-you under news that asked nothing (« nice, thanks », « top, merci »,
`acknowledges`) gets a few words back, two sentences at most, and nothing to tap: the server drops whatever tail the
model added. The model reads what the card says above the thread (the telling at the person's age) and, from age 10,
the same closer material the telling was written from, so a question about the card's own words or « how exactly? »
can be answered.

The model writes **plain words, then a small tail the person never sees** (`server/talk-stream.ts`):

```
Billing is fixed, so the **Mac bench** can run again.
[[action: Run the Mac CI on main now]]
```

`[[action: …]]` is the action it proposes (as the person would ask it), `[[go]]` says the person just agreed to act or
told the team to do something (never for a question, a doubt, a no or a comment), `[[session: <id>]]` that a session
already works on what was asked, `[[boss]]` that weevboss should take it. Only the run of whole tags that **ends** the
answer is its tail: a tag followed by more words (one the model merely quotes) says nothing and is not shown, other
double brackets (« `if [[ -f x ]]` ») are plain words, a half-written tag never leaves, an unknown or unclosed tag is
ignored.

The tail only classifies: it never chooses the words sent in the person's name. On a `[[go]]` what is sent is the
person's own line, whole, never the action the model names beside its « go »; the action on the table (`exits.action`,
which they saw) is sent exactly as offered only on a plain yes, read by the server, not the model (« Fast exits »). A
line with a question mark or a no, or written before the table changed, is never a go, whatever the tail says: nothing
is sent, the team asks « Shall I start it? » and an action the tail names is at most offered, to tap. A thank-you under news never is either (above). Nothing the model is given carries the
tail's brackets (facts, a mail's subject, the digest, the thread: `[[` and `]]` are flattened in the prompts), so it has
no tag to copy.

No link in a talk: a markdown link keeps its label only and a bare address is dropped, in a line and in a telling
(`unlinked`). The team's words are read, never tapped; what can be tapped is an exit the card draws.

**It streams.** While the model writes, the talk is `thinking`, `writing` carries its words so far, and each growth
goes to the open event stream as a delta under the key `talk:<id>` (`talkDraftKey`, server/draft-stream.ts), at most
every 150 ms. The For you stream is not rebuilt for a growth: its revision moves when the person's line is kept, when
the team starts writing and when its line lands. The line that lands is exactly the text that was shown: the guards
(`spokenLine`: greeting cut, one question, the sentence cap, no emoji) are pure functions of the text so far and what
they show only ever grows; only the end may still be trimmed. So the app's reply carries on from its draft word for
word (docs/conversation-life.md). An answer that fails after some of its words were shown lands those words as the
line; the fallback line (« I didn't catch my thoughts in time… ») comes only when nothing was shown. Words that still
arrive after an answer ended (a process cut at its time limit) reach nobody.

### The model

What the person reads in a talk (the team's answers, the tellings) is written by a strong, fast model on the person's
own engine (`server/talk-model.ts`), never a small one:

- **Claude**: `claude -p --model sonnet --effort low --tools '' --no-session-persistence`, apart from the person's own
  Claude Code setup (no hooks, plugins, MCP servers or CLAUDE.md: `server/quiet-calls.ts`), with a short system prompt,
  in stream-json with partial messages (the protocol of a side talk's turn, `server/side-proc.ts`). `WEEVILS_TALK_MODEL`
  names another model; a Haiku-class value is refused and falls back to `sonnet`, and an environment setting that
  points an alias at a Haiku-class model (`ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_MODEL`, from weevilsd's
  environment or the `env` of the person's Claude settings) is not passed on (`talkEnv`). Its usage is counted in the
  cost ledger.
- **Started ahead**: `POST …/warm` starts the process when the caret enters the field (or the dial opens over the
  card); it waits on its input (memory only, no request is sent) and what is written next for that talk takes it: its
  answer, or its telling. Unused after 90 seconds it is ended; two at most wait at once (a third ends the oldest); none
  outlives the server. Starts ahead are paced: two at most in ten seconds (`WARM_PACE_MS`), so a caret hopping between
  cards never starts and ends a process per hop (the answer of a talk that got none starts cold). Four answers or
  tellings are written at once at most.
- **Codex** (the person runs Codex): the whole answer at low effort (`fast.ts relay`), which the app then paces.
- Measured on 2026-12-14 with the real CLI, a three-sentence answer, on a 4-core server (load 7 to 22): started cold,
  the first word after 1.5 to 2.4 s and the whole answer after 2.2 to 3.1 s; started ahead, 0.8 to 1.7 s and 1.5 to
  2.6 s.

The structured reads stay on `fast.ts smart` with a schema: « already in hand? », what a wrap-up keeps.

### In context

Each answer reads a small digest built from live state (`server/talks-context.ts`, about a thousand tokens, rebuilt
every five minutes per talk, never a transcript): the project's docs (status, open threads, the latest decisions,
purpose), what weevboss's memory, requests and thread say on the topic (the ledger's search), the latest lines of its
thread, and the sessions of that project with their state. When it disagrees with the talk's facts, the digest wins.

### Fast exits

Under the team's line the card offers its ways out (`Talk.exits`): the action it proposed (a do link, like an option),
« Continue in <session> » when a session already works on it, and « Take it to weevboss » when weevboss should take
it, or after three exchanges with no action. A tap on the action calls `POST …/act { to: 'action' | 'boss', text? }`:
the action is sent to weevboss as the person's message (core `sendMain`, so it lands in the request ledger like
anything they ask), with a brief of the talk (its headline, its last lines, its id); the talk is settled with
`outcome.sent` (or `outcome.boss`).

A yes or an order written in the field starts the work the same way, with no further question:

- **A plain yes to the action on the table** sends that action, as it was offered, at once, without asking the model
  (`plainYes`: « yes », « sure, let's do it », « ok go », « do it », « sounds good », « oui », « ok vas-y », « fais-le »,
  « on y va »…, nothing else in the line, never a question, a « but » or a « not »). Only a plain yes sends it.
- **Any other yes, or an order** (the model's `[[go]]`: « ok go, but keep the ones from this week », « archive every
  request older than a month, most are stale ») sends the person's own line, whole, as their message; weevboss's
  brief names the action that was on the table, if one was, and what the card said (what it pushes back on, its line,
  its first facts), so a bare « yeah » is read with what it agrees to.
- **A line is read against the table it was written under**: a line that waited behind the team's answer, when that
  answer put another action on the table, sends nothing.
- A line with a question mark, or that says no (no, not, nope, non, pas, jamais…), is never a go, whatever the tail
  says: nothing is sent and the team asks « Shall I start it? » / « Je lance ? ». After a question what was on the
  table stays there; after a no it leaves the table.
- The team's line is a few words, never a question (the model's when it is that, else « On it. » / « C'est parti. »),
  and it lands once the hand-over succeeded, never before (the talk stays `thinking` meanwhile, on a plain yes too).
  The card then says what started: the action that was sent, or, when the person's own line was sent, just where it
  went (their words sit right above, never said twice).
- If the hand-over fails, `say` still answers the talk: it stays open, a team line says it could not be handed to
  weevboss, and whatever was on the table still is.
- Nothing else sends anything: a no, a doubt, a question, a comment, a thank-you under news. When in doubt, nothing
  is sent. A test talk reaches nothing (it just ends), and only the person's own signed-in browser can write a line
  that sends (`speaksForUser`).

### Type

Labels in a talk's card (who signs it, the project, a briefing's masthead, « or ») are sentence case, normal tracking,
small bold: never small spaced capitals, whatever the theme. No underline (the field is a soft tint, not a rule), no
separator lines. `test/talks-type.test.ts` keeps it so.

## Mental age

How a talk is told: a dial from 1 to 14 on top of every talk card (`AGE_MIN`, `AGE_MAX`), one setting per person kept
by the server (default 5, `POST /api/talks/age { age }`, on every card as `TalkCard.age`). The route answers 400
unless `age` is a number (an empty body, `null` or a word never moves the setting); a number is clamped to 1–14. It is
how much the person wants to know right now, not who they are: every level is written for a sharp adult, and none
says a word about the level.

| ages | what it reads like |
|---|---|
| 1–2 | one or two tiny sentences: the outcome and how to feel about it. « All good. It works now. » |
| 3–5 | two or three short sentences in everyday words, no technical word at all: what happened and what it changes for you. 5 is the default, the most polished. |
| 6–9 | names the thing, the cause and its effect, the one number that matters; three or four sentences |
| 10–12 | the proper terms, each explained in passing, the steps in order, the trade-off when the facts show one |
| 13–14 | what really happened underneath: the mechanism, the parts by name (files, commands, commits, figures), why it was so, what changed, what could still bite; up to nine short sentences, in order |

- **A telling** is a talk told at one age: a headline (70 characters at most, shorter and simpler as the age goes
  down) and a text with two to four key words in bold. `POST /api/talks/<id>/telling { age }` answers the one kept, or
  writes it now with the model above: its words stream under the key `telling:<id>` (`tellingDraftKey`: the headline on
  the first line, a blank line, then the text), then it is kept in the talk for good (`tellings`, one per age). One
  write at a time per talk and age: a second call waits for the same one. The age asked last is the one the key
  carries: when the dial moves on while a telling is written, the earlier one finishes in silence and is kept too;
  when it comes back to an age still being written, that one's words so far take the key back (`{ base: 0 }`); when it
  comes back to an age already kept, the key ends at once. Without `age` (or with `null`), the person's own age.
- A telling the model fails answers 400 with a plain sentence (« No AI can write this right now. »; the cause stays
  in the server's log), and is not asked of the model again for a minute (`TELLING_RETRY_MS`): a card that asks again
  meanwhile gets the same answer at once. A talk that faded is not told any more.
- A talk just raised gets its telling at the current age written in the background; the card carries `telling` for
  the current age as soon as it is kept, and shows its plain headline and dek until then.
- It is written from the talk's facts, its headline and dek, its kind, what the team would say first, its options and
  the live digest; from age 10, also from closer material when it is at hand (`server/talk-material.ts`: the commit a
  fact names, its message and the files it touched, and the own words of the requests it is about); at 13 and 14 the
  change itself is read too, the start of that commit's patch (`PATCH_MAX`, no lock files), so the mechanism told is
  the real one. Never a transcript.
- Every level says what happened and whether anything is wanted from the person; when the talk asks them something,
  the telling ends on that question. A pushback says at every level that the team does not agree and asks to talk it
  over; a « we need to talk » says the team wants to decide it with them; a next step (`--kind next`) is told as a
  proposal and ends on the proposed step. News that asks nothing ends on a short clause written for that news,
  never a stock sentence. Nothing is invented: simpler means fewer details, never different facts, and a deep level
  with little material is short rather than padded. At levels 1 and 2 a figure is said the rough way it is (« more
  than half »), never turned into a judgement (« a lot », « very little »). No sentence about how the team feels, three
  words in bold at most at a time, a headline no bigger than the fact. No emoji, no link, nothing cute, nothing
  alarming.
- Written in the talk's own language: the one the person reads weevils in when it is raised (their app's), for the
  scout's talks and for those `weevils talk` brings alike, never just the installation's. The prompt
  (`PROMPTS.telling` in `server/i18n/talks.ts`, with its level guide) is English.
- The team's answers in the thread are told at the same age.

## Nothing said is lost

On settle (« Wrap up »), the model extracts what the person decided, asked and said about the project's purpose;
every line is checked against the person's own words (`groundedIn`: their words, and a "no" stays a "no") and dropped
when they did not say it. An answer like "I don't know, later" writes nothing. Then `server/talk-outcomes.ts` writes,
through the documentation protocol (docs/project-docs.md, `server/project-docs-http.ts projectDocs`):

- decisions → the project's `docs/project/DECISIONS.md` (`decide`, signed `owner`, from `talk <id>`);
- purpose (first talks: building → summary, 90 days → winning, never again → never) → `PURPOSE.md` (`purpose`);
- asks → the request list (the ledger), the person's words as the quote, and an open thread in `THREADS.md` linked
  to the request id (`thread`);
- an agreement → its setting, from a whitelist (`relay.mode`: switch on its own, ask first, or wait;
  `WEEVILS_PLACEMENT`: one machine first, or the least busy), or a rule weevboss follows ("ask me each time"), plus a
  decision.

A project with no repo, or a repo that has not adopted the protocol, falls back to weevboss's ledger (its decision
trace, its notes). Only weevils' own "let's agree" talks carry a setting: an option an agent brings never does.

The talk ends on the team's last line, which says what was decided (the summary, or « Let it rest. Done… » for a
choice): no recap list, no « written to ». Where it was written stays in the outcome (`TalkOutcome.written`), unsaid.

**By itself.** A talk the person wrote in and then left for 30 minutes (`SETTLE_IDLE_MS`) is wrapped up by the server,
with the same wrap, so what they said is written even if they never come back. It is checked where talks fade (when
For you reads them). This wrap needs the model's read: when it fails the talk stays open and is tried again ten
minutes later, three times at most; then it waits for the person, or fades like any talk left mid-way. If the person
writes again while the model reads, the talk simply goes on; a fast exit tapped meanwhile goes through once, the round
leaves it alone. A talk the person wrote in never fades before this wrap was tried to the end, however long weevils
was not running (a laptop closed for a week): the first look at For you wraps it up.

## Bringing a talk (agents)

```sh
weevils talk "Two ways to open the shop" --kind fork --role product --project shop-app \
  --option "Subscriptions" --option "One-off orders" --fact "12 people asked for monthly boxes"
weevils talks
```

Rare, signed by the fitting role. A talk is a claim that could be wrong: every kind needs at least one `--fact`, what
shows it, with its number when there is one (only a `--test` talk goes without); without one the command is refused
in those words (`refusedFact`). The calm rules refuse politely and say why, and so does the fresh check (a subject
already in hand is not raised). `--dek` is the one line under the headline; `--line` adds
what the team would say first (read by the model and by the tellings, never shown as a line).

**News** is an announcement: something that just happened and is worth telling. Its `--fact` is what shows it happened
(the command and its result, the commit), and it is signed product unless `--role` says otherwise:

```sh
weevils talk "The tests pass again" --kind news --project shop-app \
  --dek "The cart fix is in." --fact "npm test: 412 passed, 0 failed, after commit 3a9b5f2"
```

A pushback names the position it pushes back on, in plain words, with `--against`: « You said the Mac install is
ready. » sits above its headline (« Not proven yet: no Mac fix ran on a real Mac »). Without it the card states no
stance: never a bare « I disagree » with nothing to disagree with.

```sh
weevils talk "Not proven yet: no Mac fix ran on a real Mac" --kind pushback --role critic --project weevils \
  --against "You said the Mac install is ready." --fact "Mac CI is frozen by billing"
```

### Test talks

To try talks on a real install without touching anything:

```sh
weevils talk "Try writing in this card" --kind news --fact "Nothing happened: this is a test" --test
```

A test talk (`TalkCard.test`) is brought through the same door (this machine only, never an automation's run). It
skips the calm rules and the fresh check, is never counted in the history (the real talk on the same topic still
comes), never takes a real talk's place (three test talks at most, the oldest leaves), and is never news (no count, no
notification). Any signed-in device may write in
it; the model answers and its tellings are written like any talk's. But it reaches nothing: an action, « take it to
weevboss », a choice or a wrap-up just end it with one line that says so. weevboss, the requests, the docs, the
settings and the wrap-up's read are never called.
