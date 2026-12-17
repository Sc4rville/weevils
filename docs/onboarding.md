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
   machines, even while they sleep), and « about a minute ». No step counter, anywhere.
2. **Connect your AI** (always, see « Consent » below): one plain line, « Connect Claude » · « Connect Codex » (when
   this machine can run Codex) · « skip », each a link the person taps on purpose. Before that tap nothing runs on any
   AI account: no first turn, no sign-in started, no token read, never « connected ». A message typed meanwhile gets one
   line back: an AI is needed first, with the same two links. The tap (`Setup.connect`) records the choice
   (`server/ai-consent.ts`) and makes that engine weevboss's. A sign-in already on the machine is used only then:
   « Connecting Claude… », and « Claude is connected ✓ » once a first real turn answered with it
   (`server/claude-confirm.ts`; never on Claude Code's word, not after three turns without an answer: then it says so,
   with a link to sign in again). Signed out: the engine's own sign-in (Claude's link and its code pasted in the chat,
   or Codex's device code). Connected: a win (confetti, once), then the next step at once.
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
   (the app shows « 35% on your GitHub »), then « Done » when every one is in. « Not now » copies nothing; Settings'
   « Conversations » line brings the step back with a tap (`/#do=sync`). Once kept and copied, nothing about it shows
   anywhere, Settings included: the backup of new conversations is silent (2026-12-07).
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

## Consent

Reported 2026-12-05 by a newcomer on a fresh Mac where Claude Code and Codex were both signed in: the very first
message said « Claude ✓ already connected, it just answered me. ChatGPT too ✓ » (« like I already hacked all your
AIs »). Root cause: the 2026-12-04 fix (« connected » only after a real answer) made the hello itself run a first turn of
Claude on the sign-in it found, then announce it; nobody had chosen anything. The rule now: credentials found on the
machine are a fact, never a choice. `server/ai-consent.ts` keeps which engines the person tapped; `providerReady()`
(`server/provider.ts`) is false for an engine they did not, so weevboss never thinks with it; the hello asks. An install
from before the rule (`installedAt()` 0) keeps the engines it had. Another machine of the person's, linked to the main
one, takes the engines connected there (2026-12-17, `takeFromMain`): the main machine sends them with each session it
starts there and when it signs Claude in there, so a signed-in server never refuses the work for an onboarding its own
app never ran.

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
the field to write in, the camera (left out while it is hidden, next/src/camera-shown.ts). Escape or « skip » ends it; a place gone under the person's own tap is passed after
1.5 s. Its end says to write what they want to do; nothing else follows.
