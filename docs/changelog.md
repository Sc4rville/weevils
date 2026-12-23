# Changelog

A short summary of what changed after the first working version.

## 2026-12-23 — Connections

### Set up weevils before signing in to an AI

- On first launch or in Settings → Connections, copy a one-time command to add a machine. You can watch it install from your phone.
- Connect Claude, Codex or GitHub directly. API keys go in a masked field and are checked before saving.

## 2026-12-23 — Dictate, then edit or send

Tap the mic once to start. While recording, ✓ adds your words to the draft, ↑ sends both together and × discards
only the recording. A timer and live waveform appear in the same row. While the words are being
transcribed, × can still stop a send and leave the text in the box.

With the cursor in the message box, Ctrl+Shift+M starts recording. Enter keeps the words to edit, Ctrl+Enter
sends and Escape cancels. On a Mac use Command in place of Ctrl.

## 2026-12-18 — weevboss answers faster

- A message ChatGPT passes on with « The full chat » reaches weevboss with that chat already read: no more minute spent
  looking for it before an answer.
- The ChatGPT bubble shows 👀 as soon as weevboss is on it, then the state of what it became (sent, working, done).
- Starting a session says where it runs and with which model in one line, so weevboss no longer waits and checks after
  a start, and it hands work out without digging in the code first.

## 2026-12-17 — Your setup and your requests, readable at a glance

- « / » on your own column opens « Your setup »: what weevboss remembers, your look, the names kept out of anything
  public, and your settings as plain facts (what is connected, spoken replies, dictation, updates, the services you
  saved a key for). No file names, backups or key files any more; the folder itself waits behind one quiet last line,
  « Technical files ».
- Your requests read in four plain groups: being worked on, waiting on you, about to start, done lately (the last
  day). Each says where it is worked on, in a word; the older ones fold behind one quiet line. No progress bars to
  decode, no commit ids in what came back.

## 2026-12-17 — weevboss knows what your sessions delivered

- At every message, weevboss now sees what moved since it last answered, and one short line per session at work or
  just finished: what it was asked, what it delivered (committed, pushed, on next, live in your app or not) and what
  blocks it. weevils writes these lines itself from what each session's commands did and from git, never from a guess.
- weevboss flags on its own what would otherwise sit unnoticed: a push that failed (a machine that cannot reach
  GitHub), work landed but not live yet because the server was not restarted, a session that stopped with nothing
  back for you, a request from ChatGPT or another agent that was never sent anywhere.
- « What was done since yesterday? » is one quick look for weevboss now (`weevils work 24`), not a reading of every
  session one by one. The block it reads stays the same size: quiet sessions are counted, not listed.

## 2026-12-17 — Continue here

- A conversation running in a terminal of a connected machine now says so in one line under it (« Running in a
  terminal on [the machine]. ») instead of a bare read only.
- **Continue here** beside that line brings it into weevils: once its turn ends (never in the middle of one), weevils
  closes it in the terminal and picks it up again on the same machine, in the same folder, with all its context. The
  box you write in opens. If it is still working, the line says it continues here when this turn ends; Cancel stops
  the wait.
- Closing it in the terminal yourself still makes it writable in the app within seconds.

## 2026-12-17 — A 2003 theme

- **2003** puts weevils in 2003, as if it had come out then: a glossy violet title bar, raised buttons, white windows,
  a status bar under the box you write in, For you as windows on a patterned desk, settings in drop-down boxes.
- Everything that moves is a little animated picture of the time: the weevil walking while things load, blue
  « Loading… » blocks, the turning star, the blinking caret.
- It only uses what web pages could do in 2003, and the note beside it says which year each trick comes from.

## 2026-12-17 — Your machines share the work again

- A machine of yours linked to the main one no longer refuses new sessions because its own app never asked which AI
  to use: it takes the engines you connected on the main machine.
- A machine whose load is above its cores, or short of memory, gets no new session while another machine has room,
  your preferred machine included. A computer that keeps its sessions on a few cores says it is full on those cores.

## 2026-12-17 — Terminal conversations, live

- A Claude Code or Codex conversation you start by hand in a terminal of a connected machine now shows in weevils
  while it runs: its messages, its tools and agents at work, and whether it works or waits, within seconds. No need
  to end it first. One started in your home folder joins the conversations with no project.
- It is read only there: weevils never types into a terminal it does not own. It sends no notification and no For
  you card about it either, since you are at that terminal. Once you close it, it is a finished conversation like
  any other, and writing to it picks it up in weevils.

## 2026-12-17 — Tempo is one choice: Off, Automatic or Paused

- In your factory, Tempo is now a single row with three choices. **Off**: no pacing; only each machine's capacity and
  your AI accounts' real limits apply. **Automatic**: weevils paces its own work so each account's quota lasts until
  it resets. **Paused**: nothing new starts by itself until you start it.
- Your choice is kept across restarts. A start that has to wait is saved with its brief, shows with « Start now », and
  still runs after a restart. Your own messages, corrections and an explicit « now » never wait for pacing.

## 2026-12-17 — Conversations read like a terminal

- On a large screen a thread uses the width, each agent reply has its mark, the steps an agent takes fold into one
  quiet line, and the bars on top are slimmer.
- No agent name over every reply anymore: one rule says who speaks, in every thread.
- When an agent asks you to choose, the answers come as one aligned list in a card: tap one (a short grace lets you
  change your mind), or tick several when the question allows it, then one Send.

## 2026-12-17 — Settings in five rows, sessions like a mailbox

- Settings shows theme, language, the AI weevboss runs on, « more » and log out. Time zone, agents, agent keys and the
  version wait under « more »; the version reads as a release number, like 1.1.
- The side bar lists sessions newest first, in bold while they work, wait on you or have news you haven't read. A
  finished session you have not opened stays on show for up to a day; every finished one is under « N done », in a
  list that scrolls in its own space.
- In For you, news about the same thing updates its card in place (« updated 14m ») instead of piling up new ones.
  Decisions, steps and pictures keep their own cards.

## 2026-12-17 — The weevils mark, alive

- Waiting, loading and empty screens show the weevils logo itself, walking, breathing, sniffing around, with no
  caption. weevboss at work wears the same live mark. It stays still when your device asks for reduced motion.
- The camera is hidden for now.

## 2026-12-16 — Six new themes

- Mist stacks thin pearl panes, Glade spaces out leaf-shaped cards and Floe lifts blue tiles off the page.
  All three follow the device's light and dark setting.
- Orbit brings a night sky with rising planets, Arcade has cartridge labels and bouncing pixel hearts,
  and Ribbon binds cream pages with satin bookmarks. All six work across chat, For you, the sidebar and settings.

## 2026-12-16 — Photos, chat apps, unmerged work

- Any number of photos in one message: the limit of six is gone, in the chat box and in For you's. The thumbnails
  line up in one row that scrolls.
- ChatGPT or Claude.ai handing work to weevboss lands on the first try, even when they name things their own way;
  every read says plainly that nothing was sent, and a delivery that fails says why in weevboss's thread. A saved
  chat opens inside the app, also from an iPhone's home-screen app.
- A For you result whose work still waits for a merge, a rebuild or a restart says so in its title and loses its
  « Done ».

## 2026-12-15

### Frost: aurora's glass, without the colours
- A new theme, **frost**, right after **aurora** in the list. It is aurora's design, unchanged: the frosted glass, the
  round panes, the line of light on their edge, the same depth and the same typeface. Only the colours go: soft greys
  instead of a coloured sky, each project a whisper of its hue, one quiet blue for the star that works.
- It follows your device, like system: graphite when your phone is dark, warm off-white when it is light.
- Aurora itself has not changed.

### Never blocked from sending
- A message you send while an agent works waits behind the turn under way, shown at the foot of the thread, with
  « Send now » on the last one: in weevboss's thread, in Claude Code and Codex sessions, and in side talks.

