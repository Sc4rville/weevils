# For you — plan

Written on November 10, 2026. Branch `feat/foryou`. Starts from the draft of an earlier session
(`origin/feat/foryou-draft`, `docs/foryou/plan.md`): its skeleton is kept (typed items in a server module, pacing
computed by the server, « weevboss · for you » at the top, a participant filter, actions that slide out of the
stream), re-checked against `main` and completed where it was thin (history, media, cost, what weevboss really is).

The brief, in one line: next to weevboss, a stream that makes the user's « company of agents » **readable**
(what happens, playfully), **actionable** (a lot can be done from it), a place to **learn** (go further on what the
agents touch) and **hard to put down** (a sensory, living factory) — in weevils' own look: full bands, colour only,
no border. The numbered categories of the paper sketch are content types; their names are never shown.

In the code the feature is called **for you** (`foryou`): « feed » already names the home list of project bands.

## 1. What is true on main today (checked)

- **No history anywhere.** Everything is current state rebuilt from transcripts; a session that finished, an alert
  that resolved, a mail that came in leave no trace weevils can list. `Snapshot.main` is the last 40 messages only.
  → the stream needs its own persisted store.
- **The whole snapshot is re-sent to every device on every change** (SSE carries a version number only).
  → the stream travels on its own route; the snapshot carries a revision and an unseen count, nothing else.
- **weevboss is purely reactive**: a real Claude Code session woken only by a message. It never posts on its own, and
  every wake-up is a full turn on the subscription. → its « words » in the stream are written by weevilsd with the
  cheap headless helpers (`server/fast.ts`), in its voice, and weevboss itself gets a verb to post when it wants to.
- **Mail bodies are not kept** (`mail.json` holds ids only) and the sender's address is lost after the reply.
- **No media route**: nothing serves an image or a video from a path, no video MIME type, no `Range` (iOS will not
  play a video without it), no `<video>` in the app. Media on disk is 97 % exhaust (frame dumps, worktree copies):
  scanning folders would be slop by construction.
- **Proposals exist**: `snap.optimizers` (state `proposed`, accept/refuse routes) and the personal tips
  (`personalTips()`, cards with an action). Another session is reworking optimizer proposals right now: the stream
  only reads them and calls their routes.
- **Real volumes** (2–3 days of use): 10–28 real sessions a day (the richest source), ~40 % of all sessions are test
  probes (`isTestBrief`, headless) and must be filtered, ~1 outside mail a day, 0–3 proposals per 6 h round, memory
  still empty on the real instance. Padding thin signal would be slop: the stream is **finite** and says when the
  user is up to date.
- **Gestures already taken**: the home stack swipes left to the repos, every page swipes right to go back. A carousel
  must scroll natively and stop the pointer from reaching them.
- **House rules that bind**: every string in a catalog (fr + en), every theme (light, dark, zen, graphite, desert, synthwave, botanical, vaporwave, coastal, deco; see docs/themes.md), flat
  bands, sharp corners, no shadow, character icons, nothing moves under the finger, `bands.test.tsx` (sending never
  opens the full-screen thread).

## 2. The stream

### 2.1 Items (`shared/foryou.ts`)

One type, `ForYouItem { id, kind, tone, at, who, projectId?, sessionId?, title?, text, body?, media?, cards?,
actions?, reply?, open?, more?, seen?, live? }`. `who` is the speaker (weevboss, an author id, `session`,
`weevils`) and the participant filter. `tone` picks the colour family.

| kind | what it shows | where it comes from | what can be done |
|---|---|---|---|
| `media` | a render, a clip, a screenshot the user asked for | **published on purpose**: `weevils show <file> "caption"` from any session or weevboss; files cited in the last message of a finished turn | play / look full screen, reply to the session, open it |
| `boss` | weevboss as a readable CEO: what was sent, what came back, sometimes a thought tied to the user's goals, sometimes actions | `weevils post "…"` (weevboss itself) and the **digest** written by weevilsd in its voice from what really happened since the last one + the memory | reply (a real message to weevboss, with the post as hidden context), launch a suggested action, open the thread |
| `mail` | a discreet line: who, a short « I did this » | the mail bridge, recorded at dispatch (author, subject, text, target) | unfold the whole mail in place, reply by mail |
| `proposals` | suggested automations, as a split carousel when there are several | `snap.optimizers` (proposed) + personal tips with an action | ✓ / × per card; the card leaves sideways |
| `session` | project · session · what it did (green), what it asks (amber), why it stopped (alert) | status transitions recorded with the last assistant message; one item per session, replaced by its next turn | reply inline, open the real conversation, resume when cut |
| `improve` | a way for weevils to serve this user better, drawn from how they use it | generated (rarely) from usage patterns, machine advice and tips | « do it » (a brief to weevboss), reply, dismiss |
| `alert` | what needs the user now, sober | live state: sessions waiting or cut, a usage window nearly full, a saturated machine | open the place where it is solved; it leaves by itself once solved |
| `insight` | bold text, like a page you learn from: something true about the stack or the tools the agents are using | generated per repo from what is really in it (dependencies, languages, recent commits), cached | « more »: a longer answer unfolds in place |
| `milestone` | a big number or a first time, in colour-shifting type | deterministic counters (turns delivered today, commits, first auto task done…) | — |
| `stat` | where things stand, as bars: a usage window, today's turns per project, the auto queue, a machine | plain counters from the snapshot, usage and infra (no model) | open the place it speaks of |

Sketch → kinds: 1 media · 2 boss · 3 mail · 4 proposals · 5 session · new idea: improve · 6 alert · 7 insight,
milestone and stat.

**Quiet runs and one card per decision** (enforced by the server where cards are made, never left to each
automation: `server/quiet-run.ts`, `ForYou.post`, `ForYou.add`, `Optimizers.pushRun`):

- An automation run that did nothing (skipped, stopped, no new lead, no change) makes no card. Its `weevils post` is
  refused when it comes from a run (its session's folder under `<projects>/.auto/`, or a caller in an automation's
  jail) and its headline only says nothing happened; its closing turn makes no `session` card either. Its run line
  on the automation's page says it. A question to the person (a headline ending with « ? ») still goes out.
- A run that left no work (no commit since it started, no tracked change) gets no « Land it » card.
- One card per pending decision: a new card retires the cards still on screen that say exactly the same thing, and
  an automation's newer « Land it » or question replaces its earlier one (`NewItem.replaces`).

