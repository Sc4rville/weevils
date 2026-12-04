# The onboarding, inside a new weevils

Once installed, a new weevils opens on weevboss's thread, and that thread is the onboarding: no checklist screen, no
tour that blocks, no buttons (actions are coloured links in the sentence). Everything that follows starts from the real
state, said by weevils itself (no model) unless written otherwise. Code: `server/journey.ts` (pure, tested),
`server/welcome-pass.ts` (what the pass counts), `server/setup.ts` (says it), `next/src/tour.tsx` (the tour),
`server/i18n/journey.ts` and `src/i18n/tour.ts` (words).

## The first five minutes: the weevils pass

1. **The hello** (`Setup.welcome`): what weevils is (their agents work for them on their machines, even while they
   sleep, all in one place, theirs), then the pass: what weevils finds here (« 12 projects and 340 conversations, going
   back to March ») and its offer to put it all in order in **3 steps**, free to skip or write anything else. No
   « tell me what you'd like to make, a website… » any more (2026-12-04).
2. **Step 1, Claude.** Signed out: its sign-in (Claude's link, ChatGPT as the other pick). Claude Code says signed in:
   « connected » only once a first real turn answered with that login (`server/claude-confirm.ts`); until then the
   hello says weevils is checking, and the turn still running says « connected » when it answers. Never on Claude Code's
   word alone, not after a 20-s wait, not after three turns without an answer (then it says so, with a link to sign in
   again), not on another machine (its own first turn there, `/api/machine/claude/login`).
3. **The first milestone**, Claude proven: a win (the app's confetti, once), then **the question**: what they mostly
   want (pick their projects back up, drive their agents from their phone, keep them running day and night; or in a
   sentence, to weevboss). « Day and night » brings the server offer right after the pass. A request kept while signed
   out starts instead.
4. **Step 2, keep the conversations** (`server/welcome-pass.ts` counts, `server/weevbook/consent.ts` holds the
   answer): nothing of their conversations is copied before this answer, not even at install. How many Claude Code
   and Codex conversations this machine holds, what keeping them is for (every one kept, picked up again with any
   agent, on any machine) and where they go (encrypted, a private repository on their own GitHub: nobody else can read
   them), in three sentences. Then: sync everything, since a date (three months back, with its count), pick
   conversations (a list under the message, title and date, ticked, then « Sync N »), or not now. A yes starts the copy
   of exactly that (and of new conversations as they come); GitHub comes next, to keep them (one code to copy, an
   account made on the same page), and the sync line shows « 120 of 340 synced ». « Not now » copies nothing; the
   Settings line « Conversations » (Not synced · Ready: connect GitHub · Syncing N of M · Synced: N on your GitHub)
   brings the step back with a tap. No conversation at all, or kept already: step 2 says so in one line, or nothing.
5. **Step 3, the projects**: each project's main folder asked of git (on GitHub or not, work not saved there). Tidy
   them (an agent, through weevboss, with the exact list and its rules: private repositories, nothing public, nothing
   deleted, no secret), see the list first, or skip. Before GitHub, the tidying waits for it.
6. **Its end**: a win, « the essentials are in place », once every step of the pass is done or passed by.

A tap in the pass brings its next step at once; a step with nothing to choose (every conversation already in, every
project saved) says so in one line and the next one comes.

## The tour

`/#do=tour`, offered after the pass's features (weevils next only; the classic app's link says where it lives). A light
veil that never takes a tap, a halo that glides from place to place (the side bar opens and closes by itself, a place
off screen scrolls into view), and one line in weevboss's voice on an inverted band: what the place gives you, a
count, « skip the tour ». The first stop is a real tap (the menu, which opens the side bar as always); the others are a
tap-through. Stops: the menu, the projects (or where they will land), Autonomous (when there is an automation), Your
factory, For you (when it is there), the field to write in, the camera. Escape or « skip » ends it; a place gone under
the person's own tap is passed after 1.5 s. Its end offers the next step at once.

## One step at a time

After the pass, in order: the phone, notifications, another machine (a machine that sleeps gets the server offer
instead, `vps:offer`: why a VPS, on 24/7 for about €5 a month, and that a session moves between machines and Claude
accounts), then the features to try, each leaving its trace: a side talk (`/#do=side`), the requests ledger, an
automation, For you, the tour of the app, moving a session to another machine (with one), a second Claude account
(when accounts are on). Each is offered once, by what it lets the person do, as a link: `/#do=phone` (the QR code),
`/#do=push` (the one tap, or how to add the app on an iPhone), `/#do=computer` (the line for another computer),
`/#do=server`, `/#do=try.<id>`, `/#do=account`.

weevils offers the next one by itself only when all of this holds (`mayOffer`): the first three days; weevboss idle
and its thread quiet for 90 s; the person wrote or passed a step since the last offer (nothing piles up in an empty
thread); at most three a day; and not after two offers passed by in a row (it stops; weevboss takes over, below).

## Milestones

A step passed is a real win, proven by the state, celebrated once, with what it opens and one example to try. An
example is a link (`/#do=try.<id>`) that sends that very request to weevboss as the person's own (a signed-in
browser's tap only, like any message), with a brief for weevboss to keep it small and show it working.

| Passed | Proven by | Opens | Example |
|---|---|---|---|
| Claude or Codex | a first real turn answered (Codex: its sign-in) | agents can work | the question of the pass |
| The pass | each of its steps done or passed by | the essentials in place | tell me what you want to do |
| GitHub | every conversation synced (the vault's « Done ») | pick any conversation up | what was I working on lately? |
| The phone | a second device signed in since the hello | agents in your pocket | what are my agents up to? |
| Notifications | notifications turned on (first time) | told the moment an agent finishes | ping my phone when a one-minute job is done |
| Another machine | it shows up online | agents run there | what can I run on my new machine? |

## The following days

weevboss, not weevils, carries on: from 20 hours after the hello to two weeks, the hidden block of its turn may list up
to three discoveries still open (the steps not done first, then automations, voice, the camera, ChatGPT as a backup),
each with when it fits and how to offer it. weevboss slips one in only when it fits what the person is doing in that
message, made concrete with what it knows of them (their projects, their memory), then marks it
(`weevils setup mark discover:<id>`). At most one a day: nothing is listed within 24 hours of a discovery, an offer or
a milestone, and a day's messages carry the list eight times at most. `weevils setup` shows where the journey stands.