### Every link shows where it goes
- Each link wears the logo of the site it opens (weevils' own mark for a page of the app), and raw addresses read as
  short names.

## 2026-12-14

### Five themes that are really different
- Five new themes, right after **system** in the list. This time only weevils' skeleton stays: the same screens, the
  same gestures, everything works the same, and nothing else is in common.
  - **swiss**: a poster. White paper, black rules, heavy type, one red.
  - **paper**: an e-ink page for reading. Warm paper, a book typeface, every block drawn with a pen line.
  - **console**: a fine terminal at night. Near-black, one monospaced typeface, hairlines, a green star.
  - **aurora**: depth. Panes of glass, round and translucent, over a night sky.
  - **toy**: keys to press. Sugar colours, everything round, each block standing on its own lip.
- weevils' star still turns in each of them while something works. System stays the theme a new install wears, and
  your current theme does not change. To try one: Settings → theme.

### Any file in any conversation
- The « + » in a session's box now takes any kind of file (a PDF, a zip, a text file…), not photos only, like
  weevboss's box already did. Pasting or dropping a file works the same everywhere.

### The living conversation
- In every thread your message leaves the box and settles in place, and replies arrive word by word at a steady pace,
  without the text jumping as it takes its shape.

### A talk is its For you card
- A talk now lives in the For you card itself: the news told at the reading level you pick on a dial, and a field
  right under it to answer. No separate talk room.
- weevils no longer draws covers: a post shows a picture only when it has a real one.

### Steadier over long days
- A window left open for hours no longer grows until the browser slows down.
- Finished sessions no longer show as working for hours.
- Links to other sites open from an iPhone's home-screen app.

## 2026-12-13

### System: weevils' own look, calm, for everyone
- A new theme, **system**, first in the list and the one a new install wears. It is weevils with everything loud
  taken away: a paper page (near-black at night) instead of a coloured screen, each project a whisper of its colour,
  the same typeface, square corners and bubbles. Colour is kept for what it tells you: the star that works, what runs
  alone, what you can tap, and your own words, in weevils' violet.
- It follows your device: light by day, dark when your phone or computer goes dark, by itself.
- Text is easier to read than in any other theme, small grey words included.
- Your current theme does not change. To try it: Settings → theme → system.

### Automations fix themselves
- A recurring automation always takes its next slot, and a one-off rests, then tries again. A run whose work did not
  land (failed checks, a moved branch, work left uncommitted) goes back to its own session to fix it, then lands; you
  are asked only for what weevils cannot settle.

### Connected agents speak under their own name
- A message from ChatGPT, Claude.ai or another connected agent shows in weevboss's thread under its name, in its own
  words, with « The full chat » as a link.

## 2026-12-12

### Your running sites open inside the app
- « See the site » under a project opens the site it runs, through weevils' own address and login, whichever machine
  it runs on.

### A dictation to weevboss sends itself
- Once your words are written, a dictation to weevboss goes out by itself, no third tap. A small cancel beside the
  mic throws a recording away.

## 2026-12-09

### Codex offers its models too
- A Codex session, and weevboss when it runs on Codex, now offer the model and reasoning choice like Claude sessions,
  from your account's own list.

## 2026-12-07

### Scroll back as far as it goes
- weevboss's thread, sessions and For you bring their older part page by page as you scroll back, with no button and
  no jump.

### Claude has an on/off switch, like every other AI
- In your factory › Intelligence, Claude now has the same switch as Codex and the keys. Off, nothing new goes to it:
  weevboss and new sessions move to your other connected AI, quietly, and come back when you switch it on again.
  Nothing is signed out, and sessions already at work carry on.
- The only AI switched on keeps its switch on, locked, with « Your only AI » beside it, so weevils is never left
  without one.

### Work lands on next; versions ship when the author says so
- Every change now lands on a `next` branch first: sessions, automations and contributors alike. The author's own
  weevils follows it within half an hour, so new work is tried there before anyone else gets it.
- `main` no longer moves by itself. When the author says « ship it », weevboss runs one command (`npm run ship`): it
  numbers the version (1.1, 1.2…), writes its notes from this changelog, and moves `main` onto it, only once the
  checks passed on that exact commit. GitHub signs it, and everyone's weevils takes it quietly, with the health check
  and the way back as before.
- The 48-hour automatic promotion is gone: nothing reaches people's installs without the author's word.

### Your own changes come back after an update, by your own agent
- An update that your changes to weevils no longer fit still goes in (a fix never waits for them), and sets them aside
  on a branch, as before. Now your own agent then brings them back by itself, once: it rebuilds them on the new
  version keeping what you wanted and what the update brought, checks them, and weevils installs the result with the
  same check as an update, going back without them if it does not start.
- Settings → Version says where they are while they wait, with « Reapply my changes » to try again by hand.

### Your own column at the top of the side bar
- The side bar now opens on a column that is yours: your photo (your GitHub picture, or one you choose) and your name,
  with the conversations you started outside any project. Its photo still opens weevboss.
- Its page, « Just for you », gathers what is yours alone on this weevils: memory, your requests, your automations and
  pages, your look. It lives outside weevils' code, so no update touches it.
- On the install of whoever makes weevils, the « weevils » column stays above it, with the version out and what waits
  on next for the next one.

### Giving weevboss to another agent takes one paste
- Settings → ChatGPT and agents now asks first which agent it is for. ChatGPT or Claude.ai get the connector, the way
  that works in a chat app (a key pasted there means nothing and reads as a leak).
- Codex, Claude Code or any agent working on a computer get one button, « Copy the message for your agent »: a short
  message that stands on its own, with this install's public address, the key, ready commands to write to weevboss and
  read its reply, what the agent may do and what stays yours, and « keep this key secret ». A script or a bot also
  gets the key alone.
- The screen then says when the agent's first message arrives, and when weevboss answered it; until then « Remove this
  key » sits right there. Naming an agent « Codex » or « Claude » now works.

### Sessions land where they should
- Several sessions started at once no longer pile onto one machine: the ones just started count before they get busy.
- A laptop or desktop someone works at no longer swallows long work just because it has many idle cores.
- On a laptop or desktop, sessions and their tests, builds and browsers run at low priority, so the computer stays
  responsive; a cap on the cores they use can be set on top.
- Placement is now a setting of each install: balanced across the machines (the default), or a preferred machine, such
  as an always-on server, the others taking over only when it is full.

### Any agent picks up any project from its repo
- A project can keep where it stands in five short files in its repo, under `docs/project/`: what it is for (and what
  it must never do), where it stands now, the open threads with their request ids, the decisions and why, and what
  landed. Any agent reads them, Claude, Codex or another model, with or without weevils; a person reads them on a
  phone ([the protocol](project-docs.md)).
- A Claude session weevils starts in such a repo begins knowing where the project stands, and when it lands work
  without writing it down, it is asked once to record it, short and dated, before it stops. Nothing changes in a repo
  that does not use it.
- weevboss answers « where are we at » from those files first, and writes there the decisions you settle with it about
  a project. `weevils docs` reads and writes them from a terminal; talks in For you will write their outcomes there too.

### Updates come by themselves, checked when weevils restarts, and go back if they don't start
- A new version installs while no agent is working. weevils then has to answer with a fresh process and stay up; if
  it doesn't, it goes back to the version before by itself, says so in one calm line, and never tries that version
  again. Settings → Version shows which version runs, and « Go back » returns to the one before with a second tap.
- « Ask me » in the same place makes each version wait, checked, for « Update now »; « Never » keeps weevils where it
  is. No more card for every update: at most one « What's new » a week, three lines for everything since the last.

### Your own changes to weevils no longer stop its updates
- An update used to wait forever, without a word, as soon as weevils' own code had a change made on the machine. Now
  the change travels onto the new version; one that no longer fits, or keeps the new version from starting, is set
  aside on a branch, nothing lost, and weevboss can bring it back. A copy of weevils being worked on says why its
  updates wait.

### No install stays behind without anyone knowing
- An update that can't go through says why and since when; past a day it shows in Settings → Version with a one-tap
  fix, and once in For you. weevils starts its own update check if its timer stopped, and restarts itself if it went
  quiet.
- Running the install line again repairs an install that stopped updating, its own changes kept.
- The relay's operator sees on one private page which version each install runs and which ones are stuck.

### Numbered versions for everyone, built and signed by GitHub
- Each version is cut, built and signed by GitHub Actions with its own key, and stable installs take only those.

## 2026-12-05

### You connect your AI yourself, and nothing looks like plumbing
- A new install never says « Claude already connected » or « ChatGPT too » because it found a sign-in on the machine,
  and never uses one before you choose: the first message asks you to connect your AI, Claude or ChatGPT, with one link
  each. « Claude is connected » comes only after that tap and a real answer. No more « Step 2 of 3 » counters, and no
  « weevboss » name over each of its own replies.
- weevboss runs on the AI you connected, never another. When it runs out and the other one is connected too, it moves
  there quietly: no relay notices, no plan cards in its thread. A small word (« Claude » / « ChatGPT ») shows which AI
  works where, on weevboss and on each session at work; a tap on weevboss's offers the other one, and Settings has the
  same choice. Old conversations from before the install stay out of sight unless you asked to bring them.
- Calmer when something goes wrong: a paused session is one plain sentence with its links (no question, no pills), raw
  network errors read as a short friendly line, and a screen that trips over a bug reloads quietly instead of going
  blank.

### A Mac no longer asks for Apple Music two minutes after the install
- Two minutes after its first start, weevils measured where the disk space goes, and on a Mac that walked
  `~/Library/Caches`, where Apple's apps keep theirs (Music, its library agent, iTunes in the cloud): macOS then asked
  « weevils would like to access Apple Music », and more. The measure now leaves `~/Library` aside except Xcode's
  folder, and agents are kept out of Apple's caches like the other private folders (a `du` of the caches is refused).
- `scripts/mac-permissions.sh`, one line to paste in a Mac's Terminal, says which program asked for which permission
  and in whose name, from macOS's own log: nothing changed, nothing sent.

### Updates by itself wherever it was installed from
- An install made from a clone kept somewhere other than `~/weevils` (in `~/projects`, say) never updated by itself:
  the updater only looked in `~/weevils`. It now updates the folder the install was made from.

## 2026-12-04

### The onboarding happens once, at first launch, in about a minute
- Right after the install, weevboss's thread walks the person through it in one go: the welcome, Claude (one tap;
  already connected is said only once Claude really answered, ChatGPT too when it is there), the phone (one code to
  scan, then the one tap for notifications in the same step), their conversations (two sentences, then everything,
  since a date, pick, or not now; nothing is copied before the yes; GitHub by its link when it is needed), then « what
  should your agents do first? ». Each step is one sentence and one tap, and each can be skipped.
