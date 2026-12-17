# weevils next — how it moves and what it shows

The one reference for weevils next, the interface every install opens (folder `next/`; the classic app stays one address away, `?ui=classic`). Every
remark is checked against this page before any code changes. A remark that contradicts it changes this page first,
once, and the code follows. Behaviour is never flipped back and forth.

## Navigation: one model, like iOS

- **The base screen is weevboss**: its thread, or For you beside it (the words « weevboss · for you » at the top).
- **The side bar is a drawer from the left**; its veil covers the screen to the very bottom edge (installed on a phone too). The ☰ button or an edge swipe opens it, and the edge swipe works on
  weevboss's screen only. It follows the finger. It closes past 38 % of its width or on a fling, and a tap outside it
  closes it too, as does Escape on a computer's keyboard (2026-11-23).
- **In the side bar, a project's name folds its sessions away or brings them back.** The fold opens and closes with
  the app's own motion (`Collapse`) and is remembered, as on the classic home. Its « / » and « > » keep their own
  taps. In the weevils block at the top, the logo opens weevboss and the name folds, like every project's name
  (2026-11-21; this replaces « the logo and the name open weevboss »).
  The **Autonomous** section (what runs on its own; it was « Automations » until
  2026-11-21, docs/automations/PROTOCOL.md) folds the same way, from its name. Its rows are one colour, a gentle staircase: each row
  one small tone step from the one above, like the stacked blocks of the weevils logo; no lines, no gaps, no shadows.
  Its last row runs straight into the settings below: colour alone separates the bands, never a strip (2026-11-22).
  A « + » right of its name, in the column of the projects' « > », makes a new automation and opens its talk, as the
  app's drawer does.
  **Settings** fold the same way, from their name: folded to their one band unless this device last left them open
  (2026-11-23), in both apps. Their name is regular weight, like Autonomous: bold in the side bar means active.
  **A repo row** carries a thin square repo mark in the weevils logo's column, its name under the « w » of weevils.
  **Autonomous** and **Your factory** are laid out the same way (2026-11-23): their icon in that column (the loop; the
  factory), their name under the « w ». A project shows that it works by its star, on the right, in one column just
  left of its « / »; Autonomous by its own icon alone, which lights up and turns while anything in it runs.
  Their names are lowercase wherever they are drawn, « autonomous » and « your factory », as « weevils », a repo's
  name and « settings » are: the side bar's bands and the kicker of the pages they open (2026-11-23).
  **Settings** wear their own icon in that column too (three thin rails with square knobs, 2026-11-23), their name under
  the « w » like every other band's; the gap between an icon and its name stays as it is (not tightened).
  Every folded band (weevils, each repo, Autonomous, settings) has one and the same height. The side bar ends with
  its last band: under it, what is behind shows through, never a filler band (2026-11-23).
- **The top of the side bar: your own column, and weevils' on its author's install** (2026-12-07). Everyone's first
  column is their own: their photo where weevils' logo stands (their file `~/.config/weevils/avatar.png`, else their
  GitHub picture, fetched by weevils itself; with neither, the first letter of their name in a thin circle), their name
  as they set it (`WEEVILS_OWN_NAME`, else their own name), in weevboss's colour. Built like weevils' block: the photo
  opens weevboss's conversation, the name folds, « > » opens « Just for you » (what is theirs alone on this weevils:
  memory, their requests, their automations and pages, their look; it lives outside the code, so no update touches
  it), « / » opens their files (2026-12-08) in the repos' own explorer: this install's config folder
  (`~/.config/weevils`) and their own layer (`custom/`), read-only, each file under a rule decided by the server
  (server/own-files.ts): their layer, weevboss's memory and their photo open; a settings file (`env`, its backups,
  `service.conf`) shows its names only, every value masked; a key, a token or any file weevils does not know shows
  its name only. The machine's explorer still never opens that folder. « + » starts a conversation with no repo, and
  those conversations are its rows while they work. On weevils'
  author's install (`WEEVILS_AUTHOR=1`, a setting of the install, never a name in the code) the « weevils » column
  stays on top as it was — weevboss and weevils' own repo, what goes to next and then to a release — with one quiet row
  under its name, « 1.0 released · 3 waiting on next », and its page opening on the version out and the changelog's
  headlines waiting on next; their own column comes right under it, its photo opening their page (weevboss is
  weevils' logo above). Anyone else has one column at the top, their own: no product column.
- **An automation row always opens the automation** (2026-11-21; page redone 2026-12-07, replacing the flip between
  an overview and a blue talk). Once accepted, it opens on **one page**, in the autonomous colour, in the centred
  column of every page: the page's own head (its back to « autonomous », its name, what it does in one sentence),
  then four facts, a label each and the fact in plain bold: **State** with its switch (« On », « Paused »), **When**
  (« Every day at 8:00 », never a window of minutes), **Next run** as a real time (« Tomorrow at 8:00 »; else what it
  waits for in plain words, « As soon as the computer is free: a run was asked for now », never « machine busy »,
  load, priority or heavy), **Last run** (what it said, when, and « See the results », a look link). Earlier runs in
  a quiet fold. Then **Conversation** (an open link, blue, with one line saying why): the session where it was made
  and coded (Optimizer.origin, shared/auto-origin.ts: the session that mentioned its id first, among those open when
  it was created), to see what was done and keep shaping it there; made from the app's own talk, that talk. It
  opens as a page of its own pushed over the overview, in the same colour and frame, its back the overview again,
  up to date. Delete last, small, in the tap colour (a grey line read as a caption and was never found, 2026-12-17),
  asks once in place. Paused or stopped, the facts rest
  calmly dimmed. A draft or a proposal opens on the app's own talk page.
- **Autonomous lists what works first, then the newest made or changed** (2026-12-07): a new or just changed
  automation is at the top of the band and of Your factory's Autonomous, never buried at the bottom; a run is not a
  change (next/src/auto-state.ts autoOrder).
- **Your factory** (2026-11-23; drawn « your factory », lowercase: briefly « factory » the same day, back to « your factory »): one band right under Autonomous, the same height, the same staircase, folded until
  opened (and remembered). Open, it holds four bands, each one tone step below the last: **Machines**, **Intelligence**,
  **Projects**, and the global **Tempo**. A level's name unfolds its own bands the same way (one per thing, a step
  further in), its last band a « + ». No section titles, no boxes, no buttons beyond the switches. Nothing in it is bold (2026-11-23): its levels, machines, Tempo
  and projects read in regular weight, their order told by size and colour alone. Each level wears a small solid mark
  left of its name, in ink, the weight of the Claude and Codex logos, in one column (2026-11-23): a graphics card
  (Machines), a brain (Intelligence), GitHub's mark (Projects), a lightning bolt (Tempo).