**Status or moment** (r1340, `ForYou.follow`, D-54). Some posts follow a status, others keep a moment, and the two
never behave the same way:

| side | which posts | what a change does |
|---|---|---|
| status | a session's card (what it does, asks, why it stopped) · a « decisions » post · work launched from a card · alerts and live state · `weevils post --track <name>` · a recap of weevboss's that gives the new state of what it already follows | the same card takes the new state: its words, buttons, link and proofs are the new state's, it comes back fresh and unseen, and its source line says « updated 3m » instead of « 3m » |
| moment | a picture, a clip, a before/after (`weevils show`) · a post without `--track` (a decision and its why, a step) · a recap that keeps a decision or a step · a mail · a win · the morning recap | nothing: it stays as written, the history of how it went |

- A name is one key whatever its spelling (`trackName`: « TLO Unreal build » = `tlo-unreal-build`), and lives in a
  scope: the post's project (every session and run on it carries the same thing on), an automation's own when its run
  has no project, else its author (weevboss's posts, the curator's recaps: `n:weevboss`). A card of another project,
  automation or author is never taken over; the curator never rewrites a post an agent or weevboss wrote.
- Only a card still on screen is taken: dismissed (or acted on) it stays gone and the next state starts a new card;
  one whose last state is older than `TRACK_MS` (3 days) too.
- The recap (`digestJob`) is shown what it already follows (`ForYou.followed`: name and words now) and answers a
  `track` only when its word is the new state of one thing still moving, up to done, failed or answered; a decision and
  its why, a step, something to look at, or several things at once: no name, a card of its own.
- `weevils post --track` prints that it updated the post before. Agents (`server/i18n/agent-tools.ts`) and weevboss
  (`server/orchestrator.*.md`) are told when to give a name and when not to.

Added by the user while step 1 was being built:

- **Voice messages.** A word from weevboss or from an outside actor can be listened to: the item carries a play
  glyph and a moving wave, a tap reads it aloud. Every speaker has **its own voice**, always the same one (weevboss
  keeps the app's voice; each author gets one from the available voices, by a stable pick, overridable in its
  declaration). It reuses `GET /api/speak/stream?text=…&voice=…`; nothing is synthesised before the tap. Some items
  are voice-first (the digest's thought, a short mail): the wave leads and the text sits under it.
- **Figures as shapes.** Bars and small gauges, as their own item (`stat`) and under other items when they say
  « we are here » (a usage window at 71 %, 12 turns delivered of 18 started, the auto queue, a project's share of
  the day). `ForYouGauge { label, value, max, shown, projectId?, hot? }`. They fill when they come into view.

### 2.2 Not slop

- **Media is opt-in by the author**, never scanned. A file enters the stream because an agent published it
  (`weevils show`) or named it in the message that ends its turn. Caption, session and project come with it.
- **One item per session**, not per turn: the newest result replaces the previous one.
- **Test and headless sessions never enter** (`isTestBrief`, headless, sessions under weevils' data, weevboss's own).
- **Generated text is rare, grounded and capped**: it quotes what happened (titles, repos, counts) and is refused
  when it does not parse or repeats an earlier item (same Jaccard test as the optimizers).
- **Insights only state well-established facts** about things really present in the repo; the prompt forbids
  numbers and dates it is not sure of, and « more » lets the user dig.
- **The stream ends.** After the last item, one line says the user is up to date. No infinite filler.

### 2.3 Order and pace (`arrange()`, pure, tested)

Score = freshness × weight of the kind (alert > session question > mail > session result > boss > proposals > media
> improve > insight), unseen before seen. Then a pacing pass: never two items of the same kind in a row when it can
be avoided, a fresh media opens the stream when there is one, the proposals carousel sits around the third place,
one insight or milestone every ~5 items, alerts stay on top. On the device, the order is frozen while a finger is
down or the stream is moving (`isSettled()`); newcomers wait behind a « new » mark at the top instead of pushing
what is being read.

## 3. Server

### Which results reach the person

`server/foryou-outcome.ts` reads the last exchange, the matching request dispatch and automation run.
A finished process, a file count or a link to the task's permanent report alone proves no delivery.
Technical attempts, routine interruptions and failed automation runs stay in session history.
A significant unresolved impact appears once in plain language. An ordinary failure never prompts a retry decision.
A requested diagnosis can succeed with zero edits. A partial result names the usable part and its limit.
An open human choice takes priority over an earlier failed attempt.

The feed, earlier pages, counts and weevboss read the same projection. When the judgment changes,
the same session card reflects it. A successful handoff retires the earlier attempt from the projection
and keeps the delivering session's identity. Generated recaps carry source references so a late judgment
can retire obsolete wording. Older recaps without source references are never matched by title or time.
Installation evidence remains separate from the work outcome.

### 3.1 `server/foryou.ts` — the store and the sources

Class `ForYou(w, deps)`, built like `Optimizers`: JSON file `DATA_DIR/foryou.json` written tmp + rename, capped
(400 items, 14 days), `w.bump()` on change, main machine only (`ORCHESTRATOR`), everything testable without
`index.ts` (injected clock, `sys`, `memory`, `usage`, `infra`).

- **Recorded** (events, persisted): `session` results and questions (hooked where `notifyTransitions()` already sees
  working → idle/done/needs_user and `announceCuts()` sees a cut; the first pass after a restart stays silent, the
  store carries the history), `mail`, `boss`, `media`, `improve`, `insight`, `milestone`.
- **A session's questions are weevboss's reading, never its state** (D-47, r1320). A turn that ends on something
  that looks like a question (`server/session-questions.ts asksSomething`: a question to the person, or a real
  « Needs you: » line) is read once by the light model on the user's own AI: the brief, the last turns, the last
  message and what the person told weevboss since. It drops what is already answered or decided there, offers,
  the agent's own technical choices and things to try, and keeps only what is the person's alone (money, publishing,
  deleting, a taste choice, something only they know). `Session.openQuestions` carries what stays open (at most
  three, each with up to four answers); the session row never shows it. Each open question is one `session` card
  (`s:<id>`, then `s:<id>~2`, `~3`, `askKey`), alive while the question is open; a tap on an answer or a written
  reply goes back to the session with the question quoted. The same questions are blocking lines in weevboss's
  thread, their answers the card's. The reading is kept per message in `DATA_DIR/session-questions.json`; an
  unreachable model is tried again after ten minutes, three times at most.
- **Live** (computed at read time, `live: true`): `alert` and `proposals`. They disappear with their cause.
- State per item: `seen`, `gone` (dismissed or acted on), `moreText`.
- `feed(now, lang)` → `ForYouFeed { rev, items (≤ 60, arranged), pulse }`. `mark()` → `{ rev, unseen }` for the
  snapshot (`Snapshot.foryou?`).
- The result text of a session is its last assistant message (compaction preambles skipped, 600 chars). Remote
  sessions go through `detailAny()`.
- **« Done » only when it is live** (`server/foryou-live.ts`, r1252). A session's result, and a picture it posted
  (`media`, tone `result`), is read against git in the background (`ForYou.checkShipped`: at once when the result is
  written, then each minute from `index.ts`), never in `view()`. Its commits: the ids its closing words name
  (`commitsIn`), those made in the repository while one of its own commands wrote to git (a commit, a cherry-pick,
  a rebase, a merge…: `Transcript.gitWrites`, server/transcripts.ts `noteGitWrite`, each from the call to its result;
  the commits of those moments are read from git's own record, `git log --reflog`, whatever folder the session worked
  in and however quiet its command) and, only in a linked worktree no other session of
  this machine works in, the last ones made on its HEAD, all between the session's start and the card (a minute of
  slack); never the log of a main checkout, which also holds what other sessions merge into it (6 commits at most, git calls of 5 s at most; a session still at work is read once its
  turn is over). One of them on no branch that ships (`shippedRefs`), held by a local branch, pushed nowhere (a pull
  request merged on the host is out of sight), and whose changes are not already on a branch that ships by their
  content (`git merge-tree` leaves that branch's tree as it is: a squash, a rebase merge) → a merge is left; all on a
  branch that ships, in the repository this install runs from → `landedState`'s served check: the app not rebuilt,
  the server not restarted, or both. A commit that no longer waits for a merge and that no branch that ships holds (rebased or picked onto it under
  a new id) is read as the commit it became there: the one with the same author date and subject (`became`); one
  with no such twin (amended, dropped, squashed) says nothing. Every commit
  there, no commit, not a git folder, git failing or unsure, a session of another machine → nothing is claimed and the
  card is as it was: never hidden, never a failure card. The answer is kept on the stored item (`ship: { left?, shas?,
  cwd?, at }`, `shas` every commit still waiting); results of the last 3 days with something left are read again
  (their commits only) at most every 5 minutes while For you is looked at (`wanted()`), or at the first such pass
  after a restart of the server. Once nothing is left the card is a plain result by itself: the revision moves, no
  notification, not unseen again. Past those 3 days a card says nothing of what was left (`leftOf`): an answer no
  longer read could be stale. While something is left, `view()` puts it in the card's title (`lead`, catalog
  `server/i18n/foryou-live.ts`: « Ready, not merged yet », « Ready, not live yet: waits for a restart »…) and drops a
  leading « Done: », « Fait : », « Terminé. »… from its words (`withoutDone`, shared with `runLine` in
  `shared/run-line.ts`; words that were only the label go whole), so the card never says both; `postParts` draws the
  lead as the title and the outcome under it. No footnote, no badge. At the source, agents are told
  (`server/i18n/readable-replies.ts`) to head their report with « **Done:** » only once the person can use it
  (`weevils landed` for code), else with what is ready and what is left.