- Their first real request ends it. Nothing comes back on the following days: no milestones, no daily discoveries, no
  phone, GitHub, sync or server offered later by itself. Another computer, a server or the guided tour only when asked.
- An install that already has a phone signed in, its conversations kept or none to keep skips those steps; an install
  welcomed before gets nothing new. The projects step is gone (weevboss tidies projects when asked).

### One clean line to install weevils, on a Mac and on Linux
- The line is now `curl -fsSL https://tryweevils.scarville.tech | sh`: nothing after it, no code. It used to be
  `curl -fsSL https://get.scarville.tech/install.sh | bash -s -- --pairing-code k7m2xq9prt`, which looked odd next to
  Claude Code's or Ollama's lines.
- The phone comes after the install: the terminal ends on the phone's link and its QR code, and weevils opens in the
  computer's browser, where weevboss welcomes the person (and offers the phone again).
- Nothing to have installed first: weevils brings its own Node.js, a pinned official build from nodejs.org checked
  against the SHA-256 written in the installer. A Mac always runs weevils on it, so Homebrew's node upgrades no longer
  move under weevils (Homebrew is still needed on a new Mac for tmux and jq, with the Mac password once).
- A server, Windows and `npx weevils <code>` keep a line with a setup code: the page follows those installs as before.

### On a Mac, weevils stops flooding the person with permission prompts
- Why it happened: on a Mac, every program weevils starts counts as weevils for macOS (the server, every agent in its
  tmux and all their commands), and macOS asks once per kind of private folder. Two things in that family walked the
  whole home folder. Claude Code's screen lists every file under its folder as it starts (`rg --files --follow
  --hidden`, seen in a trace): a conversation opened in the home folder (in Terminal, where a new Mac user starts
  `claude`), resumed from weevils, walked Music, the Photos library, Documents, Desktop, Downloads, iCloud and other
  apps' data in one go. And agents, weevboss included, could search the home folder themselves (`find ~`, a Glob or
  Grep there). On top of that, the program macOS named was a copy of Homebrew's node, whose identity changed at every
  node upgrade: everything was asked again.
- A conversation in the home folder (or above it, or ~/Library) now resumes without Claude Code's screen (the
  structured way, `claude -p --input-format stream-json`: no file index); on a Mac, if that cannot start, weevils says
  so in a sentence rather than open the screen there.
- Every agent weevils starts on a Mac (sessions, weevboss, side talks, automations; Codex's autonomous sessions when
  Codex has hooks) carries a guard run before each tool call: no walk from the home folder or above, no look into
  Music, Photos, Documents, Desktop, Downloads, the Trash, iCloud, other apps' data or a USB drive, unless the person
  named that folder in their latest messages or the session works there; no AppleScript, Keychain secret or
  screenshot unasked. The agent reads why and asks the person.
- weevils' own reads leave alone the projects kept in those folders: their `.git` is not opened (origin, worktree),
  the welcome's git check, the conversation checkpoints, For you's media and the Softwares view skip them.
- weevilsd runs node under weevils' launcher, a tiny program built once on the Mac with Apple's compiler: it is what
  macOS names and remembers, and it never changes when node does, so a permission is asked at most once. Without
  Apple's compiler, the copy of node as before.
- The Mac bench (test/macos/real-mac.sh) watches every permission request (tccd's log) from before the install to
  after the first run, with a lived-in home (music and photos libraries, documents, a conversation opened in the home
  folder), and fails on any request from weevils' family (test/macos/tcc-watch.mjs).

## 2026-12-02

### A photo you send to a session shows itself
- In a session, the message you had just sent with a photo read « your words (photo) » until the agent's copy came
  back, which takes a while when the session has to resume first. It now shows the photo itself at once, the same
  rounded thumbnail as in weevboss's thread (one component everywhere), a tap opening it whole.
- A session on another computer: its photos were saved there, and the app asked this server for a path it does not
  have (a broken picture). They are now asked of that computer through weevils, never read from a path here, where
  another file can have the same name. Old « (photo: …) » messages show their photo too while the file exists; a
  photo deleted since leaves no broken picture.

### « needs you » on a request only for a real decision
- The requests page said « needs you » on nearly every request: the ledger's judge called « question » anything left
  to the person (a restart, a sign-in, a try on a phone), and that word stayed, however old, even once its session was
  gone. Now the row reads it only when a session waits on the person right now for that very brief, or when the report
  leaves them a real decision of their own (money, publishing, deleting, a choice between options, keeping or undoing
  what was done in their name), read on its words alone, while the session that asked still exists. On the live
  ledger: 23 rows down to 3.
- A question the person asked, once it came back, reads « answered »; a request done with only a chore left keeps the
  bar of work that came back; a real decision whose session is gone rests (« paused »). The side bar's count follows
  the same rule.
- The judge itself is told the same: a chore left is « done », a technical choice is not the person's question.
- Request titles, reports and new requests are written in the language the person's app shows, not the
  installation's; titles written in another language are written again, twenty every 30 s.

### A saturated machine no longer gets new work while another one is free
- One signal says a machine is saturated (CPU at 90 % or more, or memory at 92 % or more, over the last minute;
  `server/infra.ts`), and every placement reads it: a new session nobody placed (`weevils new`, `weevils do`, the
  app, the mail bridge) never goes to a saturated machine while another connected machine can run it
  (`server/machine-pick.ts`); only when every machine is saturated does it go to the least busy of them.
- A free machine without the project clones it first from its origin (`server/repo-clone.ts`, a partial clone) rather
  than leaving the session to the busy one that holds it; a clone that fails or takes over 150 s leaves nothing behind
  and the next machine is tried.
- Tests and builds (`weevils-heavy`) of a saturated machine run on an idle machine of the user's even when a slot is
  free here; a saturated machine takes no one else's job. New threads from the connector prefer a machine that is not
  saturated.
- For you no longer warns « … is out of breath » while the pool absorbs the load: one calm line says where new work
  goes, never counted as news. Only when every machine is full does an alert say so, with what happens: new sessions
  go to the least busy, tests and builds wait their turn. The « bigger plan » tip is not shown while another machine
  takes the work.
- A running session is never moved: only new work is placed.

## 2026-12-01

### Paste one line, land on « Welcome to weevils »
- No choice before the install any more: the setup page's « only on this computer / from anywhere » cards are gone.
  weevils is reached from anywhere, behind its access code; `--no-link` still keeps a machine to itself.
- `npx weevils` (and `install.sh`) asks nothing: no first name (weevboss asks in the app), no domain (`--domain` is
  still there). A new install with no way in of its own takes its stable address through the weevils relay, like a
  computer set up from the site; a re-run never does.
- Its end is short: on a computer's own screen, weevils opens in the browser by itself; the phone gets a QR code and
  the login link. No access code on a line of its own, no list of technical ways in. weevboss's first message starts
  with « Welcome to weevils 👋 », in fewer words.
- New access codes are 144 random bits (72 before; existing codes are kept). Wrong codes were already slowed and
  capped (`server/login-limit.ts`).

### weevboss and side talks answer a « hi » in about 2 seconds
- Each message from the person is weighed by rule, never by a model (`server/boss-live.ts` turnWeight): a greeting,
  thanks, a laugh, praise, « ça va ? » or the date runs at low effort on a slim context (the live part and the last
  exchanges; no request ledger, no older thread: about 20k fewer tokens to read before the first word); yes, no, a
  go-ahead or an emoji alone runs at low effort with everything; any other message keeps the chosen effort and
  everything. Measured on the live thread: a « hi » went from ~5 to 8 s before its first word to ~2 s.
- The turn started ahead (it waits at the chosen effort) is switched to low effort before it reads small talk, instead
  of answering a « hi » after a long reflection at high effort; one started by an older weevils is replaced.
- weevboss's words show while it writes them (the turn's pump streams them, the thread shows them until the message
  lands), and its running turn's transcript is read every 200 ms instead of at the next 1.5 s scan.
- The waiting turn's view is checked every 30 s between messages: a ladder that needs rebuilding is rebuilt then, not
  when the next message comes (it held that message ~7 s).
- Side talks: the next answer is started ahead while a talk is open (`server/side-proc.ts`, Claude Code in stream-json),
  the same weighing applies, and the answer's words show while they are written instead of all at once at the end.

### A question only you can answer lands in weevboss's thread too
- When a session or an automation run waits on you (a live question or approval, a finished run whose last words still
  ask a real open question, the side bar's « ? »), or a For you decision is unanswered, weevils writes one plain line in
  weevboss's thread, in its name, and your phone gets it as a notification. Nothing depends on opening For you.
- The line names the session (a link to it), says the question, and has its answers to tap right there when it has
  clear choices (a dialog's options, a decision's choices); otherwise « reply there, or just tell me here ».
- Coded, no model: the same state the app already shows, never twice for the same question, several within a couple of
  minutes in one message, a question answered meanwhile never written; once answered or settled
  (`weevils question <id> settled`), its line says « answered ✓ ». A Pause or Standby you chose holds them until the
  pace is back (a machine that lowers the pace on its own does not); tests, scratch folders and weevboss's own turns
  never get one. Details: `server/blocking-asks.ts`.

## 2026-11-30

### A file downloaded on one machine is usable on the main one
- Each connected machine's new downloads (the last day's, up to 200 MB each, finished files only) are copied within a
  minute to `~/Downloads/<machine>/` on the main machine. Only the downloads folder (`~/Downloads`, the desktop's
  localised one, the Windows side under WSL), never the rest of the home. `weevils downloads` lists each machine's
  folder; `weevils fetch <machine>:<name>` brings any other file, binary included. Off with
  `WEEVILS_SHARE_DOWNLOADS=0`; off by default on a Mac (a folder macOS guards). Details: `server/downloads.ts`.
- Agents and weevboss learn the rule: a small file goes where the work runs; heavy work on big files, or files that must
  stay put, runs on that machine (`weevils do|new … --on <machine>`); a machine offline is said plainly, and nothing
  else is used in place of the person's file.
- A leftover machine entry that never answered and has no token is no longer listed as an offline machine.

### One line that works on a new Mac, and that an agent agrees to run
- The setup page's computer line is `curl -fsSL https://get.scarville.tech/install.sh | bash -s -- --pairing-code
  <code>`: it needs nothing a brand-new Mac lacks (`npx weevils`, which needs Node.js, moves to « Other ways ») and says
  what its code is. « Open in Claude Code » hands over a prompt that names the public repository, the npm page and the
  one-time pairing code. In Opera, which empties a copied « download and run » line, it comes in two lines.
- Run by Claude Code or Codex on a Mac that needs its password (Homebrew, or Apple's developer tools), the script opens
  a Terminal window on the same line, where the person types it, instead of stopping with an error.
- The older form (`… | bash -s <code>`, `npx weevils <code>`) still works.

### A computer opens to the Internet only if you choose it
- The setup page asks first how your phone reaches the computer, two cards and nothing preselected: « only on this
  computer, for now » (nothing opened; weevboss can link the phone privately later) or « from anywhere » (its own web
  address, locked by the access code). The line appears once you pick. No pick means nothing is opened. The
  terminal's « good to know: … public HTTPS link » warning is gone; a computer kept private ends with its link for
  that computer and how to get the phone in. `--link` / `--no-link` still override.

### Fewer macOS permission prompts
- On a Mac, weevils no longer looks into the folders macOS guards (Documents, Desktop, Downloads, Pictures, Movies,
  Music, iCloud Drive and the rest of ~/Library but its caches, /Volumes) on its own: the disk scan skips them, and the
  conversation import and the 2.5 s session refresh file a conversation there by its first folder's name instead of
  reading its git repository; progress files, self-improvement checks, « uncommitted work » checks and the daily
  For you facts skip them too. Only something you do there (opening its files, starting a session in it) may ask.
- weevils runs as a copy of node named weevils (an APFS clone, no room taken, made again when node changes), so a
  prompt that still comes says « weevils », not « node ».

### Macs where Apple's git can't run
- On a Mac whose developer tools point to an Xcode app that is gone, half installed or whose license was never
  accepted, Apple's git refuses to run (Homebrew's installer gets by with the real git inside that folder, so it went
  through), and the install stopped with « could not unpack weevils ». The computer line and the installer now check
  it before anything runs git or Homebrew, and fix it for you, the password asked once for Homebrew and this: a real
  Xcode app gets its license accepted (`sudo xcodebuild -license accept`); anything else, or if that was not enough,
  the Command Line Tools become the active folder (`sudo xcode-select --switch`), installed first without a dialog
  when missing (as Homebrew's installer does). Each step said in one line. When it can't be done, they stop with the
  command(s) to run, then the same line again; an agent without sudo gets `needs_sudo` (`needs=Apple developer
  tools`). Apple's git and python3 count as present only when they really run.
- A failed unpack says git's own words, and leaves no half-made folder for the next run. The password keep-alive no
  longer prints « Terminated: 15 » when Homebrew is done.

### A « ? » only for a real question
- A finished session wears the question mark in the side bar only when its « Needs you: » line asks something that is
  yours alone and still open: spending money, publishing outside, deleting something for good, or a real choice
  between options. A note, a « merge / restart when you like », an offer, a technical step the agent should settle, a
  sign-in, something to try, or a question already put in a For you card keeps the calm check. A live session's
  plain question goes through the same filter before its card. Agents are told the same rule, and to settle
  technical choices themselves.

### Projects
- A conversation is filed by its working folder's git repository and that repository's GitHub name (origin), wherever
  the folder is: a Mac's Documents, Desktop, Developer or Projects, not only `~/projects`. A clone named differently
  joins its product (`~/code/myclone` pushing to `lastshop` is in `lastshop`). A conversation in no repository is
  never a project (no more guess from the repo names its text mentions): it stays in the side bar's strip of loose
  conversations. The home folder (a dotfiles repository) and temporary folders are never projects.

### Disk
- The weevbook no longer keeps a full copy of each conversation: raw lines get the vault's slim cuts (a tool output over
  20 KB keeps its two ends) and a pasted image is stored once, as the thread's attachment (the raw line keeps a
  reference that a resume fills back in).
- A disk budget before every write: the weevbook stays under 2 GB (`WEEVILS_BOOK_MAX_MB`; an older, bigger one keeps 1
  GB of room above its size) and the disk keeps 2 GB and 5 % free; past either, writing pauses and
  `weevbook-budget.json` says why.
- The import at install takes the last 30 days (`weevils weevbook backfill --all` for everything, `--all` on another
  computer's line too).
- A reinstall's summary says when an earlier install's copy of the conversations sits in the Trash (`leftover_gb`),
  so the agent tells the person that emptying it frees the room.

### Install
- The setup site's VPS step copies `git clone -q --depth 1 https://github.com/Sc4rville/weevils weevils-setup && bash
  weevils-setup/get/setup.sh <setup id>`: a fresh server has git but no Node.js for npx, and browsers that guard the
  clipboard (Opera's Paste Protect) block a copied `curl … | bash`. get/setup.sh does what `npx weevils <setup id>`
  does (the site's install script, downloaded whole, run with the setup id), then the clone is removed. The curl line
  stays under it, for a server without git.

## 2026-11-29

### Install
- `npx weevils` installs weevils, `npx weevils <setup id>` runs the setup site's install, and weevboss's line for
  another computer is `npx weevils join <your weevils> <code>`. The `weevils` npm package (npm/) is one file with no
  dependencies: it downloads the same script from the same address and runs it with bash, so the behaviour is the
  curl line's, unchanged. It is also what browsers that guard the clipboard against « ClickFix » scams (Opera's
  Paste Protect) let through, where they block a copied `curl … | bash` line. The curl line stays under each npx one, for a machine without Node.js (a brand-new Mac or
  server); the site's VPS step shows only curl.

## 2026-11-27

### Decisions: the person's own choices, in one post
- The few choices that are the person's alone (spend, publish outside, delete, a matter of taste) arrive as ONE For
  you post, « 3 decisions for you »: each a short plain question with its answers to tap as links, or a list to tick
  and send. A tap records the answer and sends it back to where it waits: into the session as the person's own
  message, or to weevboss with what that pick asks for; the session that asked stops asking. The post stays on top
  while a choice is open, counts down as they are answered, and is a short record once all are.
- weevboss (or any session of this machine) publishes them with `weevils decisions <file.json>`; publishing again
  adds to the open post, `replaces` clears the scattered cards the decisions stand for, and `weevils decisions`
  alone lists what is open and what was answered. Only the person's own tap answers: never a script, an agent or an
  automation's run. `POST /api/foryou/decisions`, `POST /api/foryou/:id/decide`; shared/foryou.ts `ForYouDecision`.

### A question that was answered stops asking
- A finished session whose last message ends on « Needs you: … » wears the question mark in the side bar. When the
  answer came from elsewhere (a restart done since, a card tapped, another session did it), weevboss or any agent
  can now say so: `weevils question <id> settled` (`POST /api/sessions/:id/question`). The mark goes, the agent is
  not woken, and the session's next message speaks for itself again. `weevils question <id> "One plain sentence?"`
  shows a clearer question in its place; `reset` gives its own words back. It works on a run of an automation, which
  only the person can write to.
- An automation's row: once the person has answered its newest run (that run is theirs from then on), the older
  runs left under the row no longer ask the same thing in its place.
- « Needs you: nothing awaits validation. » asks nothing, like the other ways to say nothing.
- `weevils post --help` and `weevils show --help` print the usage instead of posting a card that reads « --help ».
- The newsprint theme joins the light themes whose busy mark is darkened in the new interface.

### Nothing to type that weevils can get
- A key or a token an agent needs is looked for on the machine first (the terminal's settings, the provider's own
  tool, a sign-in already there): found, it is saved and the thread says so, with nothing asked. An agent does it
  with `weevils setup key <NAME>`; the app does it when its link is tapped.
- GitHub is never a token to create and paste any more: one link, whose tap copies GitHub's code and opens its page.
  Codex's sign-in link does the same. npm signs in by a link too: `weevils setup npm` (or a `NPM_TOKEN` asked for)
  posts npm's own web sign-in, nothing to copy back, and weevils says when it is done.
- When a field is the only way, it shows a link to the exact page that creates the key (OpenAI, Anthropic, Gemini,
  Cartesia, RunPod, Hugging Face and others, Gmail's app passwords) and a « paste » button; a key its provider
  clearly refuses is not kept, and the field says why.
- weevboss and every session are told the order: get it themselves, then a sign-in link, the masked field last.

## 2026-11-26

### Installing, in plain words
- What the line does is said before it is pasted, on the setup page and in weevboss's message for another computer:
  four short lines (one folder, a small background service, your files left alone, no surprise password), the script
  to read, the one line that removes everything, and the rest behind « See the details ».
- The installer's terminal speaks to a newcomer: plain steps, no settings names, no package-manager words, the
  service's own lines kept in `~/.cache/weevils/service.log`, a calm sentence when a step pauses, and one last line,
  « All set ✓ Head back to your phone… your machine “desk” is there ». The setup page's line shows each step too.
- Agents work on their own by default, on every machine, and the choice lives in the app: Your factory →
  Intelligence → Agents, « Autonomous » or « Ask me », and a session can have its own. The main machine's choice
  reaches the others. `--ask-permissions` / `--no-ask-permissions` still work; an install that chose asking keeps it.
- Claude Code on another computer is signed in from weevboss's thread (a link, then the code pasted in the chat):
  no terminal step on that computer. `weevils setup ask claude <machine>`.
- `--uninstall --purge` on a computer plugged in from a line also removes its weevils key and the main machine's
  entry in `~/.ssh/config`.

### A stable address for computers
- A computer set up from the setup page gets `https://<name>.tryweevils.scarville.tech`, the same after every
  restart, network change or sleep, instead of a Cloudflare quick tunnel whose address changed each time: the
  installed app, the login link and ChatGPT's or Claude.ai's connector (`…/mcp`) keep working. weevils keeps one
  outgoing connection to the weevils relay, which passes only that name's requests down it. `--handle=<name>` picks
  the name at install; `weevils address claim <name>` changes it, `weevils address release` gives it back. A
  computer on a quick tunnel moves over by itself at its next start and tells the phone. docs/stable-address.md.