- **Pins: you choose what is in the side bar** (2026-11-26). A drawer pinned in it wears a small thin pin between its
  icon and its name (the name never moves); unpinned, the pin is gone. **weevils, Your factory and settings are always
  there**: never pinned, no pin on them, no switch for them (2026-11-27: settings was a drawer for a day and one stray
  tap on its pin took it away, with the way back to everything; a choice kept for it from then is ignored). **A repo
  is in the side bar only while it is pinned**, whatever its conversations do; it stays in Your factory's
  **Projects**, one pin away (its pin there pins it with the app's pin, or takes it out). autonomous and pages (shared/drawers.ts; never
  touched, each keeps its own rule: autonomous while it has automations, pages always) are not listed there. **Each is either its own coloured band in the side bar (pinned) or, out of it, a category of Your
  factory like Machines or Projects** (« Autonomous », « Pages »: the same band, the same fold, which opens its
  automations or its pages with their « + »), with the small pin in the column of the « + » and « > » of the bands
  around it; a tap on that pin puts it back in the side bar, in its colour, and it leaves Your factory (2026-12-02:
  « ça devient une catégorie à part entière… quand tu épingles, ça prend une couleur attribuée et ça rentre dans les
  grosses colonnes, quand tu désépingles, ça se retransforme en ce petit truc »; before that, rows at the end of
  Projects, then green bands under Your factory's name, both refused). autonomous with no automation yet, left to its
  own rule, is such a category too. In the side bar, their pin shows on hover on a computer and always on a phone
  (the one way a phone takes them out).
- **One pin for every category of Your factory** (2026-12-07: « je veux le mettre sur toutes les catégories factory…
  avec une nouvelle couleur quand tu épingles »). Machines, Intelligence, Projects, Sessions and Tempo have the same
  pin as autonomous and pages (next/src/pin.tsx, the one component): pinned, the category leaves Your factory for a
  band of its own colour in the side bar, above Your factory, what it holds folded under its name; its pin there takes
  it back. Never touched, they stay in Your factory. The pin is thin, in the band's ink, while what it holds waits in
  Your factory; pinned, the same thin line around a body filled with the « do » tap colour (docs/LINKS.md). No box,
  no label. A repo of Projects has that pin where its switch stood (« tu n'allumes pas ou n'éteins pas un repo »): the
  switch did exactly this, a repo in the side bar or out, so nothing else changed. Real on/off switches stay
  switches: a machine on or off, an AI enabled or not.
- **The pin shows on hover only** (2026-11-30). On a computer a drawer's pin appears while the pointer is on its row,
  and one tap on it takes the drawer out, with no label nor question. A phone has no hover, so no pin there for a
  repo (its pin in Your factory's Projects unpins it); the bands that came from Your factory keep theirs shown on a
  phone. Whatever is out of the side bar is in Your factory with its pin: that is always the way back.
- **No requests band in the side bar** (2026-11-27; it stood under weevboss's head for a day, never asked for). The
  list of all requests opens from its line in the settings band, with the open count, as before.
- **One row per automation in a project's band** (2026-11-26). The runs of one automation are one row under the
  automation's name, with « · N runs » after it (« Price watch · 5 runs ») and, under it, what came out of its newest
  run and when (while a run works: what it is doing; while one waits for you: what it waits for). A tap unfolds its runs,
  the newest first, each under its own title, and each opens its own session; the fold stays as you left it while the
  app is open. A fold holding a run that waits for you opens that run on the first tap, and is left unfolded. An
  automation with a single run in the band is a plain row under the automation's name: a tap opens that run. A run
  you wrote into is yours: a row of its own, under its own title, for good. « N done » counts rows after folding: an
  automation takes one place, whatever its runs (next/src/side-rows.ts).
- **Session rows read like a mailbox** (2026-12-17, r1319, D-55; replaces « a finished session that still asks »,
  2026-11-26). A band's rows come newest first, whatever their state: a row at work is placed by when its turn started
  (it holds still while it reads and writes), any other by its last move, so one that just finished comes up like a
  message that just arrived. Bold: at work, waiting for you (with its coloured band), or unread, it wrote since you
  last opened it on this device (next/src/unread.ts; the first time a device follows it, everything already there is
  read). On show: what works, waits, was cut, and an unread finished row for a day or until opened; the rest is behind
  « N done », newest first. The open session's row keeps its place. No row carries a question mark (D-47): a finished
  session whose last words ask something is plainly done; weevboss reads that conversation and brings only what is
  still open to his thread and For you, one card per question (docs/foryou.md, « A session's questions », r1320).
  An automation's row is never unread: its line and For you say what its runs brought.
- **A conversation started with no repo is never a project** (2026-11-27): no band of its own, no pin, never in
  Projects. Its rows sit in the person's own column at the top (2026-12-07; before, under weevboss's head): rows exactly like a project's (its sign, its title, what it waits for), only those the person really started,
  with something in them (never a test run in a temporary folder, an automation's run, an empty one), and recent or
  still open (touched in the last day, working, or waiting for you). After that it is in Your factory's Sessions only.
- **Never empty**: a repo is pinned once, the first time it shows up in use (the last 3 days), never again after it
  was unpinned (server/auto-pins.ts). An install where repos were already pinned keeps that choice for what was
  already there. A fresh install with nothing pinned and nothing switched off pins the person's three most recently
  pushed GitHub repos once (one per product, never weevils' own nor its storage), so a new user sees their real
  projects at once.
- **Projects in Your factory are the person's repos**: those weevils knows, then their other GitHub repos, the most
  recently pushed first (eight, the rest behind « + »), each with its switch; never a conversation.
- **Sessions** (2026-11-26): a fifth level of Your factory (a speech bubble), every session, the most recent first,
  one band each in its repo's colour, its title and its state in a word; a tap opens it. Bands of one repo in a row
  are told apart by tone alone, the Autonomous staircase going up three steps and back down: never a line or a strip.
  - **Machines** (made minimal 2026-12-01): the active machines only (they answer, or are being plugged in, and are
    switched on), one band each: one plain glyph of its kind (a computer, or a server), its name (hold it to rename
    it in place) and on the right a plain rectangular switch. Off: nothing new starts there (sessions, automations);
    with agents at work, one short line asks first and they stop. While agents work on it, its glyph slowly moves
    through the colours. The others fold behind one quiet line, « 2 inactive », each saying why (offline, off). The
    level's own mark is a plain screen. No health bar, no « tests and builds » line, no on-demand block there (that
    setting, `WEEVILS_ON_DEMAND`, still works; weevboss sets it). « + » asks one thing, a computer or a server, and
    shows the way in right there: a computer, the one line to paste in its terminal (made on the tap, one tap copies
    it; it shows up by itself); a server, its address and the password its host sent (a masked field), « Connect »,
    and weevboss's screen shows weevils going in and installing; « No server yet? » brings weevboss's three picks.
    A tap on a machine opens **its screen** (never an empty conversation): at the top, one sentence on how it is doing
    now, its first words in the app's living colour (busy: the colours turning; calm: the working green; nearly full:
    orange or red), read from its own figures and the sessions at work on it (next/src/machine-line.ts: off, away
    since when, Claude not signed in, disk, memory, processor, busy, calm; never a figure it did not give), with the
    machine's own measured advice under it when nothing more pressing is said; then its live figures set large and heavy (weevils’ 800 weight, the % and units in the same weight, 2026-12-02: never thin)
    (processor, memory, disk, sessions at work, awake for), then its facts small, label over value (kind, system,
    processor, place, how it is reached, host name), its host's dashboard last. Type only: no box, no card. Offline:
    why and since when, and the line that brings it back. « Conversation » in the head flips to its own conversation
    (the field, then the app's session page run on that machine), the machine's glyph there flips back, as an
    automation's overview does.
  - **Intelligence**: one band per subscription or API key switched on, its provider's logo in monochrome (the app's
    own), its plan, and a switch on every band (2026-12-07: Claude too, like the others). Claude or Codex off: no new
    work goes to it, weevboss and new sessions go to the other connected AI (weevboss moves there quietly, no message,
    and comes back when it is switched on again), nothing is signed out or deleted, sessions at work go on. A key off:
    taken out of weevils' environment, never deleted. The only AI switched on keeps its switch on and locked, with « Your
    only AI » beside it. Your other Claude accounts follow Claude's switch. Those switched off fold behind one
    quiet line (« 2 off »), as the inactive machines do. A tap on a subscription opens the app's subscriptions page.
    « + » unfolds what can be added (another Claude account, Codex, the API keys missing); a tap brings weevboss's
    screen: a sign-in through weevboss, a key only ever in the masked field. How agents work (on their own or asking
    first) moved to Settings (2026-12-01).
  - **Projects**: one band per project weevils knows, in its own colour with the repo mark, and its pin (a switch
    until 2026-12-07): filled, it is pinned (the app's own pin) and stays in the side bar even with no conversation;
    thin, it is out of the side bar at once, whatever its conversations are doing, and stays out (on every device)
    until pinned again (2026-11-23: it no longer comes back by itself while one works). The pin and the side bar
    change the moment it is tapped. The list keeps a fixed order (weevils' own block excepted) and an unpinned
    project stays in it, dimmed, to pin it back. A project never touched shows while it has conversations. « + »
    unfolds the other repos of this machine, each with the same pin.
  - **Tempo** (rebuilt 2026-12-14, docs/product/tempo.md): the mode's icon and name, four square cells (Standby to
    Max) filled up to the mode in use, each filled cell denser in ink than the last; one bar under them (the main
    meter, the mode's line, today's room in stripes) and a dot per seat of the machines online. A tap on a cell shows
    its line on the bar for a moment, then takes it; a tap on the mode in use pauses (nothing filled). Holding the bar
    shows one bar per meter and the month's money cap (± 10 $). No slider, no drag, nothing locked.
  Machines, subscriptions and Tempo then leave next's settings (the classic app keeps them there).
  **Projects** lists products, never folders (2026-11-23): one band per mother repo. Clones and worktrees of the same
  remote, and a product's « <product>-<part> » repos, fold into it; an automation's folders (auto-…) belong to
  autonomous and never appear; a folder that is not a git repo is not a project (server/projects.ts motherRepos).
  Each of its bands carries its pin (in the side bar or not), then the side bar's own « / » (its files)
  and « > » (its page, empty until something is asked there) in the same places as on a repo's row (2026-11-23).
- **A project's « > » is its requests, one column** (2026-11-21). One band per request, the Automations
  staircase (one colour, one small tone step per band, no lines, no gaps, no shadows). A band is a short title, a
  small star before it while its session works (the star's place is always kept, so titles never move), and a small
  bar for how far it is (not started, sent, being worked on, came back, done: facts, never a guessed percent). What
  runs now sits on top, then what needs you, then every other request ever asked, the newest first, whatever its
  state; nothing is folded away (2026-11-26: until then a request that needed you sank under every newer one). Two
  states are said in words in place of the bar (2026-11-26): a request that waits on you says « needs you », and one
  where nothing moves any more (no progress for a day, or its session is gone) says « paused » and for how long
  (« paused · 1d »), quieter. « needs you » is strict (2026-12-02, `shared/request-chip.ts`): only a session waiting
  on you right now for that very brief, or a report that leaves you a real decision of your own while its session
  still exists (money, publishing, deleting, a choice between options, keeping or undoing what was done in your name;
  `decisionLeft` in `shared/run-line.ts`, read on the words, no model). A restart, a sign-in, a try on your phone, a
  technical step or a question already overtaken keeps the bar of work that came back; a question you asked yourself,
  once it came back, reads « answered » with a full bar, quieter. Titles are written in the language the app shows
  (titles in another language are written again, twenty a tick). What runs and what needs you is always drawn: the list pages
  only the rows after them (« earlier · N » counts those alone), so a request just asked is never hidden behind the
  ones that wait.
  A tap opens a request in place (the whole sentence, your words, where it went, what came back, done / drop). No
  conversations on this page: they stay under the project in the side bar. It is the classic app's
  own column (`RequestColumn` in `src/ui/requests.tsx`), the same on its project page and its page of all requests.
- **A For you post's step always leads somewhere** (2026-11-21, after « Look » did nothing on an automation's post):
  an automation opens on its own page; weevboss's thread brings weevboss's screen, on its thread; « the automations »
  opens the side bar on its Autonomous section, unfolded. The rule is the app's (`src/ui/foryou-open.ts`); what next
  does for the two that are not pages is written once in `next/src/reach.ts`, and tested. A destination next cannot
  reach draws no button.
- **For you on a computer: each post's conversation beside it** (2026-12-02, « une traduction du flux de la
  conversation directement à gauche du post … une petite box en bas pour discuter »; `next/src/fy-side.tsx`). From
  1000 px of For you's own pane, the posts step a little to the right and the room freed on their left holds the
  conversation behind the post being read: its session, or weevboss's thread when the post's reply goes to weevboss
  (a mail, or a post with no conversation, leaves the left empty). Plain floating text, no bubble, no box: each
  speaker's name small and bold over their words, your own words in bold, the agent's with their structure (the app's
  Prose), the latest 30 messages, fading out at the top; its working mark at the end, then the post's own choices as
  coloured links. It wears the post's colour (its deeper step, weevils' gradient drawn at the stream's width), so the
  post and its conversation read as one; it cross-fades to the next post's as the stream scrolls. The post being read
  is the one under a line in the upper third (the first post at the top, the last at the end), picked once the scroll
  settles; it holds while its box has words, and a tap on a post's head brings that post's conversation, the box
  ready to write in (this replaces the sheet there; a post with no conversation still opens its sheet). Its head, the
  conversation's title and a chevron, opens it whole. At its foot, the app's own box (stop sign, mic, files), with no
  band of its own and one line tall until you write more. The first word about a post goes the For you way (its
  session gets the post quoted on top; weevboss gets the post as context), the next ones are the conversation's own
  messages; each shows at once and its answer comes into the flow. A phone, or a pane narrowed by side talks, keeps
  For you exactly as it was.
- **Backend stays out of the side bar**: the « auto » folder (where automations without a repo run) is never listed;
  A conversation started with no repo is a row of the side bar's strip while recent (2026-11-27). The automation loop shows only on the automation that
  runs and on the conversation it works in, never on a project nor beside the Autonomous name (2026-11-23).
- **Anything you open is pushed in from the right edge**: a conversation, « / », « > », a file, a photo, a session
  from a page. It does not matter where it was opened from (the side bar, weevboss's thread, For you or a page).
- **Back pops it out to the right edge**, with its chevron or with a swipe right that follows the finger. It uncovers
  exactly what was under it. If it was opened from the side bar, the side bar is there again, as it was.
- **weevboss alone moves vertically** (and the conversation opened last, from its strip on weevboss, below). Over a session, weevboss is a strip at the top. A tap or a pull down on the
  strip brings it down over the session, with the session's colour fading through it. The « weevboss » row in the
  side bar does the same.
- **The conversation you opened last is a strip at the top of weevboss's screen** (2026-12-01): weevboss's strip over a
  session, mirrored. Same height, its repo's colour, its live mark (the green star while it works; no question mark,
  D-47), its title, the arrow down; the sky sits under it. It moves like weevboss's strip, never from the side: a tap or a
  pull down brings the conversation down over weevboss (the same spring, the same 30 % / fling rule, weevboss's colour
  washing through it from its leading edge, weevboss easing back under it), and weevboss's strip is then above it as
  usual. Its back chevron sends it back up into its strip; a swipe right still takes it out to the right with the
  finger. « Opened last » is what really came on screen on this device (the session layer or a session page), never
  guessed; weevboss and side talks are not sessions, so never there. Archived or gone: the one opened before it.
  Nothing opened yet: no strip (next/src/recent.ts).
- **weevboss · for you** slide sideways, the way the words read: For you comes from the right.
- **One motion for everything**: the app's page spring (`spring` in src/ui/bits.tsx). The directions are written once,
  in `next/src/moves.ts`, and its tests pin them.
- **Reduced motion**: nothing slides. Every screen simply appears.
- **Inside a conversation, one standard** (2026-12-14, « it's just blocks that arrive »): how a thread moves — your
  message leaving the box, the line at work, words coming in, a reply landing, what arrived while you read above —
  is written in [conversation-life.md](conversation-life.md) and lives in `src/ui/convo/`, the same for weevboss's
  thread, a Claude or Codex session and a side talk. Nothing in a thread unfolds in height any more (this replaces
  the app's `Appear` there): what arrives is at its full height at once and settles from just under its place. The
  page spring above stays the one motion of screens; a thread's own moves are short, flat and never overshoot.
- **A whole reply's « copy » is not on every paragraph** (2026-12-14): it shows under the pointer on a computer, and
  while a finger is held on the reply on a phone. **A session where only you and its agent talk names nobody** (its
  head says who answers; the lone « claude » over a reply was noise); the agent is named only where its words follow
  another voice's (weevboss's brief, another agent), never after your own bubble.

## What a conversation shows: the classic app's own components

- **A session** is the classic app's session page (`pages.tsx` SessionPage), and no copy of it. That gives:
  - tool activity titles;
  - questions and approvals with their buttons;
  - pause and error lines;
  - the short line of weevboss's briefs, with the full brief one tap away;
  - photos;
  - the composer, with dictation and files;
  - the app's stand-ins for sent messages (`src/ui/pending.ts`).

  The classic app shows the same view, threads on or off (PR #39).
- **weevboss's thread** is the classic message list (`Messages`), with its own setup buttons and working line.
  - Next adds only one thing: a stand-in for your message while it is sent (`next/src/pending.ts`). It ends when the
    server's copy arrives, even when that copy carries a photo, a file or weevils' context.
  - During the onboarding's sync, a small line under weevboss's words grows by itself (« 35% on your GitHub », the
    app's `SyncLine`) and is gone when done (docs/spec/07-vault.md « The onboarding »).
  - A message of yours whose session waits for your OK (❓) has one living link under it, « … is waiting for your
    OK », that opens that session at its question (`bits.tsx` WaitingOn, both apps).
  - A setup question (a key to paste, an address, a choice) turns the box itself (2026-12-17, `setup.tsx`
    SetupComposer): the theme's ink becomes its ground, its first line names what is asked and the page that makes it,
    the masked field takes the width, its own row holds cancel, paste and the arrow. Nothing lies over it: the find
    signs leave while it is there. Saved or cancelled, the ordinary box is back.
- **Who wrote it, in a session** (the server's author field, never a guess from the words):
  - the session's own agent (Claude, Codex): plain text on the page, no box, its name small above;
  - you: a tinted band reaching the right edge;
  - anyone else prompting it (weevboss, another agent, an automation, a bot): the mirror of your words, a band
    against the left edge, in that author's colour (weevboss's own, an automation's band colour under its name: it signs
    its own brief, 2026-11-23; or the author's stable colour, readable in every theme), its name small at the top (2026-11-22: only your own words sit on the right; this replaces « on the right
    exactly like your own words » of 2026-11-21).
  - the brief weevils itself writes to start an automation's run (rules for the agent, its worktree, what the command
    may do) is plumbing, never a message to read: one calm folded line in its place, « Night lens started · automatic
    night task » (« automatic task » when it is not a night one), in the app's language; the whole text opens only on
    a deliberate tap on that line, as quiet detail (small, no band), like a tool's details. Past and future runs alike,
    on any machine (shared/auto-brief.ts reads the brief's own opening words, on signed messages only: a message the
    person wrote is never folded) (2026-11-27).
- **Order**: messages are always shown in the server's order, each reply under its message. A stand-in only ever
  sits at the end and never stays once the real message is there.
- **Motion in a thread** is the classic app's own (`Appear`): a new message opens in place at the bottom. The scroll
  stays on the latest message unless you scrolled up to read.
- **Photos you sent** are a small rounded thumbnail in your message; several sent together sit side by side in one
  row that scrolls sideways (2026-11-21). A tap opens the app's photo viewer, pushed in like any screen, where a
  swipe goes from one photo to the next. The same thumbnail (bits.tsx `UserPhotos`) in weevboss's thread and in every
  session, from the moment you send (2026-12-02: a session's bubble said « (photo) » until the agent's copy came, a
  long while when the session had to resume first); a session on another machine has its photos read from that
  machine through weevils (`/api/attachments?…&session=`), never a path of this one; a photo since deleted leaves no
  broken picture.
- **The side bar's bands meet directly and run to the screen's edge** (2026-11-23): no scrollbar strip on a
  computer, no strip of a band's darker base under autonomous or pages, no line or gap at any boundary (weevils, the
  repos, autonomous, pages, your factory, settings). Depth comes from the bands' own tones only.
- **A page on its way shows the weevil, never a blank screen** (2026-11-23): the weevil itself, big and centred,
  doing little jumps from the very first frame (no delay before it shows), gone the moment the content is there; its
  faces the logo's, its shadow a flat block; with reduced motion it only breathes. Requests, a session, a thread, a
  conversation, a software, memory, repos, a chat's history. Big answers from the server come gzipped, and the list of
  requests read once opens at once on the next page that shows it.
- **A conversation never opens blank while its history exists** (2026-12-02, « pk la conv a sauté »: on a weevils
  answering in 10 to 16 s, a conversation opened, and opened again after each reload, on its title and « done » alone).
  The last thread each conversation showed is kept on the device (the 8 opened last, their last 80 messages, bounded in
  size; forgotten on signing out), and the conversation opens on it at once; the fresh one replaces it when it comes
  back. With nothing kept, the weevil shows while it loads. A load that fails, or is still unanswered after 30 s, keeps
  what shows, adds one plain line under it (« Not up to date: the latest messages didn’t load. Trying again… », or with
  nothing kept, the session's last message and « This conversation didn’t load. Trying again… »), and is tried again
  on its own (2, 5, 10, then every 20 s), without waiting for anything to move. An empty answer never wipes a thread
  the device saw with messages, and the server reads a conversation its scans have not reached yet (an old one just
  resumed) the moment it is asked for (`src/ui/thread-load.ts`, `thread-keep.ts`; `TranscriptStore.adopt`). Session
  page and calm view, next and classic alike.
- **Dictation in every box, with the key already saved** (2026-11-23): every box to write a message in has the mic.
  Turning the OpenAI key off in your factory › Intelligence keeps it from the agents; dictation, weevils' own way to
  type, still uses it, so a key saved once in the app is never asked again.
- **Enter sends on a computer** (2026-11-23): in every box to write a message in (weevboss, a session, an automation's
  chat, a new page, the first run), a physical keyboard sends with Enter and adds a line with Shift+Enter; never while
  an input method is still composing a word. On a phone, the on-screen Return adds a line and the send button sends.
  After sending from a computer, the box keeps the focus.
- **Sent means gone from the box** (2026-11-23): the box empties in the very tap or Enter that sends, never after the
  server's answer, a render or an upload; the message shows in the thread at once, waiting for its transcript. Only a
  real failure gives the text (and its files) back in the box, before anything typed since, with a quiet error.
  Messages sent quickly one after another leave in their order.
- **A conversation wears its repo's colour**, the one of its band in the side bar (weevils' own repo: its gradient).
  Tapping it is one motion in from the right, weevboss's strip travelling with it.
- **A session's screen gives the thread the room** (2026-11-22): its head is one compact row (the back chevron, the
  title, the model; no repo name, no logo: its colour says the repo) with no second gap under weevboss's strip.
- **Every session's thread is weevboss's own** (2026-11-26, replaces the full-width bands and the mirrored prompts of
  2026-11-21/22): the page's body is weevboss's one reading column (720px, centred on every width, the head's row over
  it), each message under its author's small name, your words a tinted band reaching the column's right edge, every
  other message on the column with its small gap, the pause card in the same column. No message has an offset of its
  own.
- **Every chat's box to write in is weevboss's own** (2026-11-24, replaces « one line while empty » of 2026-11-22):
  weevboss's thread, a session, an automation's chat, a thread, a talk in your factory. The same roomy box, a band
  from edge to edge, the text on top and its +, mic and send on a row under it, standing the phone's bottom inset
  plus a small gap above the screen's edge, never pressed on it. One rule draws it for all (next.css « The box to
  write in »), so no chat drifts from weevboss again.
  Whatever shows under the page (that inset, the bounce) wears the page's own colour, never another band's
  (weevils' repo: its gradient's base). The
  « new below » mark (a « ? » when a question waits) is a quiet tone of the page, never a dark block over the text.
- **A question's answers are steps, not rows between rules** (2026-11-23): each answer (Allow, Deny, a choice) sits on
  its own band, one tone step from the question's, with room between them, as the For you sheet's steps; no line
  above or under them.
- **Focus never draws a black box**: a field shows where you type by its caret; a button reached with the keyboard
  gets the app's one soft halo.
- **Next's own layout choices**, the only ones (2026-11-21):
  - no thin lines anywhere (side bar or threads): separation is tone and room only;
  - weevboss's box to write in runs edge to edge with no frame;
  - your messages on weevboss's screen reach the right edge;
  - weevboss and the weevils repo are one block at the top of the side bar.

## The guided tour (2026-11-23)

- **Started from weevboss's thread**, never by itself: a link in its words (« a one-minute tour », `/#do=tour`).
- **It never blocks**: a light veil that takes no tap, a halo around one place at a time that glides to the next, and
  one line in weevboss's voice on an inverted band (what the place gives you, a count, « skip the tour »). The side bar
  opens and closes by itself with its own spring; a place off screen scrolls into view. The first stop asks for the real
  tap (the menu); the others are a tap-through. Escape or « skip » ends it. Stops and words: docs/onboarding.md.

## The camera (2026-11-23)

- **Hidden for now (2026-12-17)**, at the owner's request: `next/src/camera-shown.ts` is `false`, so the mark is not
  mounted and the tour skips its stop. The code and what follows stay as they are: set it back to `true` to restore it.
- **A small camera mark sits on the right edge of every screen**, in the ink of what is under it, faded, never a
  box. Drag it up or down the edge to move it (its place is kept); it steps aside while you type.
- **Three taps at most** (2026-11-23, from a real iPhone): the mark freezes the app (a light veil, a thin frame,
  nothing written) and a finger shows the double tap, twice, very fast, then is gone; **a double tap takes the whole
  screen, a drawn part takes that part** (the rest darkens); the capture is then **attached**. A single tap on the
  frozen screen lets go, so do the cross at its top and the mark (a cross while frozen). The double tap counts from
  the first finger lifted to the second one down, within 0.45 s (0.35 s from lift to lift missed a real thumb, and
  the screen let go instead), and is known as soon as the second finger is down. A picture slow to come shows a
  turning star; past 20 s, or when a step fails, the screen unfreezes and a line at the top says which step (the
  picture not made, too slow, not attached), with a cross: never a frozen screen with no way out.
- **The app updates itself**: an iPhone keeps the installed app in memory for hours, so a fix could be live and still
  not on the phone (the camera of the morning kept running there). Each time the app comes back to the screen, and
  every 5 minutes, it asks which build is served; another one and nothing under way (a word being written, a capture
  held or frozen, a send), it loads again. Each capture carries the build that made it and how long its picture took.
- **Attached, not sent**: no sheet. The capture waits as a small square in the box to write in, weevboss's and every
  conversation's (a small cross removes it), follows you from screen to screen, and goes with the next message sent
  from any of them, with its words. On a screen without a box (For you, the side bar, a page) the mark itself shows
  the small square. Kept for the tab, an hour at most.
- **weevils makes the picture itself**, from its own page, drawn again by the phone's browser (same fonts, theme and
  scroll positions): never the phone's screenshot, so nothing lands in the camera roll. On Safari it took 19 s on a
  real thread (the library drew the picture again once per image, each time later, and waited for photos far off
  screen that Safari never loads): both are left out, about a second now. Photos off the screen are left out of the
  copy at their size (a long thread was megabytes for the phone to draw).
- **It is kept in one library**, `~/.local/share/weevils/captures/<project or screen>/`, each picture with what it
  shows (screen, conversation, page, theme, size, region, time); `weevils captures [words] [--ui]` searches it. The
  thread shows only its small thumbnail; the agent reads the picture and that context.
- **About the interface**: what is sent to weevboss, or to a session working on weevils itself, carries the tag « ui »
  for the improvement loop (Night lens reads it).

## Explain any text (2026-11-27, 2026-11-30)

- **It rides on the real selection**, the browser's own (a held finger on a phone, the mouse on a computer): when
  something is selected anywhere in the app (a thread, For you, the side bar, a card), the explain bar opens just under
  it (explain, ask, copy: the bar of threads and files), answered with the text around it. It never takes the
  selection; on a phone it sits under the selection's end handle, never over the system's menu (above the selection).
  With no selection there is nothing.
- **In the app's own colours**: one tone step from the band the text is on (the app's `.tone` recipe), a hard offset of
  the same hue. No black box, no white line (the 11-27 « Explain » pill had both and is gone).
