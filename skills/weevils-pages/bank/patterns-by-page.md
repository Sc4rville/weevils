# Patterns by page type: recipes distilled from the exemplars

Open this file after `references/page-types.md`, when you are planning a page and want the detailed version of its
recipe: the sections in order, what must be on a 390 × 844 phone screen before any scroll, the type scale and density,
which interactions earn their place, the motion that helps, and the three mistakes that sink most pages of that kind.
Each recipe names the exemplars it comes from (links in `exemplars.md`), so you can open the source of a pattern
before using it. These are starting points with opinions, not templates: the subject still decides the look.

Sizes below are CSS pixels at a 390 px wide phone, then the desktop size after the arrow. Body text stays 16 to 18 px
everywhere (see `references/craft.md`); the numbers here are for the parts that differ by page type.

## 1. Release notes, what's new, launch page

From: Shopify Editions, Linear changelog and launch pages, Raycast, Things, Notion, Obsidian, Apple's iOS page and
"All New Features" list, Figma's Config recap, Supabase Launch Week, Dia release notes, Opal Tadpole.

**Sections, in order**

1. A quiet masthead line: product, version, date ("weevils 1.1, 17 December"). Not a hero by itself.
2. The headline: what changed for the reader, as a claim ("Updates now install themselves"), plus one sentence on
   why it matters. Linear's launch page proves a point of view beats a feature list.
3. The biggest change, shown: a short muted loop, a real screenshot, or a tiny live demo. Full-bleed on a phone.
4. A chapter index when there are three or more big changes: short chip labels, sticky under the top edge on a
   phone, a side list on desktop, highlighting the current chapter (Shopify, Figma recap).
5. One chapter per big change, at most five or six: benefit headline, one to three sentences, one real visual, and
   how to use it in one line ("Open settings, tap Appearance"). A before/after when the change is visible.
6. "Also new": the smaller changes grouped by area, one line each, the area in bold first (Raycast, Linear). Over
   about twelve lines, fold each group.