### Agents
- Agent keys: a bot or a web agent writes to weevboss and reads its replies with a key of its own, made in the app's
  settings (**agent keys**): `POST /agent/v1/messages`, then `GET /agent/v1/messages/<id>?wait=25`. Each key is one
  author, named by you and set by weevils (never by what the agent writes), with one scope, shown once, kept as a
  hash, revocable at once. ChatGPT and Claude.ai keep the connector, whose address the same page shows.
  [agents.md](agents.md).
- The e-mail bridge is deprecated and off by default, even with an address and a password: `WEEVILS_MAIL_BRIDGE=on`
  turns it back on. weevboss now offers agent keys first.

### Requests
- A request where nothing moves any more (no progress for a day, or its session is gone) says **paused** and for how
  long (`paused · 3d`) in place of the quarter bar it shared with a request just sent, quieter than **needs you**.
  The list runs: what runs now, then what needs you, then everything else, newest first, on the page of all
  requests and under each session of a repo's page. What runs and what needs you is always shown: "earlier · N"
  counts only the rows after them, so a request you just made is never hidden behind the ones that wait.

### An automation's page
- **Last run** says how the run went in the first whole sentence of what it told you, as plain words
  ("I checked one new price list, which holds 4 items."): no stars, no folded list, no word cut in the middle,
  no heading of ids and dates. A run that went well loses its "Done:" (the check says it); "Stopped:" and "Skipped:"
  stay. A run that did not go well says first the reason noted when it stopped ("no progress for 52 min"), before
  what its session said last. The sentence is shown whole, no longer clamped to two lines. On the classic page, a
  task's run lines lose their stars and their cut word the same way (its newest run still opens on its report's
  first line).