- **No selector of weevils' own**: the select button under the camera, its frozen screen and the pill are gone, and a
  finger in a thread draws no selection of ours (the phone's selector is the only one). A page cannot add a line to
  Apple's own menu (Copy, Translate…), so the bar stands beside it.
- **The words can differ by screen**: `PAGE_ACTIONS` in next/src/select.tsx (empty for now: the same words everywhere).
- **A file's lines are plain text too** (11-30): no tap on a word, no drag of ours, no line numbers to pick; the
  browser's selection there opens the same bar with the file's own context (explain, where it's used, ask, copy).
- A field's own selection (writing a message) is never explained. A thread with its own bar keeps it on a computer.
- **On an iPhone** (11-30, « explain fonctionne pas »): every page is text again under a finger (For you opened as a
  page could not be selected at all: its swipe turned selection off), the bar never goes where Apple's menu is (above
  the selection, or under it near the top of the screen: the bar then goes above that menu, or under it) and stays
  all on screen, a tap on its words acts when the finger lifts (the browser's own click may only put Apple's menu
  away), and a held finger on a message selects words instead of copying the whole message.
- **Explain in a thread or a file is a side talk** (2026-12-17, « le mode explain … limité un side talk weevboss ou de la
  conv associée »): « explain » on a passage of a conversation opens a side talk beside it, answered by that
  conversation's own agent (a read-only fork that knows everything it said and did); in weevboss's thread, weevboss
  answers; on a file's lines, the thread in front answers (the conversation the file was opened from, or weevboss),
  reading the file itself (its path and lines ride along). The passage is quoted on top, « Explain this to me. » is
  your first message, already sent, and the box stays closed: you came to read. The answer teaches that passage and
  nothing wider (what it means, why it is there, one example when it helps; two to five short sentences, jargon
  explained in passing, in the conversation's language), and a follow-up is a message away (server/side-talks.ts
  quoteLine). The same on a phone (the bar on the browser's selection, select.tsx) and on a computer (a thread's and a
  file's own bars, ask.tsx explainAside). No side talk can take it (an older server, a session that cannot be forked,
  a thread that is not the one in front): the quick answer in place, read with the messages around the passage (never
  as a label of the app, which it was before). The quick answers elsewhere (the app's own words, « ask ») teach the
  same way, scoped to the selection. « discuss » is unchanged: the passage quoted, the box open for your question.

## weevboss's thread: follow, find, talk aside (2026-11-30)

Four small things on weevboss's screen, one rule for all: each one opens where you are and closes back to the thread,
two levels at most (what it is, then the detail), never a new screen unless you ask for it. Patterns taken from the best
(WhatsApp and Telegram's search, Linear's peek, Raycast's quick chat, Medium's respond), and from the research on status
indicators: a reaction is an indicator, passive, it never asks you anything unless you are needed.

- **A reaction is a request you can follow.** Your message's emoji (server/reactions.ts, from the request ledger) is a
  button. A tap opens a peek right under the message, in place (Linear's space bar, never a jump), with no filler
  words: the request's short title; where it stands as four flat ticks (read, sent, working, done) and one word;
  stopped, the result in three lines at most (a tap shows it whole) and its commit in small; then what its session did,
  one short plain line per stretch of work (« Editing the code, running tests »), each opening on its actions, command
  and output. The session's own words stay in « full conversation ». While it works the live line spins at the bottom
  and only the last five show; stopped, the lines fold under « N steps ». Waiting on you, its question first. A second
  tap on the emoji, or Escape, closes the peek. (2026-11-30: the first peek replayed the session's prose and said
  « sent, not started yet » for work already finished; both are gone.)
- **The emoji follows the session live** (shared/reactions.ts askReaction). 📤 « sent » only until the session touches
  the request; working 🛠️; worked on it and stopped (it reported, or was active after it was sent) ☑️ « finished, being
  checked » until weevboss checks it done ✅. The app reads it from the ledger and the sessions' state, so it is right
  even when the server's emoji lags.
- **One emoji per thing being done, three at most.** A message that became several requests going to different sessions
  wears one emoji per session, side by side, in the message's order; each opens its own peek. One session, or answered
  right in the thread: one emoji, as before. More than three: the third holds the rest. An emoji an agent set by hand
  (`weevils react`) stays the only one.
- **Never blocked from sending** (2026-12-15): a box to write in is never disabled, hidden or held because its agent
  is working, and nothing asks you to stop it first. A message sent then waits behind the turn under way, shown held
  back at the foot of the thread (a thinned bubble with a dashed edge), in the order sent, from the runtime's own
  queue. One small sign on the last one that waits offers « Send now »: the conversation's stop, after which what
  waited is read at once, in order (so the stop sign below never leaves a message unread either; a side talk's stop
  used to drop what waited). The whole rule: docs/conversation-life.md, « A message sent while the agent works ».
- **Stop** (every box to write in: weevboss's thread, a session, a side talk, a thread, a preview's chat; 2026-12-01): while
  that conversation's agent is working, and only then, a small stop sign sits right left of the mic, the mic's size, in
  the row of buttons already there (no row of its own). A tap interrupts the turn through the runtime's own interrupt,
  never a message: a session gets its Escape (Claude Code's interrupt, or the pump's for a structured one), weevboss's
  turn process ends (its words so far stay), a side talk's answer process is killed and the talk keeps its words so
  far marked « stopped ». The sign leaves once the agent is seen stopped; still working 8 s later, it takes a tap again.
  An older server (no `stops` in its snapshot) shows it for sessions only. Since 2026-12-02: a session in a terminal
  reads idle as soon as Claude Code writes its « interrupted » line (no Stop hook comes after an Escape: it used to
  stay « working » up to 10 min); weevboss's stop ends every turn still running (two can overlap), ends a turn that was
  being prepared as soon as it starts, and weevboss starts no turn of its own for a minute after (your next message
  still goes at once); a side talk waits only while your message is its last word, and a stop tap clears it if
  nothing ran (since the same day a message is no longer lost on the way: « A side talk is weevboss in parallel »).
  The tap is never silent (2026-12-02, reported « ne réagit pas, aucune UX »: on a saturated machine the tap reached
  weevboss 3.5 s late, after its reply was written, and nothing on screen moved in between): the sign shrinks under
  the finger, then reads « Stopping… » and pulses slowly on itself (no row of its own, no second tap taken) until the
  agent is seen stopped; the thread then shows a quiet « Stopped » line where it stopped (sessions from Claude Code's
  « interrupted » line, weevboss's from its stop, a side talk's own « stopped » words). Every other outcome is one short
  line above the box: the agent had already finished before the stop (weevboss's server says so: the reply was written
  before the tap reached it), the stop failed (why), no answer in 10 s, or still running 8 s after (the sign takes a
  tap again). The server logs each weevboss stop (« [weevboss] stop: … »).
- **A reply says which message it answers** (2026-12-02, WhatsApp's reply quote): when a reply of weevboss's answers a
  message of yours the order of the thread does not show (others of yours came in between, a reply to another message
  came in between, or it is a follow-up landing later), it carries the first words of that message, muted, after a
  thin line in the colour of the text. On a computer with room left of the reading column, the quote sits in that
  margin, level with the reply's author name, its line on the side facing the reply, up to three lines: the column
  never gets taller. Narrower, and on a phone, it is one line beside the author's name, cut with « … » (no row of its
  own). A tap brings that message under the eyes and lights it an instant (opening the older messages when it is among
  them). Right under the message it answers, and on the next replies to the same message, nothing. The words being
  written show it too while a message of yours waits under the one they answer. The link is the server's, never the
  model's (server/reply-to.ts): a reply answers its turn's own message (one turn, one transcript; a burst read as one
  is one message); a follow-up turn answers the message its events are all about (the request's own message, or the
  request last sent to the session that finished or asks), and nothing when they are about several or about none
  (the self-check). Sessions and side talks carry no link yet: a session's transcript only says what came before a
  reply, not which message it answers, and a side talk answers one message at a time.
- **Find in the thread** (and in each side talk, the same): two small signs inside the box to write in, in its top right
  corner on the line of its first words (no row of their own: the box keeps its height), each exactly over one of its
  buttons (2026-12-01); they never hide, the words you write wrap before them and a tap elsewhere on that line still goes to the box: a **magnifier** over the microphone, a plain **up chevron**
  over the send arrow (no field shown, no bar under the chevron). The magnifier opens a slim field to its left
  (quiet, no frame, no shadow); matches light up live as you type, the current one in ink, with a small count inside
  the field; the chevron, Enter and the arrows step through them, newest first; Escape or the magnifier again clears
  and closes, and an empty field closes when you leave it. Ctrl F / ⌘ F opens it on a computer. With no search, the
  chevron steps back through **your own messages**, newest first (a tap: the one before), the one reached marked with
  an ink edge; back at the bottom, it starts again from the newest. It looks through what the thread holds (its latest
  40 messages, as the snapshot carries them).
- **A side talk** (the speech bubble with a « + » under the menu, never a bare « + »: the box to write in already has
  one, for files): a small conversation with weevboss beside the thread, to think something
  through without filling the thread. No box: on a computer the whole thread slides from the centre to the left and
  the talk is a plain pane in the room it frees (the right half), and every talk added tiles that room the way a
  tiling window manager does (two stacked, a third cutting the second in two, as many as stay roomy, four at most);
  closing one reflows the rest, and the thread recentres when none is left. Nothing marks where a pane ends but its
  colour: each is one small tone step further from the thread's, as the side bar's automations step, with no border,
  gap or shadow. Each pane's head is its topic and, quietly, « — » and the cross. On a phone a talk is the whole
  screen, a pane at a time, sliding in from the right: swiped right it goes back to the talk before, or to the thread
  from the first; swiped left, on to the next (small squares in its head say where you are). « — » (« ‹ » on a phone)
  shrinks it; the cross closes it. **A shrunk talk is a thin stroke of colour** down the left edge (2026-12-01, it
  replaced the small squares with an initial: « c'est horrible »), under the bubble: one per talk, stacked, in the
  colours of its « about » (the same pink-to-green, a step along it per talk), no letter, no box, no shadow, so at
  rest it reads as a coloured margin, not as buttons. The one with an answer you have not read on this device
  breathes gently; the others stay still. A tap opens it; a finger sliding along the strokes shows each one's topic in
  a small bubble, like a phone's alphabet index, and lifting it opens the one under it (the mouse's hover shows the
  bubble on a computer). Beyond three, they merge into one stroke with their number beside it (each part still opens
  its own). Each stroke's target is 30 px by 34 though it shows 3 px wide.
- **A side talk is weevboss in parallel** (2026-11-30, option 2 « forks », server/side-talks.ts). Each message there is
  one more weevboss turn running beside the main one: the same model and effort, the same view built the same way (its
  long stable prefix is the main turns' own file, read from the prompt cache), the same « right now », ledger and latest
  exchanges, with the talk so far and the quoted words on top. It answers in the language you write in, looks things
  up before answering (weevils decisions, asks, read, a page, a commit) and may act with the usual weevils commands,
  signed weevboss like the main thread: nothing to hand over. The server takes the actions of every instance one at a
  time and refuses the same send to the same session twice within 10 minutes; each instance's « right now » says what
  the others are doing (« « landing fix »: answering now, sending to « landing » »). Its words stay in the talk, never
  in the main thread. Closed, it folds back: one summary line in the request log, its decisions and requests in the
  ledger with their origin (side talk), and the main weevboss reads that line in its « right now » for a day. Talks
  live on the server (the same on every device; which ones are open is each device's own), four at most. A weevils
  that runs no side talks (an older server) offers none rather than one that fails. The explain bar keeps its quick
  model for the app's own words; on a passage of a thread or a file, « explain » is a side talk (« Explain any
  text » above). Measured on the live view (2026-11-30, Opus, high effort): 12 to 20 s and about $0.40 to $0.60 a message,
  the shared view read from the cache, most of the price being the message's own context and its lookups.
  **No message of yours is ever dropped** (2026-12-02): one the server cannot take yet (a restart, a network blip)
  is tried again, about three minutes long, under its own id so it is kept once however many tries reach it (and the
  page does not reload itself for a new build meanwhile); one said while an answer is being written waits, and the
  next turn answers it with any others waiting; an answer cut by a restart starts again a few seconds after it, told
  to check what it already did (cut a second time, the talk says « no answer »). Weevboss's talks and a session's alike.
- **A side talk beside a session** (2026-12-01, server/session-talks.ts): the same talks, panes, box, « about … » and
  close, beside any Claude Code or Codex conversation. Its entry sits in the session's head, inline before the model
  line: the speech bubble with a « + » (no row of its own); its shrunk talks are strokes down the session thread's
  left edge, as weevboss's are. The thread in
  front owns the talks on screen: a session shows its own, weevboss its own, never another's; on a computer the panes
  wear the session's colour. Each message forks that conversation as it is at that moment (Claude Code `--resume
  --fork-session --no-session-persistence`, `codex exec fork --ephemeral`): the side talk knows everything the session
  knows, its latest steps included, while the main turn keeps running untouched (nothing queued behind it, nothing
  written in its transcript, no conversation of its own left behind). The talk so far rides in the message. **Read-only
  by default**: the fork works in the session's own folder while the main turn may be writing there, so it reads,
  searches, runs read-only commands and explains, and every change is refused (Claude: a PreToolUse hook,
  server/side-guard.mjs, so its tools and prompt stay the session's and its long prefix comes from the session's
  prompt cache; Codex: its own read-only sandbox). A change the person wants, the fork words it; they send it to the
  conversation. Closed, a talk leaves one quiet line in the session's thread (« side talk · topic » and one sentence,
  written by the quick model), never a message to the agent. Another machine's session: its talk runs there, the
  main machine forwards it. Measured 2026-12-01 on a 190 k-token Opus session mid-turn: first words in about 7 s,
  three tool calls, $0.25, 780 k tokens read from the cache.
- **Discuss** is a word of the explain bar: select any text, « discuss », and a side talk opens with that text quoted on
  top (Medium's respond). In next it takes the place of « ask »: a question about a selection is a side talk's first
  message, so the bar keeps three words (explain, discuss, copy).
- **What was left out**: a separate rail of prompt ticks (the empty search does it), a list view of matches, filters
  and a calendar in the search, a timestamp or « who » in the peek, a tree of branches, chat heads that float freely, a badge or sound when a reaction changes, any button row: the
  actions are coloured links in the sentence.

## From the classic app

next takes the classic app's light features as they are, never as copies, so they follow by themselves
(scripts/next-parity.test.ts keeps them):
- **Settings**: the app's settings band (theme, language, « agents   act on their own » — a tap switches every
  machine's agents to asking first and back, as root locked to asking —, requests, log out; machines, subscriptions
  and Tempo are in Your factory); no line to the classic app (2026-11-26: it stays an address away, `?ui=classic`).
- **Notifications**: the app's service worker and push subscription; a tap opens its session, or weevboss.
- **Page links** (/p/…) opened outside the app: the page, once signed in.

Left out on purpose (clutter, or a duplicate of what next shows another way): the 24-hour band (the Autonomous
section), the second opinion, the relay page (reached from the subscriptions), weevbook, the calm grid, the hint
bubbles, tip cards and ghost finger.

## Audit, 2026-11-21

Each screen and gesture was checked against the rules above and against the classic app, in a phone-sized test
browser.

| What was off | Now |
|---|---|
| Opening from the side bar came in from the left; back went out to the left | In from the right, out to the right |
| Back from a screen opened from the side bar landed on weevboss | The side bar is there again |
| A session opened from a page threw the page away; back skipped it | It is one more page; back returns to the page |
| Four different springs (weevboss, side bar, pages, panes) | One: the app's page spring |
| Next's own « unroll » on arriving messages ran on top of the app's own motion (it looked like it came the wrong way) | Removed: the app's motion only |
| The session page had its own motion switched off | On |
| Sessions showed the plainer threads view (no tool titles, a different question format, a stand-in that could show twice) | The full session view, in both apps |
| A sent message's stand-in stayed at the bottom when the server added a photo or context (it looked like a duplicate, out of order) | It ends when the server copy arrives; tested |
| A photo filled the thread and opened in a new tab | A thumbnail; tap opens the viewer |
| The edge swipe could open the side bar while swiping back on a page | Only on weevboss's screen |

Known differences that remain, by design:
- weevboss's own screen layout (the star sky, the words, the panes) exists only in next;
- a session opened from inside a page has no weevboss strip above it (it is a page on that page).