### 3.2 Routes (`foryouRoutes`, spread next to the other route tables)

| route | what |
|---|---|
| `GET /api/foryou` | the stream; also tells the curator the app is looking (`lastWanted`) |
| `POST /api/foryou/seen { ids }` | marks items seen (cross-device) |
| `POST /api/foryou/:id/dismiss` | removes an item |
| `POST /api/foryou/:id/act { action, card? }` | runs a button: accept / refuse a card (optimizer or tip), send a boss brief, resume a session |
| `POST /api/foryou/:id/reply { text }` | session → `w.send` ; boss → `sendMain(text, brief quoting the post)` ; mail → a mail to the author in the same thread |
| `POST /api/foryou/:id/more` | insight: a longer answer (`smart`), cached in the item |
| `POST /api/foryou/post` (local only) | `weevils post` |
| `POST /api/foryou/media` (local only) | `weevils show` |
| `GET /api/foryou/media/:id` | the bytes, with `Range`, video MIME types, auth cookie |

### 3.2b What one person reviewed (`server/foryou-results.ts`)

Hand-reviewed presentation of one person's own feed is their data, never the product's: it names their projects,
sessions and files. It lives next to the feed, in `<data>/foryou.json.reviewed.json` (absent by default: the feed is
shown as recorded), read again whenever the file changes:

```json
{
  "results":   [{ "key": "shop-alcove", "anchor": "<feed item id>", "projectId": "shop-app", "sessionId": "<id>",
                  "title": { "en": "The alcove", "fr": "L’alcôve" }, "intro": "One line about the piece.",
                  "final": { "file": "renders/alcove_l.png", "sha256": "<hex>", "at": 1794337730636 },
                  "media": { "ids": ["<media id>"], "names": "^alcove_[pl]\\.png$" },
                  "otherTitles": { "studio_p.png": "The studio" } }],
  "captions":  { "<media id>": { "title": "Outside the café", "description": "What the picture shows." } },
  "examples":  { "result": "<media id>", "clip": "<media id>", "poster": "<media id>" },
  "editorial": [{ "id": "<item id>", "kind": "improve", "source": "<the exact recorded text>", "text": "<the reviewed wording>" }],
  "intents":   [{ "cardId": "<item id>", "actionId": "a1", "brief": "<the action's exact brief>", "sessionId": "<id>",
                  "messageId": "<id>", "intentId": "request:<session>:<message>:<slug>" }]
}
```

- `results`: a verified result leads its card (`resultGroup`): the finished file (relative to the anchor's working
  folder) only while its bytes match the hash, the media of the same piece folded under it as history, the reviewer's
  title and intro in the app's language (a plain string is the same in every language).
- `captions`: what a picture shows, carried on the media (`caption`) and used by the in-card rails.
- `examples`: media the formats page (`/#formats`) shows first; without them it takes the latest picture and clip of
  the person's own feed.
- `editorial`: a wording corrected against its exact source; a later text is never overwritten.
- `intents`: a proposal tied to the request that already covers it, so it is not asked twice.

### 3.3 Media (`server/foryou-media.ts`)