### The side bar
- An automation that reruns is one row under its own name in its project's band (`Price watch · 5 runs`), with
  what came out of its newest run and when, instead of one row per run, each under a freshly written title. A tap
  unfolds its runs, newest first, and each opens its own conversation; when one of its runs waits for you, the tap
  opens that run. A run you wrote into is yours: it stays a row of its own. "N done" counts an automation once,
  whatever its runs.
- A conversation that is over but whose last message still ends on a real "Needs you:" line no longer wears the
  check of a finished one: it shows the mark of one that waits, with its question, and sits with the active rows
  instead of behind "N done". It wears no coloured band: that stays for a conversation that waits for you right
  now. For an automation only its newest run counts, so an old question does not come back at every run. Nothing
  new notifies: no notification, no For you card. The classic app shows the same mark on the row.
- Your open requests have a band of their own right under weevboss, above its conversations, so it shows without
  scrolling: **requests**, how many are open, and under the name how many wait on you (`12 need you`), counted by
  the same rule as the list. One tap opens the list, in the band's colour. It shows while a request is open; its
  switch in Your factory takes it out or pins it. The line in settings stays where it was.

## 2026-11-23

### Tests and builds
- One queue per machine: the sessions' tests, builds, checks and lints (npm, npx, pnpm, yarn, bun, cargo, go,
  pytest) wait for one of its slots, 2 on a 4-core server (`WEEVILS_HEAVY_SLOTS`), and for room (load under 1.5 ×
  its cores, 2 GB free), first come first served, instead of a dozen suites at once that all time out. A run narrowed
  to some files skips the line at a lower priority; installs, dev servers and watchers never wait. The CI's checks
  take a slot too. `weevils-heavy --status` shows the line; `WEEVILS_HEAVY_QUEUE=0` turns it off.
