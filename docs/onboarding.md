# The onboarding, inside a new weevils

Once installed, a new weevils opens on weevboss's thread, and the onboarding happens there, **at first launch, in one
go, then it is over** (decided 2026-12-04: « oublie les trucs des premiers jours », « faut que ça soit complet », « c'est
vite fait »). No checklist screen, no tour that blocks, no buttons: each step is one sentence and one tap (a coloured
link in the sentence, the phone's code, the notifications' chip), each one skippable, about a minute in all. Everything
starts from the real state and is said by weevils itself, with no model. Code: `server/onboarding.ts` (pure, tested in
`server/onboarding.test.ts`), `server/setup.ts` (says it and chains it), `server/i18n/onboarding.ts` (words),
`server/welcome-pass.ts` (counts the conversations), `server/weevbook/consent.ts` (the answer about them).

## The steps

1. **Welcome** (`Setup.welcome`, `greeting`): weevboss in one sentence (their AI agents work for them on their
   machines, even while they sleep) and how many quick steps there are.
2. **Claude** (step 1, always). Signed out: Claude's sign-in link, the code it shows pasted in the chat; on the line
   under it, ChatGPT instead (Codex), a Claude plan for those who have none, and « skip ». Claude Code says signed in:
   « already connected » only once a first real turn answered with that login (`server/claude-confirm.ts`); until then
   the line says weevils is checking, the next steps go on, and « connected » comes by itself when Claude answers. Never
   on Claude Code's word alone, not after a 20-s wait, not after three turns without an answer (then it says so, with a
   link to sign in again). Codex signed in too: « ChatGPT too ✓ ». Signed in during the onboarding: a win (confetti,
   once), then the next step at once.
3. **The phone.** From a computer: one code to scan (`[[setup:phone]]`), weevils opens on the phone already signed in.
   One more device signed in since the hello is the phone: « weevils is on your phone ✓ », and in the same step the
   one tap for notifications (`[[setup:push]]`, from the app on the Home Screen on an iPhone). The step is behind the
   person once notifications are on, or passed by. Without https (home Wi-Fi), notifications cannot work: the code
   alone. Opened on a phone first, the step is its notifications (on an iPhone in Safari: Share → Add to Home Screen
   first).
4. **The conversations**, in two sentences: syncing keeps all of them (how many there are here), so any one can be
   picked up again with any agent; they are stored encrypted on their own GitHub. Then: sync everything, since a date
   (three months back, with its count), pick conversations (a list under the message, title, folder and date, ticked,
   then « Sync N »), or not now. **Nothing is copied before this yes**, not even at install. A yes starts the copy of
   exactly that (and of new conversations as they come). GitHub not connected: its sign-in by link (one code to copy,
   an account made on the same page), or « skip »; once it is in, weevils makes the vault and says the sync started
   (the app shows « 120 of 340 synced »), then « Done » when every one is in. « Not now » copies nothing; Settings'
   « Conversations » line brings the step back with a tap (`/#do=sync`).
5. **The first request**: « You're set ✓ What should your agents do first? », with one example to tap (their recent work
   when there is some, otherwise a small notes app), sent to weevboss as the person's own request (`/#do=try.<id>`).
   Claude passed by: the end says it is the one thing left, with its link. Agents working on their own by default is
   said once here, with « Ask me first » as a link.

A tap brings the next step at once; what the state proves by itself (the phone signing in, GitHub signed in in a
terminal, Claude answering) is seen by the 5-s watch and does the same. **The person's first real request ends the
onboarding**, wherever it stood (a message that reaches weevboss's model, an example tapped, a request kept while
signed out that starts once Claude is in). `weevils setup` shows where it stands, for weevboss, which never repeats or
offers any of it.

## What an install skips

Decided at the hello, from the real state, so an existing install never redoes what it has:

- a phone already signed in (another device), or, opened on a phone, notifications already on or impossible (no https);
- conversations already kept (a vault or a hub set up before: `consent.ts`, `by: vault | hub`), or none at all;
- an install that already talked to weevboss, or was welcomed before, gets no onboarding at all.

The steps are numbered from what is left (« Step 2 of 2 »), with no number when a single step remains.

## Afterwards: nothing by itself

No milestone, no daily discovery, no step offered on a later day, no server offer. Another computer, a server, the
phone, notifications, GitHub, keeping the conversations and the guided tour come only when the person asks (weevboss
has the link for each: `weevils setup ask machine`, `[[setup:phone]]`, `[[setup:push]]`, `/#do=github`, `/#do=sync`,
`/#do=tour`), or when a request of theirs truly needs it.

## The tour, on request

`/#do=tour` (weevils next only; the classic app's link says where it lives). A light veil that never takes a tap, a
halo that glides from place to place (the side bar opens and closes by itself, a place off screen scrolls into view),
and one line in weevboss's voice on an inverted band: what the place gives you, a count, « skip the tour ». The first
stop is a real tap (the menu, which opens the side bar as always); the others are a tap-through. Stops: the menu, the
projects (or where they will land), Autonomous (when there is an automation), Your factory, For you (when it is there),
the field to write in, the camera. Escape or « skip » ends it; a place gone under the person's own tap is passed after
1.5 s. Its end says to write what they want to do; nothing else follows.
