# The creed, with its reasons

weevils' design comes from a few convictions held across every screen of the app. Pages keep the convictions, not the
app's look: inside a page, the subject decides how it looks. This file says why each rule exists and what it looks
like in practice.

## 1. Every element has a job

A page is read by someone with little time and full attention for a few seconds. Each thing on it either helps them
understand, decide or act, or it takes from those few seconds.

- Ask of every element: what does it help the reader understand, decide or do? No answer: delete it.
- Labels that repeat what the layout already says go ("Summary" above a summary, "Details" above details).
- An icon earns its place when it is faster to read than the word it stands for; otherwise the word alone.

| Don't | Do |
|---|---|
| A "Key metrics" heading over three stat tiles | The three numbers, each with the words that make it mean something |
| An icon before every bullet | Icons only where they tell items apart at a glance (a brand, a status) |
| A footer of credits, versions and timestamps nobody asked for | One quiet line with the date the data is from, if it matters |

## 2. Not less content: more useful content

Minimalism is not emptiness. A page with three words and a big gradient has removed the wrong things. The goal is a
high density of usefulness: everything shown helps, and everything that helps is there.

- Put the real material on the page: the actual screenshot, the clip, the number with its unit, the example output,
  the before and the after, the price, the date, the name of the thing.
- Prefer showing to telling: a picture of the new screen beats a sentence describing it; a tiny live demo beats both.
- A long page is fine when every part earns its place and the structure lets the reader skim and jump.

## 3. Understood at a glance, deep on demand

- The top of the page, on a phone, answers: what is this, what changed or what did we find, and why should I care.
  The headline is that answer, in plain words.
- Detail is layered: a summary everyone reads, then the parts that interest only some, one tap away (a fold, a tab,
  a filter, a "see all").
- Never make the reader hunt: what most people want is visible; what few want is reachable; nothing is buried.

## 4. Subtract first

The best version is usually reached by removing. Before adding a section, a control or an effect, look for what can
go. Before publishing, look in the mirror and remove one accessory. "One line per item; emptiness is part of the
design" is how the app itself is built.

## 5. Contrast, not lines

Structure comes from space, size, weight, tone and colour, not from drawing lines around things.

- Items stand apart by the space between them, or each on its own soft surface one step off the ground.
- Emphasis is weight, size and contrast; a link reads by its colour, not an underline.
- Tables: tone for alternate rows, never a grid of hairlines.
- Kept on purpose: the shape a control needs (a checkbox, a switch's track), an edge on something that floats over
  arbitrary content.

## 6. Beauty from the subject

A page about a film render, a quarterly report and a list of grants should not look alike. Their palettes, type and
layouts come from their worlds: the medium, the material, the mood, the people who read them.

- One memorable element per page: a hero visual, a type treatment, an interactive centerpiece. Everything else stays
  quiet, aligned and consistent, so that one thing lands.
- One system per page: set colours, type scale, spacing and grid at the start, and keep every section on it. A
  section in a style of its own pollutes the page, the way a widget piled on top pollutes an app. No freestyle.
- Award-level is the bar: the bank (`../bank/`) shows what that looks like. Take ideas, never copy.

## 7. Interaction that answers

Interaction is how a page becomes an interface instead of a document. It is welcome everywhere it answers a question
the reader has.

- Good jobs for interaction: filter a list to what concerns me, compare two options side by side, drag between before
  and after, scrub through time, expand a detail, copy a ready text, choose and send, play a clip, try the thing.
- Every control shows its state (what is selected, what is filtered) and responds at once.
- Hover is a bonus on desktop, never the only way to reach something: phones have no hover.
- Decorative interaction (tilting cards, cursor trails, hover zoom on everything) answers nothing: leave it out.

## 8. Real progress, real dopamine

People come back to pages that make them feel progress. That feeling comes from real things, made visible.

- Show the win concretely: what now works, for whom, since when; the number that moved, from what to what.
- Vary the formats inside a page: an action to take, a progress, something learned, something to think about, a
  visual. A page that repeats one sentence shape twenty times reads like a log.
- Celebrate briefly and honestly: a small moment of motion or colour on a real win, never confetti on routine.

## 9. Plain, positive words

- The reader's words, not the system's: "your phone gets a notification", not "push dispatch via VAPID".
- Short sentences, sentence case, active verbs. A button says what happens ("Copy the reply", "Send my choices").
- No ids, hashes, file paths, commands, stack traces, agent notes or transcripts on a page for a person.
- Calm and positive: normal states are never red; a problem says what happened and how it gets fixed.
- No small grey helper texts explaining the interface: the layout explains it.

## 10. Honest

- Real data only. If something was not checked, say so in plain words where it matters, once.
- When there is a choice, mark the recommended option and say why in one line; the choice stays the person's.
- A page is a view, never a permission: it does not authorize spending, publishing outside or restarting work.

## Where these come from

The app's own rules (subtract first, contrast not lines, no small texts, plain words, integrate rather than pile on,
positive colours, results as living pages, wins made visible) and the design practice of the best teams in the bank:
studios that give each brief its own identity, editorial data teams, and product teams known for their release pages.
Reading for an ADHD brain shaped rules 3, 8 and 9 (lead with what matters, make progress visible, keep the working set
small) and helps every reader.