- With two machines or more, a busy machine's tests and builds run on an idle one (connected, nothing heavy of its
  own, load under half its cores), on the session's exact working tree, and their output, exit code and the files
  they wrote come back to the session. Only the job moves, never the conversation; installs and renders stay where
  they are. One line in Your factory > Machines, on by default; `WEEVILS_TAKE_JOBS=0` on a machine keeps others'
  jobs off it.

### Installer
- Never a system upgrade: only the missing packages (`pacman -S --needed`, the database refreshed once for those
  packages only when the mirrors 404; `apt-get install`, `dnf install`, `zypper install`, `apk add`, `brew install`
  without upgrading other formulae). On CachyOS, `pacman -Syu` failed on a held-back package and stopped the install.
  zypper (openSUSE) and apk (Alpine) are new.
- A failure ends on one plain sentence and the one command that fixes it, never a package manager's raw output (kept
  in `~/.cache/weevils/`). A computer joining from weevboss's line reports it: weevboss's thread says why it did not
  install, with the command, instead of waiting for it.

### Machines
- A joined computer dropped off at its first update: weevils-update re-ran the installer without `--secondary`, which
  made it a main machine of its own and removed its tunnel. A re-run now keeps the role, the main machine and the
  tunnel port (from `service.conf`).
- The tunnel never gives up, and before each connection the main machine lets go of the port a dead connection still
  holds (a computer that slept or changed network). weevboss says when a connected computer has not answered for
  10 minutes, with the one command to run on it, and when it is back.

### macOS
- No more "Background Items Added: node" notifications all day: every update and every restart took the launchd
  agent out of launchd and loaded it again, which macOS announces each time, named after the agent's program, node.
  The agent now runs `~/.local/bin/weevilsd` (it starts node, whose path and PATH come from `service.conf`), its file
  is only rewritten when it changes, and a restart with the same file is a `launchctl kickstart -k`.

### Themes
- Two new themes in the theme selector: **coastal** (littoral), a light seaside day (surf-blue top, sand 24/7, sea-spray
  calm band, navy ink, projects in blues from sea foam through turquoise and azure to lavender, a buoy-red star);
  **art deco** (art déco), black lacquer and gold leaf (gilded-black top, emerald 24/7, cream ink, projects in metals
  and patinas from verdigris through brass and gold to copper, a gold star, a jade AutoMark). Record: `docs/themes.md`.

## 2026-11-22

### Themes
- Two new themes in the theme selector: **botanical** (botanique), a light herbarium plate (leaf-green top, petal-pink
  24/7, cream paper, projects in greens from straw to eucalyptus, a fuchsia flower star); **vaporwave**, a dark
  pastel dusk (dusk-teal top, powder-pink 24/7, projects in muted teal → lavender → pink, a mint star). Record:
  `docs/themes.md`.

## 2026-11-21

### Requests close on what shipped, not on what was said last
- A session often ships several requests in a few commits, and its last words are about something else: those
  requests stayed open, each with a part-filled bar. When a session stops, each request it holds is now checked
  against the commits that landed since it was sent (their messages, files and changed lines), on the repository's
  default branch, the branch checked out in its own folder, and any branch named in `WEEVILS_SHIPPED_BRANCHES` (a
  preview, a staging site). A commit that shows the request done closes it, the commit's id in its note; a session's
  word alone never does. A request at rest is read again when a later commit speaks of it (a merge made after the
  session stopped).
- A request whose only missing piece is yours (an answer, a restart, a merge) reads **needs you**, in words, in place
  of a bar, however long ago and even when its session is gone.

### Autonomous: automations can become factories
- The automations section is now called **autonomous**. Every automation's small repository says what it is: a
  readable manifest (name, purpose, schedule, scope, where it works), kept in step with the app and never the other
  way round: a commit cannot move a schedule or widen an authorization.
- An automation that earned it (10 runs, a week, 8 of its last 10 good, and used, pushed or proven) can become a
  **factory**: weevils says so once in For you, and a quiet line on its page unfolds onto **Unlock**. Only your own
  tap unlocks. A factory gets its own private GitHub repository with its whole history, its own icon, and its own
  page, drawn by weevils from the panels its manifest declares. Its schedule and rules do not change.
  Record: `docs/automations/PROTOCOL.md`.