7. Fixes, short and warm ("No longer broken" is Obsidian's phrase), grouped by area, folded by default.
8. How to get it ("it arrives by itself" or the one step), then "coming next" clearly separated from what shipped.
9. A link back to earlier releases, ideally titled, not only numbered (Dia).

**Above the fold on a phone:** the masthead line, the headline in two or three lines, the one-sentence why, and the
top third of the hero visual so the reader sees there is more. No tall nav bar, no logo wall, no "scroll down" arrow.

**Type and density:** headline 34–42 px → 56–72 px, tight leading (1.05–1.1). Chapter headlines 24–28 px → 32–40 px.
Long-tail lines 15–16 px. Density rises as the page goes down: chapters get a screen each, the long tail is compact
like Obsidian's. With dozens of items, use Shopify's three depths (showcase with media, standard with a thumbnail,
one line) instead of giving everything the same weight.

**Interaction that earns its place**

- The chapter index tracking the scroll: it orients and lets people jump.
- A before/after slider on a visual change; a toggle that applies a new option to the page itself (a theme, a
  density) so the reader tries it instead of reading about it (Dropbox Brand, Grids).
- Tabs only when the audience splits (platforms, as Raycast does); a filter only when the long tail passes ~30 items.
- Folds for the long tail and for fixes, with a summary that is a useful sentence ("12 smaller improvements to the
  phone app").
- A copy button when there is something to paste.

**Motion that helps:** the hero loop (muted, `playsinline`, with a poster, paused under reduced motion); one reveal
per chapter visual the first time it enters; the after image sliding over the before. Nothing else moves.

**Three mistakes:** a commit or ticket list with internal names; every item the same size and the same sentence
shape; big claims with no picture of the thing.

**A v1.1 release page sketched for a phone**

```
weevils 1.1, 17 December             <- masthead, small, quiet
Updates now install themselves,      <- headline, 2–3 lines
and step back if anything breaks
One sentence: what this means for you.
[ hero: 6-second loop of the update happening ]
( Updates ) ( Phone ) ( Pages ) ( Faster )   <- sticky chips
## Updates that look after themselves
two sentences + screenshot + "nothing to do"
## ...one chapter per big change...
Also new  ▸ Phone (5)  ▸ Pages (7)  ▸ Settings (3)
Fixed     ▸ 14 things that no longer break
It arrives by itself. Coming next: ...
```

## 2. Report, audit, data story

From: The Pudding, NYT The Upshot, Our World in Data, FT visual journalism, Reuters Graphics, Stripe's annual letter,
the Stack Overflow survey, State of JS.

**Sections, in order**

1. The finding as the headline, in plain words, and one sentence of context.
2. Two or three key numbers, each with what it means ("12 of 40 pages load in under a second"). Stripe's letter
   leads with one figure and its meaning; one strong number beats a row of tiles.
3. The main chart, titled with its takeaway, annotated on the marks, not in a legend.
4. Findings ordered by importance. Each: a claim, its evidence (chart, table, example), what to do about it.
5. The explorable layer: a sortable table, segment tabs, a "find your case" search (The Pudding's film dialogue).
6. Method and limits, short; sources and data download at the very end.

**Above the fold on a phone:** the finding, the first key number with its meaning, and the start of the main chart.
If the reader must scroll to learn the result, the order is wrong.

**Type and density:** headline 30–38 px → 44–56 px. Chart titles are sentences at 18–20 px, bold. Annotations
13–14 px, set right next to the mark. Tables 14–15 px, tabular numbers, right-aligned. Generous space around
charts; findings in short paragraphs (three sentences or fewer).

**Interaction that earns its place**

- Predict, then reveal (the Upshot's "You Draw It"): when the gap between belief and data is the story.
- View switch chart / table / map (Our World in Data) and segment tabs (the Stack Overflow survey) for the same data.
- Sort and filter on tables longer than a dozen rows; tap a point for its exact value.
- Scroll steps (Scrollama) only for a real sequence, and the text must make sense with the effect off.
- A time scrub when change over time is the point.

**Motion that helps:** marks that move to their new position when the view changes, so readers keep track of each
item; one scroll-driven sequence at most. No counters spinning up to static numbers.

**Three mistakes:** method first and result last; charts without a takeaway title or with a distant legend; a chart
that is unreadable at 390 px (too many series, tiny labels) where a sorted bar or a small multiple would do.

## 3. Dashboard, live status

From: GitHub Status, Plausible's live demo, Linear Insights, Tremor's dashboard, Vercel Observability, the Stripe
Dashboard home.

**Sections, in order**

1. The state in one sentence ("All systems normal", "2 things need you").
2. What needs the person, as a short list of items with one action each; if nothing, say so in one calm line.
3. Three to five key numbers, each with its change against the previous period and a small sparkline.
4. One main chart with a time-range switch (24 h, 7 days, 30 days).
5. Breakdown panels (by source, by page, by project) where tapping a row filters the whole dashboard (Plausible).
6. History: incidents or events by day, with calm days shown as calm (GitHub's "No incidents reported").
7. "Updated 12 seconds ago" and the data's limits.

**Above the fold on a phone:** the state sentence, the attention items (or "nothing needs you"), and the first two
numbers. Panels and history come after.

**Type and density:** key numbers 28–36 px → 40–48 px, tabular figures, unit small beside them; labels 13–14 px.
Status in words plus a mark, never colour alone. Panels can be dense (lists of 5–10 rows with bars behind values),
the top stays sparse.

**Interaction that earns its place**

- A segmented time-range control that re-renders everything at once.
- Tap a row or a bar to filter; tap a number to drill into its items (Linear Insights).
- Per-day uptime bars with the day's detail on tap (status pages).
- Live refresh at a calm pace (10 s or more), with a visible "updated" time and no jumping layout.

**Motion that helps:** a number that changes cross-fades or ticks once; a new item slides into the attention list.
One live indicator at most; no pulsing everywhere.

**Three mistakes:** twelve tiles of equal weight; red and amber for normal states; numbers without a comparison or a
unit, so nobody knows if 1,204 is good.

## 4. Media library, gallery, portfolio, a finished render

From: Are.na, Cosmos, Savee, Immich, museum collections (Cooper Hewitt, Rijksmuseum, Art Institute of Chicago),
Glass, HTML5 UP's Multiverse and Lens.

**Sections, in order**

1. A one-line title with the count ("48 renders from the spring campaign"), then filter chips if there are groups.
2. The grid, grouped by what the person thinks in (project, series, date), newest or best first.
3. A full-screen viewer: the piece as large as possible, next and previous, swipe, close, and the details folded
   (format, size, date, where it goes), with download or copy link.
4. For a single render: the piece first and large, one line of what it is, versions or alternates, details folded.

**Above the fold on a phone:** media, immediately. Two columns (justified rows or masonry) that keep each piece's
aspect ratio; the first piece may span both columns. No intro paragraph.

**Type and density:** almost no type. Group headers 15–17 px bold; captions 13–14 px, one line, only when they add
something the image cannot say. Tight gutters (4–8 px) so the work reads as a collection; more space between groups.

**Interaction that earns its place**

- Filter chips with counts (type, project, version); search by colour when colour matters (Cosmos, Cooper Hewitt).
- A date scrubber along the edge for long timelines (Immich).
- The viewer: swipe on touch, arrows and Escape on a keyboard, pinch or tap to zoom on large images.
- Play on tap for video, with a poster; compare two versions with a slider or side by side.

**Motion that helps:** the thumbnail growing into the viewer (View Transitions as an enhancement), a short fade as
lazy images arrive. No parallax, no tilt on hover.

**Three mistakes:** cropping everything to squares; captions longer than the work; loading every file at full size
(use sizes near display size and `loading="lazy"`).

## 5. Proposal, pricing, comparison, a choice

From: Linear, Supabase, PostHog and Notion pricing; Apple's compare pages; RTINGS; Wirecutter; Choose a License;
GOV.UK's check answers pattern; Shape Up's pitch format; Ink & Switch's local-first essay.

**Sections, in order**

1. The question in one line and the recommended answer, marked as recommended, with why in one line (Wirecutter's
   "Our pick").
2. The options, two to four. Each: a name that says who it suits, what you get, what it costs (time, money, risk),
   and the choose button. Shape Up adds the "appetite": how much time this is worth.
3. A comparison on shared axes when options differ on the same things (Apple compare, Linear's table): cells say the
   actual value ("2 teams", "3 days"), not just a tick.
4. Worked examples with totals for typical cases (Supabase, Neon), or a live total as options are ticked.
5. Risks and no-gos, short ("Flaws but not dealbreakers").
6. A review of what was chosen, each line with a change link, then the send button (GOV.UK check answers).

**Above the fold on a phone:** the question, the recommended option with its why and its button, and the top of the
next option so the reader knows there is a choice.

**Type and density:** option names 20–24 px bold; the cost of each 28–32 px tabular. Comparison tables 14–15 px with
the first column sticky when the table scrolls sideways; zebra tone, not rules. Options side by side from about
720 px; stacked below that.

**Interaction that earns its place**

- Ticking options updates the total (time, price) at once (PostHog's calculator does this for usage).
- Pick which two or three options to compare (Apple) and "show differences only" when rows are many.
- Start from the reader's situation when they cannot name what they need (Choose a License's three paths).
- A summary of choices with change links before sending.

**Motion that helps:** the total counting briefly to its new value; the chosen option filling in; a row lighting up
in the table when its option is focused.

**Three mistakes:** no recommendation; options that differ only in wording; a grid of ticks that hides the limits
and the cost. And offering every option stacked: recommend a small set instead.

## 6. List to act on: leads, opportunities, inbox

From: Superhuman, Linear Inbox and Triage, HEY, GitHub notifications, Clay, Pipedrive, Hacker News.

**Sections, in order**

1. One sentence: how many are worth acting on now, and the best one, fully actionable right there.
2. Streams or tabs by what changes the decision (Superhuman's split inbox, Linear's Priority / Other, HEY's Imbox /
   Feed / Paper Trail), each with its count.
3. Rows, best fit first. Each row: title, where it comes from, why it fits in one line, the date or deadline, and
   one primary action (open, copy the prepared reply, apply). Secondary actions (snooze, skip) on swipe or a small
   second button, not in a menu.
4. Done and skipped, collapsed at the end, with undo.
5. The empty state: what was cleared and what happens next.

**Above the fold on a phone:** the summary sentence and the top three or four rows with their action buttons
visible. The reader should be able to act without scrolling.

**Type and density:** rows 64–88 px tall; title 16–17 px semibold; source and date 13–14 px in quiet ink; the reason
one line, truncated only when a shorter phrasing is impossible. Hacker News density (one line per item) suits
scanning a long list; prepared replies need roomier rows.

**Interaction that earns its place**

- One tap for the primary action; copy shows "Copied".
- Mark done or skip, and the row leaves with undo (Linear Triage's accept / decline / snooze model).
- Filter chips with live counts by what changes the decision (deadline, fit, source); snooze to a time.
- Keyboard on desktop: j/k to move, one key per action (Superhuman, Linear).
- State kept within the visit with the kit's `store`; never required.

**Motion that helps:** the row collapsing in about 200 ms when done, the counts ticking down, an undo toast for a few
seconds.

**Three mistakes:** every field shown on every row; the action hidden in a menu; stale or closed items still listed.
Anxious counters ("59 open, 40 stale") belong in the same bin.

## 7. Mini tool, playground, explainer

From: Excalidraw, tldraw, Squoosh, Realtime Colors, Utopia, ray.so; Josh Comeau's interactive guides, Bartosz
Ciechanowski's explainers, Red Blob Games, Nicky Case, Seeing Theory, Neal.fun.

**Sections, in order (tool)**

1. The tool, working, with good defaults so the first screen already shows a good result (Excalidraw opens ready).
2. The two or three controls that matter most, next to the result (above it on a phone); the rest grouped and
   folded.
3. Presets that set everything to a good combination; reset.
4. The output (text, file, link) with one-tap copy or download (Utopia's CSS, ray.so's export).
5. "How it works" folded at the end, short.

**Sections, in order (explainer)**

1. The question and the answer in one sentence.
2. Steps, each one idea with a live figure; one example carried through the whole page (Red Blob's A*).
3. A "try it" sandbox at the end, then further reading.

**Above the fold on a phone:** for a tool, the live result and its main controls; for an explainer, the question,
the one-sentence answer and the first figure.

**Type and density:** control labels 14–15 px; values in tabular figures beside their control; explainer body 18 px
with figures at full column width or wider. Few controls per screen; group by concern.

**Interaction that earns its place**

- Live updates on every change; no Apply button. One state object every control writes and every view reads.
- Direct manipulation over sliders when possible: drag the thing itself (Red Blob, tldraw).
- One variable per demo (Josh Comeau), so cause and effect are obvious.
- A before/after split for any transformation (Squoosh).
- Predict, then check (Nicky Case): ask before showing.

**Motion that helps:** here motion is the content: simulations, springs, flows. Run them with
`requestAnimationFrame`, pause them off screen, and offer step buttons under reduced motion.

**Three mistakes:** an empty first screen; a wall of controls with equal weight; output that needs explaining or
cannot be copied.

## What the award winners share (use as a final check)

From the sites in `galleries-awards.md`, the traits that transfer to a small page:

- One memorable idea, carried through (Grids' toggle, Dropbox Brand's playable guidelines, MindMarket's single line).
- The content demonstrates itself: the library animates (Anime.js), the specs are shown as objects (Opal Tadpole),
  the typeface is the decoration (Pangram Pangram).
- A tiny palette, often two colours named on the jury page, used with discipline.
- Delight in small places (a footer, an empty state, a 404) that never slows the main task (Mana Yerba Mate).
- Scroll that carries the reader between scenes, in plain CSS when possible (Terminal Industries).
- Their weakest jury scores are usually accessibility: do better than them there.