`weevils show <path> ["caption"]` registers a file: it must exist under the projects roots, the inbox or weevils'
data, be an image or a video by extension and sniffed header, and stay under a size cap (image 25 MB, video 400 MB).
The store keeps `{ id, path, type, bytes, mtime }`; the route serves only registered ids, streams with
`206 Partial Content`, and never follows a path from the request. The calling session is the one that ran the
command (its `CLAUDE_CODE_SESSION_ID`…); only a caller that names none is matched by its folder, so two agents in one
checkout never get each other's files. A session weevils runs in its own pane counts as one even when its transcript
only comes through the SDK. Files shown by the same session within two minutes join one post only when they bring no
new caption: a new caption is a new post, with its own evidence and limits. Files cited in the closing message of a
turn are registered the same way (same checks, at most 4, dot-directories refused).

**Padded clips.** A browser recorder asked for a frame larger than the page at 2× or 3× density draws the page in
the top-left corner and fills the rest with flat grey. The shelf looks for that once per version of a clip (one frame,
`paddedArea`: the same neutral grey on the right and the bottom, both sides cut by the same factor) and records the
picture's part as `area`; the app sizes the mockup to it and draws the clip larger from the corner, so the picture
alone fills the screen, and the poster is cut to it. Any other clip, a dark app with an empty bottom included, is shown
whole.

**Mockups** (`shared/mockup.ts`, `src/ui/foryou-mockup.tsx`). In a post, every picture or clip sits in a mockup drawn
in CSS, sized to the post, on the post's own colour (no box around it): `phone` (an app on a phone, slightly turned,
with a stepped edge for its thickness), `browser` (a desktop window), `tablet`, `print` (a still or a render, a
lifted print), `cinema` (a clip on a screen), `pair` (a before/after it cannot lift into floating frames: the picture alone, nothing added around it), `board` (a diagram: its light panel floats flat on the post like a before/after frame, a small radius, a hairline and one soft shadow; no edge, no thickness, no tilt). The
shelf reads a still's pixel size from its header, so the mockup is sized before the bytes arrive; a clip's size comes
with its metadata. `pickMockup` decides: `.compare.` files → pair; `.diagram.` files → board; 2:1 or taller → phone (a longer
capture shows its top); wide and named like a screen (screenshot, capture, desktop, page…) → browser; 4:3 named like
a screen → tablet; otherwise print for a still, cinema for a clip. `weevils show <file> --mockup <name>` forces one
(kept for that file). The mockup turns slightly while the post is off-screen and settles almost flat in view
(transform only, nothing at all with reduced motion); the full-screen viewer shows the media bare.

**Clips play inline, on iPhone too.** A clip is muted as an attribute (React sets only the property; iPhone autoplays
only muted, inline clips), `playsinline` / `webkit-playsinline`, starts when it is under the eyes and pauses when it
leaves, and never sits in a 3D-turned block (iPhone may leave a video blank there): its mockup only grows in, flat.
Until it really plays, its poster shows (`GET /api/foryou/media/:id/poster`, its frame one second in, drawn once by ffmpeg into
`foryou-posters/` next to the shelf; without ffmpeg, the `#t=0.001` fragment shows the first frame) with the play mark
on it, so a clip is never a black box; a tap opens it full screen, with sound.

**Direct link** (`shared/post-link.ts`). When what a post shows lives at an address (a site, a preview, a page, an
app screen), the post carries it: `weevils show <file> "caption" --link <https://…> [--link-label "label"]` (and
`weevils post … --link`), or `weevils link <post id> <https://…> ["label"]` for a post already out (POST
/api/foryou/:id/link, this machine only). Under the title, a living link in the preview colours says the label, else
the address's host and path; a tap on the media opens it too (one of this weevils' pages in place, anything else in a
new tab) instead of the full-screen viewer. Only an http(s) address someone else's phone can open: localhost,
loopback, private networks, `.local` / `.internal` names and bare machine names are refused with a plain sentence.
Sessions and weevboss are told to pass it whenever their visual result has an address (`server/i18n/agent-tools.ts`,
`server/orchestrator.*.md`).

A theme to try is a link too: `--link '#theme=<id>'` (several: `#theme=a,b`). The post then offers « Try this theme »
under its title, keeps its own link, and is shown only once the running app has the theme (docs/themes.md, « Trying a
theme »).

**Before/after** (`server/compare.mjs`). A change shown as two states is one picture or one clip, made by
`weevils compare <before> <after> <out.compare.png|.mp4> [--crop x,y,w,h] [--crop-before …] [--crop-after …]
[--layout auto|stack|side] [--lang en|fr]`: the two states side by side on a calm, even neutral ground (#e6e6e4, like a
studio backdrop), generous even margins, each a fine mockup (12 px radius, a hairline edge, one soft clean shadow; no
thick border, no 3D block, no tag box) under a plain bold « Before » / « After » in weevils' type (« Avant » /
« Après » when the app is in French: `weevils compare` passes its language, `--lang` wins), both at the same scale,
cropped on the same area and top-aligned. Side by side unless a crop is wide (height under ¾ of its width: a desktop
shot, a thin strip): then stacked, so each stays big enough on a phone. Two clips become one clip laid out the same way,
both playing at once from the start (the shorter holds its last frame, the end holds a beat). The caption says what
changed, once; the picture carries no caption of its own. In For you the picture's ground never shows: its layout is
fixed (`shared/compare-layout.ts`), so the app finds the two frames from its size alone and floats them right on the
post's colour (foryou.tsx `PairFloat`), as wide as the post allows, each a window onto its frame (a clip: both halves
play the one file in step), with a small radius, a hairline and one soft shadow, under a bold « Before » / « After »
in the app's language and the post's ink. Frames of two sizes (`--crop-before` ≠ `--crop-after`) add one pixel to the
picture's width: For you then shows it whole, in the `pair` mockup (the picture alone: no radius, no shadow, nothing around it). `weevils show` refuses a file whose caption or name says before/after (or avant/après)
unless it ends in `.compare.png` / `.compare.mp4`.

