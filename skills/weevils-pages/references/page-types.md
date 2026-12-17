# Page recipes

A recipe is a starting structure, not a template: the subject still decides the look. Each recipe names what goes
first on a phone, how the page is built, the interaction that earns its place, and the usual mistakes. The bank's
`exemplars.md` and `patterns-by-page.md` list real pages of each type to learn from.

weevils' kinds (`--kind`): `report`, `preview`, `opportunities`, `library`, `render`, and `proposal` (drawn by the
app). A release page or an explainer is a `report`; a tool or a made page is a `preview`. Any page can be a sub-page of
another (`--parent`).

## Release, what's new, changelog (`report`)

- **First on a phone:** the version and a one-sentence promise of what it changes for the reader; the single biggest
  change shown, not described (a screenshot, a clip, a tiny demo).
- **Structure:** a few chapters, one per big change, each a headline that is a benefit, one or two sentences, and a
  real visual. Then the smaller things, grouped and short. Then how to get it (or "it arrives by itself").
- **Interaction:** jump between chapters (a sticky index that tracks the scroll), before/after sliders on visual
  changes, a theme or option you can try right on the page, folds for the long tail.
- **Mistakes:** a commit list; every item the same size; internal names; features described with no picture.

## Report, audit, summary (`report`)

- **First:** the conclusion in one or two sentences and the two or three numbers that support it, each with what it
  means ("12 of 40 pages load in under a second", not "30%").
- **Structure:** findings ordered by importance, each with its evidence (chart, table, example) and what to do about
  it; method and limits at the end, short.
- **Interaction:** sort and filter tables, expand a finding into its evidence, toggle between views (by week, by
  project), hover or tap a chart point for its value.
- **Mistakes:** the method first and the result last; charts without a takeaway title; tables nobody can sort.

## List to act on: leads, opportunities, inbox (`opportunities`)

- **First:** how many are worth acting on now and the best one, ready to act on.
- **Structure:** one row per item: its title, where it comes from, why it fits in one line, the date or deadline, and
  one action (open, copy the reply, apply). Best fit first.
- **Interaction:** filters by what changes the decision (deadline, fit, source), copy the prepared text with one tap,
  mark done or skip so the list shrinks, remembered within the visit.
- **Mistakes:** every field shown for every item; the action hidden in a menu; old or closed items still listed.
  For JSON data, `weevils page list` already builds a good list: use it unless the subject needs more.

## Library, gallery, collection (`library`)

- **First:** the media itself, large, newest or best first; no intro paragraph.
- **Structure:** a grid or masonry that respects each piece's aspect ratio, grouped by what the person thinks in
  (project, series, date); a viewer that opens a piece full screen with next and previous.
- **Interaction:** group or filter chips, a full-screen viewer with swipe, play on tap for video, download or copy
  link per piece.
- **Mistakes:** cropping everything to squares; captions longer than the work; loading every file at full size.
  `weevils page library` builds a sorted media library from folders.

## Render, a finished piece (`render`)

- **First:** the piece, as large as the screen allows, playing or ready to play.
- **Structure:** the piece; one line of what it is; versions or alternates if any; the details (format, length,
  where it goes) folded away.
- **Interaction:** play, scrub, compare versions side by side or with a slider, full screen.
- **Mistakes:** a frame or mockup that shrinks the work; text over the work.

## Proposal, options, a choice (`proposal`)

`weevils page proposal <file.json>` makes a page the app draws itself: one tappable card per option, the recommended
one marked, a send control wired to the session. Never build a choice as your own HTML: no boxes to tick, no « ? » or
« Explain » buttons, nothing rotated.

- **Never a gate.** Mark the option you recommend (`"recommended": true`; none marked, the first is) and go ahead with
  it at once; a pick that comes later steers or adds. Only spending money, publishing outside or deleting something
  for good waits for the person.
- **First:** what there is to choose in one line (`why`); each option's `what` says what the person gets, `cost` what
  it costs (time, money, risk).
- **Mistakes:** options that differ only in wording; no recommendation; offering everything (recommend a small set).

## A big topic: a page and its sub-pages

Like Notion: an overview page, then each part its own page filed under it (`--parent <overview slug>`). The person's
side bar shows the overview, its sub-pages when it unfolds; the overview's screen lists them under its title.

- **The overview:** the result in one sentence, then one short block per part, each ending on a link to its
  sub-page by its address (`[Hotels](/p/report/trip-hotels)`: it opens in the same frame).
- **A sub-page:** one part, complete on its own; its title says that part, not the topic again.
- **Mistakes:** one endless page; many loose pages side by side; a sub-page that only repeats the overview.

## Tool, playground, made page (`preview`)

- **First:** the tool itself, working, with sensible defaults so the first screen already shows a good result.
- **Structure:** controls grouped by concern, the live result beside them (above them on a phone), presets that set
  everything to a good combination, the output (a text, a file, a link) with one-tap copy or download.
- **Interaction:** everything updates live, no "Apply" button; one state object every control writes and every view
  reads; undo or reset.
- **Mistakes:** empty first screen; a wall of controls; output that needs explaining.

## Dashboard, live status (`preview` or `report`)

- **First:** the state in one glance: what is fine, what needs the person, what changed since they last looked.
- **Structure:** the few numbers that matter with their trend, then the items that need attention, then the rest
  folded. A pages-band page can read weevils' own data (`technical.md`).
- **Interaction:** time range switch, drill from a number into its items, live refresh at a calm pace (10 s or more).
- **Mistakes:** twelve tiles of equal weight; vanity numbers; a red sea for normal states.

## Explainer, learn, how it works (`report` or `preview`)

- **First:** the question the page answers, and the answer in one sentence, before any detail.
- **Structure:** a sequence of small steps, each one idea with a picture or a live diagram; the reader controls the
  pace (scroll or step).
- **Interaction:** a diagram you can poke (toggle a part, move a slider and watch the effect), a step-by-step
  replay, a "try it" at the end.
- **Mistakes:** text-only; numbered markers on things that are not a sequence; a diagram of boxes and arrows when an
  illustration would say it better.

## Plan, roadmap, timeline (`report`)

- **First:** where things stand today and the next milestone with its date.
- **Structure:** a timeline or a short ordered list of phases, each with what it delivers for the person; what is
  done is shown done.
- **Interaction:** expand a phase, filter by area, a "today" marker.
- **Mistakes:** a Gantt chart on a phone; dates without a sense of progress; every task listed.