### A new install opens straight into weevboss's chat
- No page before the conversation: until weevboss has said hello and a subscription is signed in, the app opens full
  screen in weevboss's thread, on every device and at every launch, ready to type (the home is one back away). The
  hello is shown being written, not preceded by a stand-in line. Hint bubbles, tip cards and the ghost finger wait for
  the end of that first run. In weevils next too, where weevboss's screen already is the first one: it now asks for
  the hello and has the question field of a setup (masked for a secret).
- Kept, outside the chat: the access-code screen, only when the app is opened without its login link (the server
  cannot be reached without it), and the setup chips and masked fields in the chat.

### Your conversations, on your own GitHub
- weevboss sets it up in its chat: one GitHub sign-in (a code typed on github.com), a 24-word recovery code given
  once, then one question about your history. Every Claude Code and Codex conversation of every machine is kept,
  encrypted, in a private repository of yours; a computer plugged in from weevboss's line keeps its own there too, and
  a new machine gets everything back from the recovery code. Record: `docs/spec/07-vault.md`.
- A conversation now continues on a machine that never ran it, from your GitHub alone: what the agent itself wrote
  (its reasoning included, long outputs shortened) and the state of the code at each turn are kept there too,
  encrypted, and fetched only for the conversation you continue (`weevils weevbook resume <thread>`). Nothing to set
  up: each machine gets its own access to the repositories by itself.

### Themes
- Two new themes in the theme selector: **desert** (désert), a light dusty desert (terracotta top, sage 24/7, sand,
  projects in powdered earth tones, a turquoise star); **synthwave**, a dark 80s neon night (violet-black bands,
  projects in the retro-sun gradient violet → pink → orange → yellow, a cyan star). Record: `docs/themes.md`.

### Automations land their work
- Safe automation output (a new theme, copy, an added image) merges into main by itself once its checks pass (run in
  the automation's own sandbox), then the running weevils rebuilds and For you says so. Everything else gets one line in
  For you, « … is waiting for your OK », and a **Land it** button: no work left stranded on a branch.
- Writing into a session an automation started (from the app, a For you tap, or weevboss passing on your request) makes
  that conversation an ordinary session of yours: same context, no new session, and it may merge and update weevils.
  Nobody else can take a closed automation session out of its sandbox. Record: `docs/automations/auto-merge.md`.

## 2026-11-20

### The first run is a conversation with weevboss
- No tour, no card, no button: weevboss speaks first, in the install's language, from what weevils already sees
  (projects, other machines, which subscription is signed in). Without one, Claude's sign-in link is in that first
  sentence and the code is pasted in the chat (kept from the model); Codex gets its device code the same way.
- Another computer plugs in from one line weevboss gives (`curl -fsSL <your weevils>/api/join.sh | bash -s <code>`):
  a one-time code, an SSH key held to the reverse tunnel's one port, then `install.sh --secondary`.
- ChatGPT and Claude.ai: asking weevboss turns the connector on at once and gives the address and the clicks.
- With agents asking before acting, weevboss makes a project's folder itself (`weevils project new`) and hands what
  needs a terminal (an install, a repo to create) to a session that asks in the app (`weevils do`).

### Safer defaults before going public
- Agents ask before acting on every install path (`WEEVILS_SAFE=1`); `--no-ask-permissions` lets them act without
  asking. An install that never chose switches on its next installer run (an automatic update counts) and says so.
- weevils never accepts Claude Code's bypass-permissions warning by itself, and answers "trust this folder?" only
  inside the project roots; elsewhere it is a question in the app. `skipDangerousModePermissionPrompt` is written only
  after an opt-out, and removed again (or at `--uninstall`) when weevils wrote it.
- A per-machine local token (`~/.local/share/weevils/local-token`, 0600) is required for a request from the machine
  to be trusted without the access code; the `weevils` command, the updater, Vite's dev proxy and federation send it.
- A git clone updates only to the main commit named in a signed release manifest (`/main.txt` + `.sig`), checked
  with the installed release key, and only when it descends from the current one.
- The setup page and the script say, before installing, that a computer's phone link makes it reachable from the
  Internet behind the access code, and how to avoid it (`--no-link`, Tailscale).
- `WEEVILS_PRIVATE_DIRS`: your own private folders, hidden from automations and the file explorer.

## 2026-11-17

### Bring your conversations
- Claude Code and Codex conversations from another computer, resumed here in one tap. Both tools keep a conversation
  only on the machine where it ran (one file each; neither account syncs local sessions). On a new machine, the first
  screen offers « bring my conversations from another computer », and weevboss can put the same button anywhere
  (`[[setup:history]]`): one line to paste in that computer's terminal (`server/bring.sh`: reads, sends, installs
  nothing), its 300 most recent conversations listed by title, a tap brings one. The project is found among the local
  clones or cloned (same git address), its folder paths are rewritten, and the conversation opens as a finished session
  that resumes with the next message. A machine already connected to this weevils (`WEEVILS_REMOTES`) lists its own
  without the line. Details: `server/bring.ts`.

## 2026-11-13

### macOS
- weevils installs and runs on a **Mac** (Apple Silicon and Intel) with the same command, by hand or through an AI
  agent (`AGENTS.md`). The installer runs under the bash 3.2 that macOS ships, never as root, and takes tmux, jq,
  Node.js and qrencode from **Homebrew** (installed too when it is missing). `--domain` is refused there (Caddy stays
  Linux only); `--url` and `--lan` work, and Tailscale is the way in for the phone.
- The service is a **launchd agent** of your session (`~/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist`),
  started at login and restarted if it stops. `weevils-service start|stop|restart|status|logs` drives it as on Linux;
  logs in `~/.local/share/weevils/weevilsd.log`. Over SSH with no session open on the Mac's screen, weevilsd runs in
  the background until the next restart.
- Claude Code's login is read from the **Keychain**. weevilsd keeps the Mac awake while it is plugged in
  (`WEEVILS_KEEP_AWAKE=0` turns that off); a closed laptop lid still puts it to sleep.