**Diagrams** (`server/diagram.mjs`). Backend work (server, API, data flow, sync, security, automation) is shown as a
drawn diagram, not a screenshot of a terminal or code. The source is a mermaid flowchart, the subset agents already
write, with three additions: a kind per part (`:::phone`, `:::machine`, `:::server`, `:::agent`, `:::repo`,
`:::automation`, `:::data`, `:::cloud`, `:::person`, `:::page`, `:::lock`, `:::notify`; guessed from the words when
missing), `:::new` / `:::changed` / `:::gone` on what changed, and `==>` for a new flow; a `title:` front matter puts
a heading on top. `weevils diagram <flow.mmd> [out.diagram.png]` draws it, `weevils show
<flow.mmd> "caption"` draws and shows it in one go, `weevils compare <before.mmd> <after.mmd> <out.compare.png>` puts
two side by side under « Before » / « After ». The picture (redone 2026-12-07, the chunky style was rejected as
amateur): one light panel with no frame of its own (For you and compare float it), always top to bottom (a phone is
taller than wide). White cards with a hairline edge and a faint shadow, a fine icon from the weevils set in one
graphite ink on a pale tile, the label in weevils' type (Adwaita Sans, shipped with the app), thin grey flows with
rounded corners and small arrowheads. Rows are ordered so flows cross the least and run straight; a flow that skips
rows runs down a free channel and enters a card by its side; a loop is drawn upwards with its arrow at the top; two
flows between the same parts, one each way, become one line with an arrow at each end and stacked labels, each after
↓/↑. Every label sits beside its own line where nothing else is (never on a card, a line or another label, never cut:
it wraps narrower, then the gap grows). What changed wears one quiet accent, teal (OKLCH hue ≈ 192°, outside the four
link colours: nothing in a diagram can be tapped): a soft tint and a fine edge on its cards, its flows in that ink, a
small key at the foot in the app's language; a removed part is a faded dashed outline. No stickers, no spaced
capitals, no glow, no thick borders, no hard shadows. At most 8 parts, labels of 28
characters, no ids: the renderer refuses the rest with a plain sentence. A visible UI change stays a screenshot or a
clip.

**Evidence labels** (`shared/evidence.ts`). A result says how far it was seen working: *implemented* (« Built »: the
code exists, nothing seen running), *demonstrated* (« Shown working », with where: a clip, a screenshot, a test
server) or *verified* (« Verified », with the environment it was checked in, shown next to the label). The level comes
only from the structured `evidence` sent with the publication, `weevils show|post … --demonstrated "where"
--verified "environment" --limit "what was not checked"` (`{ demonstrated?, verified?, limits? }` on the routes); never
from the caption, the item's words, a commit message, a PR title, a branch name or the agent's « works / tested ». An
agent's media result without any is « Built ». Each `--limit` is kept word for word and always shown under the claim
(never folded, translated or summarised away); while one is open the result is never shown as verified (it stays
« Shown working » where it was checked). Later files joining an item add their limits, never remove one. The server
derives the label at read time and the app applies the same rule again; the curator passes an `[evidence=…]` tag
with every source line so a digest or a suggestion does not claim more than the evidence.

### 3.4 weevboss (`server/weevils-cli`, `server/orchestrator.{fr,en}.md`)

Two verbs, documented in both prompts: `weevils post "text" [--action "label::what to do"]…` (a word in the stream,
with optional buttons whose brief comes back to weevboss when tapped) and `weevils show <file> "caption"`. The
prompt tells it when: after dispatching several things, when something is worth the user's eyes, and to ask the
sessions it briefs to `weevils show` their visual results.

### 3.4b Decisions (2026-11-27)

