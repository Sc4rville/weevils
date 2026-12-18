# The living conversation

How a conversation moves in weevils: weevboss's thread, a Claude or Codex session, a side talk. One layer for all of
them (`src/ui/convo/`), so they feel the same. This page is the standard: a change to how a thread moves changes this
page first. It is about motion and feedback only; colours, shapes and type are the theme's (docs/themes.md).

The question asked of every part: if it were alive, how would it breathe, react, move? And the answer is always tied
to something real. Nothing moves to decorate.

## What the best do (the research, 2026-12-14)

Read from the source of the open-source references, not from write-ups.

1. **The reveal is not the arrival.** Text lands in bursts; what is shown walks towards it at a steady pace and speeds
   up with the backlog (assistant-ui `useSmooth`: any backlog emptied in about 250 ms; llm-ui `throttleBasic`: the
   pace follows the measured rate of arrival).
2. **Never far behind.** The screen trails the real text by a few hundred milliseconds at most (Streamdown caps it at
   320 ms and squeezes its stagger rather than queue invisible words).
3. **By the word.** Never half a word (AI SDK `smoothStream`: a word and its space; Streamdown `sep: "word"`).
4. **Markdown is mended before it is read.** Open bold, links, fences are closed or held back, so nothing flashes raw
   and nothing changes shape (Streamdown's `remend`). Code, tables, pictures come whole.
5. **Opacity only, about 150 to 200 ms, never restarted.** A word already fading is not touched by the next paint.
6. **Only the end is worked on.** Finished blocks are left alone; the spans made for the fade go once the reply is
   whole (Streamdown memoises all but the last blocks; llm-ui, which re-reads everything each frame, is the
   counter-example).
7. **The bottom is followed, and let go at once.** Any upward intent releases it, coming back down takes it again
   (StackBlitz `use-stick-to-bottom`); what arrives meanwhile is announced, never forced on the reader.
8. **How often decides how much.** What is seen a hundred times a day barely moves; a rare moment may have a little
   more (Rauno Freiberg, « Invisible details of interaction design »; Emil Kowalski, « Great animations »). Motion is
   interruptible, eases out, stays under 300 ms, never bounces when in doubt (Apple, WWDC23 « Animate with springs »),
   and only moves what the compositor moves alone: transform and opacity (Vercel's design guidelines).

Not verifiable from a source, so not copied: what ChatGPT, Claude.ai and Gemini do inside. Their visible behaviour (a
sign of life for the whole wait, words fading in, no text cursor) agrees with the above.

## The rules

- **Real state only.** Each motion has a cause in the runtime: your send, the server's receipt, a reaction, a turn
  working or queued, a tool step, words written, a turn ending. No timer pretends.
- **Flat.** Opacity, a short move, ink. No glow, no blur, no sparkle, no overshoot, never from nothing (scale 0).
- **Transform and opacity.** Never height, width or margins: nothing in a thread is pushed by an animation.
- **History is still.** Only what happens while you watch moves. A thread opened, an older page loaded, a message
  read again: just there.
- **Reduced motion** (`prefers-reduced-motion`): moves stop, a short fade or the still state stays, words are all
  there at once. A hidden tab animates nothing and has caught up when it comes back.

One curve out (`--life-out`), two times (`--life-fast` 160 ms, `--life` 240 ms): `src/ui/convo/life.css`.

## Part by part

| Part | Alive, it… | Bound to |
|---|---|---|
| **The box** | waits with its caret: focused on a computer, a resting caret on a phone (no keyboard by itself). Its send arrow wakes when there is something to send, goes down under the finger, fires once. A file joins with a short rise. While you dictate, the mic shows your real voice level. | focus, the text, the files, the microphone's own stream |
| **Your message** | leaves the box and settles in the thread, from where the box is. A touch lighter until the server has it, full once received. The box is empty in the same frame. Not sent: it comes back into the box, with the reason. | the send, the outbox receipt |
| **Your message, while it waits** | sent while the agent works, it is never refused: it waits behind the turn under way. The same bubble, held back: its tint thinned, a fine dashed edge, at the foot of the thread, after what is being written. Several wait in the order sent. One small sign for all of them, astride the last one's edge: a dot that breathes and « Send now ». When the agent reads it, it fills in where it is: the same element from the box to the thread, nothing moves. | the runtime's own queue (`Message.queued`: `SessionDetail.waiting`, `Snapshot.mainWaiting`, a side talk's `waiting` turns) |
| **Received** | its reaction settles on the bubble's corner (seen, handed over, being worked on, done). | `Message.reaction` |
| **At work** | one line: the mark (weevboss's logo breathing, the star for an agent), what it is doing in plain words rolling when it changes (a phrase stays at least 0.7 s), the time after ten seconds. « Will read your message next » when yours waits behind the turn. | working, queued, the live tool step, a talk's `doing` |
| **Words** | come by the word at a steady pace just behind the real text; each new word fades in alone; the paragraph being written is the only one worked on. Code, a table, a diagram come whole. While words come, the mark rests: they are the sign of life. | the draft the server streams (`event: draft`), or a whole message paced over at most 1.4 s |
| **The reply lands** | takes the place of its draft and carries on from the same word: nothing shown twice, nothing folds or unfolds. | the message replacing `mainDraft` / a talk's draft |
| **A message arrives** | is there at once and settles from 6 px under its place; the thread follows it down. | a new message at the end while you watch |
| **You are reading above** | nothing moves you. A mark at the bottom says there is more; a tap glides down. | scroll position (`useFollow`) |
| **Tool steps** | stay one calm line that rolls its words; finished steps fold behind the reply they led to. | the last tool step |
| **A turn ends** | after real work (20 s or more): the mark stops, « done in 2 min » for a moment, then the line goes. A quick reply ends with nothing. | working turning false while you watch |
| **An error** | nothing shakes: the words, in place, and what to do. | the send's failure, `apiError` |

## A message sent while the agent works

You are never blocked from sending: no box is disabled, hidden or held because an agent is busy, and nothing asks you
to stop it first. What you send then waits its turn, and the app shows it waiting from the runtime's own state, never
from a guess.

- **Where it waits, and how weevils knows.** Claude Code keeps its own queue and writes it in its file
  (« queue-operation » lines: `server/transcripts.ts` `waitingOf`); a structured session's words come from its pump
  (`server/claude-pump.mjs`). Codex shows its queue on its screen (« Queued follow-up inputs »: `server/terminal.ts`
  `codexQueue`) or holds it in its daemon (`server/codex-bridge.ts`). weevboss's turns queue on disk, each message
  with its own identity even when one turn reads several (`server/boss-turns.ts` `Said`). A side talk marks its turns
  `waiting` (`server/side-talks.ts`). An automation's talk and the other model answer one message after the other.
- **Whose message waits.** In weevboss, only a confirmed personal input appears in `Snapshot.mainWaiting`
  and can offer “Send now”. The technical count `mainQueued` still includes internal work. A native delivery
  keeps its client ID distinct from the provider's queue row ID. Without a verified client binding a native
  Codex row stays unassigned, even if its words match. For screen and transcript echoes, the private origin
  record must match the complete visible input within the time window and identify a single author.
  A person can quote an agent signature verbatim. Coordination stays in the source history with its author
  and thread, outside personal bubbles and requests. Hiding an ambiguous row never changes delivery.
  Project sessions keep their own private input records, separate from the weevboss journal. A signed
  report can appear as folded coordination in session detail. Only personal messages can replace a
  local send or offer “Send now”. After a native Codex start, the provider turn ID links the received
  input to its original delivery. A stale queue row for that same delivery disappears from the display
  while the provider count remains authoritative. Two reports about the same topic stay distinct.
- **When it is read.** In order, each once. Claude Code reads a waiting message at its next step inside the turn, or
  as its next turn; Codex and weevboss at the end of the turn; several that waited may be read together.
- **Send now** is the conversation's own stop: it cuts the turn under way, and what waited is read at once, in order.
  So a stop never leaves a message unread: Claude Code and weevboss read their queue by themselves once the turn is
  cut; Codex puts its queue back in its input box, and weevils sends it from there, once (`core.ts`
  `sendCodexQueueBack`); a side talk answers what waited next. The stop sign in the box does the same thing.
- **One identity.** A message is delivered once (the outbox), and is one element on screen from the box to the
  thread: its stand-in, the copy that waits, the copy the agent read (`bits.tsx` `Messages`, convo/thread.tsx `held`).

## Where the words really stream

- **Streamed for real** (deltas on the open event stream, `event: draft`, server/core.ts): weevboss's turns started
  ahead, side talks, the other model's answers.
- **Paced honestly** (the whole message exists; its reveal takes 0.25 to 1.4 s by its length): a weevboss turn started
  cold, and every Claude Code or Codex session run in a terminal: their words are only written to the transcript once
  a block is finished, and nothing honest can be read before that.

## Where it lives

- `src/ui/convo/pace.ts`: how much is shown now (pure). `cut.ts`: where a reply may be cut, and its mending (pure).
- `live.tsx`: the reveal (`LiveText`, `Words`, `LiveBlock`), and the ledger that lets a reply carry on from its draft.
- `thread.tsx`: your message's flight, a message's arrival, the mark that says there is more below, a message that
  waits (`held`, `Mine`'s state, `QueueTag`).
- `presence.tsx`: the line at work, its rolling words, the end of a turn. `drafts.ts`: the streamed drafts.
- `life.css`, `presence.css`, `composer.css`: every keyframe of a thread.
- Used by `src/ui/bits.tsx` (`Messages`, `Composer`, `Working`), `next/src/chat.tsx`, `src/ui/pages.tsx` (a session),
  `next/src/side-talk.tsx`. A new place that shows a conversation uses these, never its own copy.