- The install summary has two new keys, `os` (`linux` or `macos`) and `arch`. The systemd timers of the auto band and
  the bwrap jail stay Linux only. Details: [install.md](install.md#macos).

## 2026-11-10

### For you
- Next to weevboss at the top, a second word: **for you**, a stream of what the agents did, ask and suggest. One
  full-width band per item: a session's result (green), its question (amber) or why it stopped, a word from weevboss,
  a mail from an outside agent (unfolds in place), suggested automations as a carousel (✓ / ×), a way for weevils to
  serve you better, alerts, bold « did you know » about what is really in a repo, milestones, and bars that say where
  the day stands. Reply under an item, open the real conversation, launch an action: it slides out of the stream.
- The preview lives in the top band; a tap opens the stream full screen, with a line of participants to isolate
  weevboss, an outside agent, the sessions, the media or the ideas. The stream ends: « up to date ».
- **Media on purpose**: `weevils show <file> "caption"` (any session, or weevboss) puts an image or a video in the
  stream; files named in the last message of a turn join its result. Served by `GET /api/foryou/media/<id>` with
  `Range`, only for files the stream listed. `weevils post "…" [--action "label::brief"]` lets weevboss say a word
  there, with buttons.
- **Voice messages**: a word from weevboss or from an outside agent can be listened to, each speaker in its own voice.
- Generated items (weevboss's digest, ideas, insights) are written by weevilsd on a budget: only while the stream is
  being looked at, never past 85 % of a usage window, 60 model calls a day at most (plus, near Claude's limits, up
  to 120 through Codex and 16 short haiku lines). Plan and state: [foryou.md](foryou.md).
### Codex relay when Claude hits its usage limit
- weevilsd watches three signals, in plain code (no model call): the limit message Claude Code writes in a transcript
  (with its reset time), sessions that stop dead or API errors piling up, and the subscription quota read live (5-hour
  and weekly windows, the figures of the usage page).
- From 90 % of a window, Codex writes a **takeover plan** for every Claude session at work, read-only and in the
  background (`codex exec --sandbox read-only --ephemeral`), and one line says so, once per window (“you're at 90% of your week,
  I'm keeping Codex warm”); the next message is the switch, nothing in between. At 97 % (the limit has no grace period; the threshold is a setting, `WEEVILS_RELAY_AT` before any
  choice in the app) the switch is made ahead of the cut: weevboss answers through Codex (same folder, `AGENTS.md` =
  its instructions, same `weevils` command) and every working session is told to finish its step and stop. A limit
  seen after the fact opens the same episode.
- Each stopped session gets its plan (done, left, risks, what Codex intends to do), shown in one grouped view, under
  weevboss' thread and in the session's page: **approve**, **adjust** (Codex rewrites it with your note) or **wait for
  Claude**, one by one or all at once. Nothing is touched before the approval; approved, a Codex session opens in the
  same folder, linked to the Claude one (a small “relay” sign). Setting: propose a plan (default) / automatic / never.
- Background tasks of the auto band follow the same rule: on Codex only inside the bwrap jail (Codex has no deny
  list), otherwise they wait. At the reset time everything goes back to Claude: weevboss is told what Codex said in
  its place, sessions left to Claude are resumed, waiting tasks are released.
- `POST /api/relay` (mode, switchAt), `POST /api/relay/plans/:id|all` (go, adjust, wait), `POST
  /api/sessions/:id/relay` (ask for a plan). To try it on a throwaway server: `WEEVILS_FAKE_CLAUDE_USAGE=<file>`
  (a file shaped like the usage API's answer).
- Fixed on the way: an unclosed block in `src/styles.css` swallowed every rule written after it (inline setup chips,
  the language choices, masked secrets).

### Sessions cut off mid-work
- A session that dies while it was working (process or pane gone, tmux killed, crash), that stops on an API error
  (usage limit, expired login, failed compaction) or that stops without a clean end and leaves uncommitted work is now
  **interrupted**: a red row with a one-tap **resume**, a red counter in its project band (also when folded), a red
  band in its thread (resume / dismiss). Never shown as done, never with the green star.
- Each new interruption sends a push notification and posts a line in weevboss' thread; `weevils sessions` lists
  them first. Resume (`POST /api/sessions/:id/resume`, `weevils resume <id>`) restarts it with `--resume` and a message
  pointing it to its work on disk. A clean end (`/exit`, `/clear`, closed from the app, idle cleanup) is never one.
- Agent sessions now live on their own tmux server (`tmux -L weevils`; `WEEVILS_TMUX_SOCKET` to rename it): a
  `tmux kill-server` run by an agent no longer closes them. Sessions started before stay on the default server
  until they end; `wv ls` / `wv a` see both.

## 2026-11-09

### Open source
- No personal data in the code: one config file outside the repo (`~/.config/weevils/env`, template
  [`.env.example`](../.env.example)).
- English and French everywhere (app, server, installer, `wv`); the language follows the browser and can be changed
  in the bottom band. A test fails on any hard-coded user-facing string.
- One-command installer (`install.sh`) for a main or a secondary machine, optional HTTPS through Caddy, tested in
  blank Docker containers (`test/docker/run.sh`). See [install.md](install.md).
- First-run onboarding (three cards: a machine, a session, weevboss), replayable from the settings.
- Tips and action cards built from the real state (a session waiting for a while, idle sessions to close, a machine
  often maxed out…).
- First-tap hints: the first time you tap the voice logo, the green star, a project's `+` or `!`, or the 24/7 band (and the first time the repos page or conversation mode opens), a
  small flat bubble says what it is and what to do with it, once, remembered by the server for every device.
- `scripts/fresh.sh`: a blank install in an isolated Docker container, to see weevils as a newcomer; reset in one
  command.
- Ready for strangers: README rewritten (with captures of a blank install), MIT license, CONTRIBUTING, commented
  `.env.example`, `docs/email.md`. Settings that only made sense on one machine are now variables with neutral
  defaults (`WEEVILS_LOGS_DIR`, `WEEVILS_INBOX_DIR`, `WEEVILS_EXPOSE_SITES_DIR`, `WEEVILS_DISCOVER`, edge-tts voices).
  The hosting-provider lookup (ipinfo.io and a weekly web search) is off unless `WEEVILS_DISCOVER=1`.
- Security: a request counts as local (trusted without the code) only from 127.0.0.1 with no proxy header, a
  loopback Host and no Origin from another site or another local server, so a web page open on the machine or a DNS
  rebinding can no longer drive the agents. The permission-prompt trade-off (`WEEVILS_SAFE`) is documented.
- Installer: Linux checked first, WSL note, no useless QR code without a domain (the ways in are listed), `--lan`,
  Claude Code offered and its login checked, root keeps permission prompts, Caddy follows a port change, HTTPS
  checked at the end, `--uninstall [--purge]`; it no longer changes global Claude Code settings.
- Tests on the critical paths: sending, delivery and the session lifecycle (tmux layer, transcripts, status
  machine), hermetic (temporary HOME). Fixed on the way: a signed message to a Codex session was typed twice and
  reported as not received; a photo send left a duplicate "sending" bubble. `npm run check` = typecheck (app and
  server) + i18n + shell syntax + tests, ready for CI (`docs/ci/ci.yml`).
- Devil mode is turned on per device from the settings in the bottom band (shown when `DEVIL_API_URL` is set).

### weevboss, the orchestrator
- The top band is a chat with a dedicated Claude session (hidden from the projects) that has the `weevils` command
  (`sessions`, `read`, `send`, `new`, `projects`) and writes into the sessions itself. It can pick a GitHub repo,
  create a project, start or reuse a session, change a session's mode (`/model`, `/effort`…), and choose the machine.
- Three voices in every thread: you, weevboss (or another author), the agent.
- Calm by default: a general chat that grows to half the screen at most.
- Devil mode: another model behind an OpenAI-compatible API can join the same thread.
- External agents can write to the sessions by e-mail (authors + e-mail bridge, see [email.md](email.md)).

### Sessions
- The session page is the real conversation (you / the agent / what it is doing), in the project's color; the
  terminal screen is still there, folded, as a fallback. A pending question shows up in the thread with its answer keys.
- Stricter question detector: "your turn" only for a real dialog (dialog footer + options), no more false alarms.
- Short live titles: what the session talks about now (2–5 words) and what it does now (≤ 7 words), renamed
  periodically by an ephemeral `codex exec` on the subscription. A title set in the tool (`/rename`) always wins.
- Messages sent while the agent works (queued, mid-turn) show up in the thread.
- Sessions opened in a terminal that weevils cannot drive are hidden; done sessions are folded and limited to the
  most recent.
- A session outside any repo goes to the project it talks about; "misc" only when nothing matches.
- One-line session rows: tool sign (claude / codex, machine), current activity and its duration.

### Feed
- Living band order: projects with running agents move to the top (your turn > working > open > the rest by
  activity), with animation.
- Bright green spinning stars and breathing dots while an agent works.
- Faster thread: the last 60 messages first (the rest on demand), long user messages folded to 5 lines.

### Phone
- Photos in a session: resized on the phone (≤ 1600 px JPEG), dropped on the session's machine
  (`~/.local/share/weevils/inbox/`), the agent gets the path.
- Dictation (OpenAI transcription) in the sessions and in weevboss; spoken summaries.
- Installable app: add it to the home screen from Safari (Share → Add to Home Screen); enter the access code once
  in the app, then notifications become possible.