The few choices that are the person's alone (spend, publish outside, delete, a matter of taste) arrive as one post,
not as scattered cards: `weevils decisions <file.json>` → `POST /api/foryou/decisions` (this machine only, never an
automation's run) → `publishDecisions()`. The post is a `boss` item of tone `question` carrying `decisions`
(`shared/foryou.ts` `ForYouDecision`): where each waits, a short plain question, and its answers (two to four to
tap, or a list to tick with `many`). Its title counts what is left (« 3 decisions for you », then « All answered »).
One such post is open at a time: publishing again adds to it, an unanswered decision takes the new wording, an
answered one keeps its answer; `drop` removes unanswered ones and `replaces` clears the cards the decisions stand
for. While a choice is open the post sits on top with the alerts (`arrange()`, `openDecisions`), is never cut by the
feed's size nor aged out by the app (`formatOf` → `action`); once all are answered it is a `note` in its place in
time.

A tap is `POST /api/foryou/<item>/decide { decision, choices }` → `decide()`. Only the person's own tap answers
(`origin === 'user'`: never loopback, a script or an agent). The answer goes into the session that waits as the
person's own message (`to: "session"`; a run of an automation is theirs from then on), or to weevboss with the
pick's hidden `brief`, the session and the ledger request it answers; that session's row then stops asking
(`core.ts question`). Not delivered: not recorded, the answers stay to tap. Where an answer goes and what a pick
asks for never leave the server (`view()` copies the readable fields only). In the app: `src/ui/foryou-decisions.tsx`
(answers as living links, the colours of an action in weevboss's thread, never a row of buttons; square boxes for a list), shared by the
classic app and next. Tests: `server/foryou-decisions.test.ts`, `src/ui/foryou-decisions.test.tsx`.

### 3.5 The curator (`server/foryou-curator.ts`) — generated content, on a budget

**Current user override:** the timed editorial reservoir is disabled by default after complaints about repetitive
voice cards. Existing `r:` cards are hidden even on reload. Generated summaries, mail and automatic proposals are
not automatically voiced; explicit personal posts retain voice. The queue remains private history, not publication.
The reservoir mechanics below describe the retired experiment, not an active two-items-per-minute promise.


One single-flight loop spends the model budget; publication has its own persistent queue:

- While the app has requested the feed within 30 minutes, a 30-second timer publishes at most one queued story.
  It never catches up with a burst after downtime. No model call is needed to publish an accepted story.
- `foryou-curator.json.reservoir.json` holds up to 72 stories, publication time, last refill time and the last
  300 published texts. Atomic private writes and stable item ids preserve the queue across restarts.
- At 24 stories or fewer, a batch can prepare up to 24 candidates, no more often than every two minutes.
  Candidates require a short title, a supported format, text of at most 600 characters and existing source ids.
  Sources are the user's saved goals and recorded results/media/insights. Unknown sources, ACKs, engineering
  notices and lexical duplicates are rejected. The prompt also forbids semantic repeats and invented events.
- Ideas, fictional mini-stories, questions, observations, supported before/after accounts and discoveries alternate
  where available. No image is fabricated or implied by a text-only story. Titles stay visible; transcripts start
  collapsed and audio does not change the card identity.
- A refill receives real exposure/removal signals. Seen means displayed, removed means removed: neither is a
  satisfaction score. There is no model-weight training, invented engagement metric or claim of learned taste.
- Stories expire after six hours or when a cited source disappears. An empty queue stays empty until useful
  candidates are available; two publications per minute is not a promise of unlimited daily output.
- Model calls still obey the existing quota gates and daily budgets: 60 full-mode calls, 120 relay calls and 16
  lean-mode calls, including other curator work. All counters survive restarts. Failures back off one hour,
  doubling up to twelve hours. Questions needing clear wording have priority over refill work.
- Generation requests use a provider JSON schema. Balanced JSON extraction and trailing-comma repair are local;
  truncated payloads are rejected. A proven malformed JSON/schema response waits five minutes, doubling to one
  hour; quota/auth/transport failures keep the longer backoff. Private bounded diagnostics retain failures without
  putting prompts or provider errors in the feed.
- A private `.incoming.json` beside the queue accepts an explicitly authored batch through the same source and
  deduplication gates. It is consumed once; it is not a public endpoint or an automatic source of filler.
- An operator-authorized `.retry-once.json` beside curator state can name the exact `expectedFailUntil` to probe
  after a repair. It is consumed once, spends the normal daily budget and still checks real quotas/authentication.
  Failure preserves the previous backoff; ordinary restarts do not clear it.
- Other producers keep their cadence: digest at most every five minutes after changes, improvement every twenty
  minutes, insight every ten minutes and at most one per repo/day, plus batched mail summaries.
- Prompts live in `server/i18n/foryou-curator.ts` (French and English). Generated items keep their language.

### 3.6 What the person looks at (`server/foryou-looks.ts`, `src/ui/foryou-looks.ts`) — 2026-12-15

The feed has one reader, and « seen » alone says nothing of time. So the app measures, on the person's own device,
what really stays in view and what is tapped; it is kept on this machine only, and decides later what is never
touched and can go.

- **The app** (`useLooks`, wired in `ForYouPage`). A sitting is For you on screen: its id (random), when it opened,
  a rough device kind (`phone`: a coarse pointer on a screen at most 900 px wide; else `desk`). A sitting goes on
  when the person comes back within 10 minutes, to the page or to For you closed meanwhile (the sitting is kept across
  its mounts); later, a new one starts. For each card that comes on screen (its `[data-fy]` element): its id, its kind
  (a talk's as `talk-<kind>`), tone, format, whether it carries a picture, its place in the list, and the milliseconds
  it was looked at: at least half of it in view, or crossing a thin band across the middle of the screen (it fills
  half of it, whatever its height), while the page was visible, For you the page on top (`shell.tsx` `isTopPage`),
  nothing covering it (`useCoversLooks`: next's side bar, a post's sheet) and someone there (a touch, a key or the
  wheel in the last minute: past it, time stops until the next one). Whether the last card of the list came on
  screen. Each tap, with what it touched: `picture`, `clip`, `link` (to the web), `action` (a button, an answer or a
  do-link, « take it to weevboss »), `option` (a talk's), `field` (a talk's field, « tap to answer », or the box of a
  post opened; once per card and sitting), `open` (a link or button to the session, the thread), `dial` (the mental
  age), `post` (the post's own head); « earlier » in a talk counts as nothing. A `data-look` mark says it where the
  class does not (the sheet of a post opened, `data-fy-sheet`, and its steps). Two IntersectionObservers (half a card
  in view; the middle band) and listeners for click, focus, touch/key/wheel (they only note the time), visibility, the
  page on top, the covers and `pagehide`: no work on scroll, no layout read, nothing counted while hidden, covered or
  left alone, nothing the person sees changes. A batch goes at most every 15 s while time is counted or a tap waits
  (a tab left open sends nothing more a minute after its last input), when the page is hidden or left (`sendBeacon`),
  and when For you closes. A card's kind and place go once per mount, then only the time added. An automated browser
  sends nothing.
- **The route** `POST /api/foryou/looks` (wired in `foryouRoutes`): only the person's own signed-in browser leaves a
  trace, the same test as « seen » (`boss-door.ts` `speaksForUser`: a cookie from the access code, never a capture's
  short sign-in, not automated). A capture, a script, an agent get the same `{ ok: true }` and nothing is written.
  The server cannot tell an agent driving the person's own signed-in browser (a browser extension, a real browser that
  claimed a device) from the person: that browser counts as the person, for looks as for « seen ». Agents capture For
  you with `weevils capture` (headless, refused).
- **The file** `DATA_DIR/foryou-looks.jsonl`, mode 0600, one line of JSON per batch (`{ t, s, at, dev, n, end?, cards,
  taps }`): ids and kinds, never a post's words; unknown fields are dropped. Bounded: 120 cards and 60 taps per
  request, 2000 lines and 1.5 MB per day, lines older than 60 days leave on the first batch of a day, and past 4 MB the
  oldest go until it is under 3 MB.
- **Never sent anywhere.** No route reads it back, no page shows it, nothing a model reads includes it (weevboss's
  context, the curator, the digest). What leaves the machine carries only its own folders: the weevbook and its vault
  (`DATA_DIR/weevbook`, the custom layer's `style.css` and themes), never the data folder's files.
- **Off**: `WEEVILS_LOOKS=0` in the install's settings (`weevils config set WEEVILS_LOOKS 0`, applied at once): the
  route answers `{ ok: true, off: true }` to everyone and writes nothing, and the app stops sending until it is
  opened again.
- **The reader** `weevils looks [--days 14] [--json]` (`server/foryou-looks-cli.ts`, this machine's file only): how
  many sittings, on which device, at what hours (the person's clock), how often the end of the list was reached; per
  kind of card (kind, tone, with or without a picture): how many came on screen (once per sitting), how many were
  looked at for a second or more, the median time in view, the taps by target; the five cards looked at longest; the
  kinds never looked at for a second nor tapped, and those looked at and never tapped.
- Seen stays the person's too: `POST /api/foryou/seen` marks posts seen and `POST /api/talks/:id/open` sets a talk's
  `seenAt` only for the same test; a talk is `opened` only by what speaks for the person (say, act, settle). Tests:
  `server/foryou-looks.test.ts`, `src/ui/foryou-looks.test.ts`.

## 4. App

### 4.1 Where it lives

- **Top band**: two small words under the logo row, `weevboss · for you` (the active one in full ink, like
  `.word.on`). The choice is remembered on the device. On « for you », the preview area shows the stream's first
  items as thin coloured strips (speaker · one line), scrollable in place; a tap opens the stream full screen. The
  field below always writes to weevboss. A dot on « for you » says there is something unseen. Sending never opens
  anything (the pinned invariant holds), and the thread preview stays mounted.
- **Full screen** (`Page { kind: 'foryou' }`): its head carries the same two words (« weevboss » closes the page
  and opens the thread in full), then one line of participants scrolling sideways: everything · weevboss · each
  outside author · sessions · media · ideas. One tap isolates a participant; the choice is kept.
- **Open thread** (band expanded): the two words stay, « for you » opens the page.

### 4.2 Look

Every item is a full-width band with its own `--c`; inner zones use `.tone`; nothing has a border, a radius or a
shadow. Colours: result → a green derived from `--fluo` readable in the four themes; question → `--h24` amber;
alert → calm, a question's look (never red, never inverted), one line, no « ! »; boss → `--agent`; mail → the author's colour, thin;
proposals → the auto palette (`propColors`), **always recognisable by the same trait**: a `+` glyph leading the
title and the ✓ × pair on the right, whatever the form (carousel of 2–3, one wide band, or a band with a reply
line when the proposal is a question); media → edge to edge, capped at 62 dvh, caption on a tone strip of its
context colour (green when it is a result); improve → a slow moving gradient (the one place colour goes wild);
insight → the project's colour, 1.375rem / 800 type; milestone → gradient-clipped type that shifts.

### 4.3 Motion and senses (the factory)

- **The line** at the top of the full-screen stream: a thin strip with what is turning now — stars spinning for
  working agents, counts for « delivered today », « waiting for you », auto tasks. It is the only thing always
  alive.
- Items enter with the house spring, staggered 40 ms for the first six; later ones fade up as they reach the
  screen (once).
- **An action leaves sideways**: accept, launch, dismiss → the band slides out to the right, the next ones close
  the gap (layout spring), a short « sent » flash where it was. Refuse leaves to the left.
- Video plays muted while in view and pauses outside; a tap gives sound and full screen. Images get a slow 1 → 1.03
  drift while in view.
- Unseen items carry the dot and heavier type; they are marked seen after 1.2 s in view.
- A light tap vibration where the device allows it (accept, send). `prefers-reduced-motion` keeps opacity only.
- The stream ends on « up to date », with the time of the last look.

### 4.4 Files

`src/ui/foryou.tsx` (page, items), `src/ui/foryou-top.tsx` (the two words, the preview), `src/ui/foryou-store.ts`
(fetch on `snap.foryou.rev`, optimistic act / dismiss / seen), `src/ui/foryou.css` (prefixed `fy-`),
`src/i18n/foryou.ts`, tests next to them. `AgentBand` gains the words row and the preview sibling; `Page` and
`PageView` gain `foryou` and `media`.

## 5. Steps (each one ends deployed)

1. **Foundation** — contract; store, sources without a model (session, alert, proposals, mail record, boss posts by
   verb), routes, media route and `weevils show` / `post`; app: words, preview, page, the nine renderers, reply,
   act, dismiss, seen. `npm run check`. Blank instance + isolated server on the real data. Deploy.
2. **Curator** — digest, improve, insight, milestones, the two summaries, budget and back-off, language. Tests with
   `fast.ts` mocked. Isolated server on the real data (real model calls, watched). Deploy.
3. **Feel** — the line, entries and exits, video behaviour, unseen, filters, the four themes, wide screens; demo
   world seeded with a stream; screenshots of every kind in light and dark; motion harness on the top-band scenes
   (no jump when switching words). Review by independent readers, fixes. Deploy.
4. **Close** — changelog, weevboss's prompt live, this plan updated with what was actually built.

## State on November 10, 2026 (evening)

Built, on `main`:

- **Step 1, live**: the store and its routes, the media shelf with `Range`, `weevils post` / `weevils show` and
  weevboss's prompt, the two words at the top, the preview, the full-screen stream with its participant filter, a
  renderer per kind, inline replies, actions. Checked on a throwaway server seeded with every kind, then booted on
  the real transcripts (which showed a wall of old cuts at first start: only those under 12 h now get an item).
- **Step 2, merged, live at the next restart of weevilsd**: the curator (`server/foryou-curator.ts`: digest,
  improve, insight and « more », milestones, « where the day stands » bars, one-line mail summaries) on its budget,
  and a voice per speaker (`server/foryou-voice.ts`). Session results are not summarised by a model: the band
  already shows project · title above the closing words.
- **Step 3, live** (app only): voice messages, bars that fill, the rolling counts of the line, exits over « lancé /
  envoyé / écarté », media kept whole, wide screens, the unread dot in the margin.

Changed after the first look on the phone (same evening): a session's result is **one line said in passing**
(`headline()`: no markdown, path, command or machine tag; the curator rewrites it in the first person when the budget
allows), the whole report and the reply unfold under it; the stream is **newest first**, so news always comes in
at the top (held behind « n new » while reading; only system alerts sit above); turns that ended in the last 24 h
before the stream listened get their item; the curator makes no call before the usage figures are known (one digest
was written blind at a start, at 90 % of the week).

Not checked yet, to do on a device or with real traffic:

- the texts the curator writes (no real model call was made while building: the prompts are untested on real
  data — read the first digests, insights and improve ideas and tune `server/i18n/foryou-curator.ts`);
- « resume » from the stream and a reply by mail through the real bridge;
- on an iPhone: the carousel against the page's swipe-back, muted inline video and its pause out of view, the
  audio of a voice message (unlocking on tap, the logo and an item silencing each other), the tap vibration;
- a running weevboss conversation only learns `weevils post` / `weevils show` at its next conversation.

Known rough edges: an image has no height until it loads (the server sends no dimensions), so what is below
shifts once; the « sent » band is white in the dark theme; the line wraps on two lines with four counts; a card
leaving the carousel shows no word; no per-author voice override; a session's `weevils post` is signed weevboss;
the stream is main-machine only (media of a secondary machine cannot be shown); the demo world of the
content repository is not seeded with a stream yet.

### Handover (November 10, 2026, Claude at its weekly limit — Codex takes over)

Done and live: human tone (curator prompts, alerts, figures, milestones), question cards read by a light model
(title + clear question + option buttons sent to the session; « not really a question » becomes a result), pace
(never twice the same sort in a row, newest first within 4 places), history of 4 days (backfill 40 per pass,
stream up to 160), auto tasks started / finished as items, curator modes: full (Claude < 85 %), relay (everything
through `codex exec`, `relay()` in `server/fast.ts`, 120 calls a day since), lean (haiku only up to 98 %, 16 a day).

Left: commits and deploys as items (git log of active repos, free); new proposals as an event; the weevboss band
asked by Scarville — logo a little higher and a taller thread preview when folded, and weevboss full screen must be the
same frame as « pour toi » full screen (same head « weevboss · pour toi », whole screen, no jump when switching):
today the open band is smaller than the page. Check with iPhone screenshots (folded, full screen, switching).

## 6. Checks

- `npm run check` (typecheck app + server, i18n, shell lint, tests) before every merge.
- Pure tests: `arrange()`, the store (cap, replace-per-session, gone/seen), media registration (path jail, sniff,
  Range arithmetic), curator (budget, back-off, parse, dedup), routes' trust (`post` and `media` local only).
- UI tests: the words row keeps `bands.test.tsx` green; preview and page render each kind; act → the item leaves;
  reply goes to the right route.
- Live: throwaway server from the worktree with its own `HOME`/`TMUX_TMPDIR`/ports (blank), then the same against
  the real data read-only-ish (own tmux socket, no weevboss), then a blank Docker instance (`FRESH_NAME=weevils-foryou`).
  Never `tmux kill-server`, never the live instance for a test.
- Deploy: rebase on `main`, fast-forward `main`, `heavy npm run build`, `systemctl --user restart weevilsd`, push.

## 7. Risks

- **Parallel work on main** (auto proposals, memory, softwares, fluidity, language, usage): small surface in shared
  files (`AgentBand`, `App.tsx`, `core.ts`, `index.ts`, `weevils-cli`), rebase before each step, never restore an
  older version of a file.
- **Cost**: the curator is a new spender; budget, usage gate and « only when looked at » are part of step 2, not an
  afterthought.
- **Privacy**: mail bodies and results now persist in `foryou.json` (mode 600, same place as the rest); nothing of
  it goes into push notifications or the snapshot.
- **Height of the top band** when switching words: both previews share the same box, so nothing below moves.
- **A running weevboss conversation** only learns the new verbs at its next conversation; the digest does not
  depend on it.

### Codex continuation — November 10, 2026

This section supersedes the earlier “left / untested” notes where explicitly covered below.

- Mixed mail/result batches now parse the entire batch, including batches containing only session results.
  Generated lines retain up to 220 characters, matching the prompt, rather than cutting them at 120.
- Model-written question buttons carry a fingerprint of their question and choices. A stale button is refused
  even if the same session is waiting on a different question. Late model answers cannot annotate a newer question.
  Choices still go only to that session; no live user session was answered during verification.
- Model budget is reserved after asynchronous preparation. “More” rechecks the current route after reading repo
  facts, uses its own mode rather than mutating the loop's mode, and shares each mode's persisted daily cap.
- Recent Git commits enter without a model: at most 12 commits per active local repo, 12 repos per pass, four-day
  horizon, every four minutes. Commit identities persist across restarts. Newly proposed auto tasks leave a
  history event as well as their live accept/refuse card.
- Vite writes `dist/build.json` with the commit and build time. The running server records that served build once
  per commit as a deployment event. This covers this weevils instance; deployments of other projects are not
  inferred from a commit message or an unverified session claim.
- The folded preview is 42dvh (formerly 34dvh), with less padding above the logo. The open boss thread uses a
  portal outside the transformed home stack, the same viewport and word row geometry as the for-you page.
  The composer retains voice input while the large logo is hidden in full screen. The stream overlays the thread
  when switching, and returning to the boss closes the stream.

Verification: full `npm run check`; regression cases for zero-mail and mixed batches, relay routing and persisted
counts, route changes during fact loading, competing requests for the last budget slot, stale questions and session
routing, and deployment identity across restart. Real Codex generations were reviewed against two recent session
reports and two real attention messages: one trust question with two choices, one non-question. Generated lines
were checked again after the 220-character fix. These were read-only probes, not replies to those sessions.
Chromium desktop (1280×800) and mobile (390×844) checks run against an isolated demo server with its own HOME,
tmux socket and ports (4291/4292), without production credentials. Screenshots and frame checks cover folded,
boss full screen, stream full screen and both switches; no JavaScript errors. Actual iPhone/Safari audio,
keyboard and swipe behaviour still require a device check. Review artifacts are temporary under `/tmp/foryou/`.


### Locale preserves the feed (2026-11-11)

The selected app locale changes presentation, never membership. Recorded IDs, timestamps, read/dismissed states, registered media and action destinations remain authoritative and unchanged. Original wording stays in `foryou.json`; `foryou.json.translations.json` keeps source revisions and validated French/English variants. The UI labels pending/unavailable translations and offers original wording. Mail bodies and quoted user words remain originals; project proper names are protected.

Translation work runs through the existing curator budget/provider/backoff, in batches of up to eight cards, without publishing items or synthesizing speech. Changed source text creates a new cache revision; an answer for an earlier source cannot overwrite it. Presentation variants never replace server-side action instructions. Switching locale during an HTTP request discards the stale response and requests the current locale. Existing editorial-notification and no-automatic-voice policies remain in force.

### Installation status of fixes

Self-improvement results separate the publisher's observation (preview, testing environment and limits) from this
installation's component revisions. A running project, a published address, tests or a merged commit alone never
establish that a fix is included. The affected app builds and running server revision must include its changes.
A frontend/server split stays pending. Inclusion does not establish physical-device review or optional-feature activation.

The card leads with the change and, when supported by the report, a short explanation of how it works.
A single status line distinguishes a preview, preparation, verified inclusion and unknown availability.
The report, author and evidence remain intact. Automatic recaps with no component source stay unconfirmed; proximity
or similar wording never assigns a source. Status is projected after editorial/localized wording, so a cached headline
cannot upgrade it. Generated headlines and summaries participate in translation revision keys too.

Old, uncertain and positive checks retain their revision identities and are revalidated in bounded background passes
while the feed is viewed. Positive disk caches require a new check after restart. A changed report invalidates its
check; no new publication, manual feed repair or maintenance list is required.
