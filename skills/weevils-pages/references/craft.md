# Craft

The details that separate a page that looks finished from one that looks generated. Use them when building and when
looking at your screenshots.

## Typography

- One family, or two clearly different ones (a display face and a text face). Pick for the subject, not the default
  you would use anywhere. Open fonts: Google Fonts, Fontshare, Bunny Fonts (`../bank/building-blocks.md`).
- A modular scale, fluid between phone and desktop: `font-size: clamp(min, preferred vw, max)`. The kit's steps
  (`--step--1` to `--step-5`) are a start; a display headline can go much bigger than step 5 when it is the page's
  memorable element.
- Body text 16 to 18 px on a phone, line length 45 to 75 characters (`max-width: 65ch`), line height 1.45 to 1.6 for
  text, 1 to 1.15 for big headlines. Tighten big headlines' letter spacing slightly; never track out body text.
- `text-wrap: balance` on headings, `text-wrap: pretty` on paragraphs; no orphan on the last line of a headline.
- Numbers in tables and stats: `font-variant-numeric: tabular-nums`. Units small, beside the number.
- Weight and size make hierarchy; colour comes third. Three or four levels are enough.
- Load fonts with `display=swap`, two or three weights at most, and `<link rel="preconnect">` to the font host.

## Colour

- 4 to 6 named colours from the subject: a ground, a surface, ink, a quieter ink that still passes AA, one accent,
  maybe a second for a category. Name them by role in CSS variables.
- Work in OKLCH (`oklch(L C H)`): equal lightness steps look equal, and tints for surfaces are easy
  (`color-mix(in oklch, var(--ink) 6%, var(--bg))`).
- Contrast: body text 7:1 if you can, 4.5:1 at least; large text 3:1. Check the quiet ink and text on the accent.
- Colour means something: an accent on what you can tap or what matters, not sprinkled for decoration.
- Dark: either support both schemes (`color-scheme: light dark` and `light-dark()`, or a `prefers-color-scheme`
  block), or choose one on purpose because the subject wants it (a night sky, a cinema, a terminal). Dark grounds are
  not pure black by default and not tinted near-black by habit; choose.

## Layout

- Phone first: one column at 390 px with 16 to 24 px side margins; widen to a grid on larger screens. Test at 320 px
  too: nothing may scroll sideways.
- A spacing scale (the kit's `--space-*`) and nothing off it. Space between groups larger than space inside them:
  that is how the eye groups without lines.
- One alignment edge per column; centre only short, symmetric things (a hero line, a single number).
- Break the column on purpose for the memorable moment: a full-bleed image, a giant number, a wide comparison.
- Sticky elements are rare and small (a chapter index, a filter bar), never covering a fifth of a phone screen.

## Components

- **Fold** (`<details>`/`<summary>`): for the long tail; the summary is the useful sentence, not "More".
- **Tabs / segmented control:** for two to five views of the same thing; the selected one is filled, not underlined.
- **Chips:** filters with `aria-pressed`; the count of results updates as they change.
- **Table:** sortable when there are more than a dozen rows; zebra tone, numbers right-aligned, the first column
  sticky when it scrolls sideways on a phone.
- **Stat:** the number, its unit, and the words that make it meaningful ("8 min faster than last week").
- **Timeline:** dates in a quiet column, events in the main one; today marked.
- **Before/after:** a slider (a range input over two stacked images) or a toggle; same framing for both.
- **Media:** `aspect-ratio` set, `loading="lazy"`, `decoding="async"`, a poster on video, `playsinline muted` for
  autoplayed loops.
- **Copy button:** says "Copied" for a moment; the kit's `copy()` falls back when the clipboard is refused.

## Motion

- One orchestrated moment beats many effects: a single entrance for the hero, or one reveal sequence, then calm.
- Motion explains change: a fold opening, a list reordering after a filter, the after sliding over the before.
- 150 to 250 ms for small things, 300 to 500 ms for large ones; ease-out for entering, ease-in for leaving.
- Only `transform` and `opacity` animate; never animate layout properties on scroll.
- Scroll-driven effects (`animation-timeline: view()`) only as progressive enhancement, with a static fallback.
- `@media (prefers-reduced-motion: reduce)`: no movement, instant changes or a fade at most.

## Interaction

- Every control has hover, focus-visible, active and disabled states; the selected state is obvious without colour
  alone (filled, bold, a mark).
- Tap targets 44 × 44 px; spacing between them so a thumb does not hit two.
- Feedback within 100 ms; anything longer shows progress.
- Keyboard: everything reachable by Tab, operable by Enter or Space; Escape closes what opened.
- State a reader expects to keep (a filter, a tab) can survive a reload with the kit's `store`; never rely on it.

## Charts

- Choose the form from the question: change over time → line; compare amounts → bar (sorted, horizontal when labels
  are long); part of a whole → a stacked bar or a single highlighted share, rarely a pie; distribution → dots or a
  histogram; relation → scatter.
- The title says the takeaway ("Install time halved since November"); axes say units; label lines and bars directly
  instead of a legend when you can.
- Start bar axes at zero; no 3D, no gradients on data, no dual axes unless unavoidable.
- One highlight colour on what matters, quiet grey for context; colour-blind-safe pairs; values on tap or hover with
  the exact number.
- Small charts inline: hand-written SVG is often enough. Bigger ones: Observable Plot or Chart.js from a CDN.

## Media

- Real screenshots, renders and clips beat illustrations of them. Crop to the part that matters.
- Phone screenshots in a light frame (or none), never heavy 3D devices or thick black borders.
- Serve sizes near what is displayed; WebP or AVIF for stills, MP4 (H.264) with a poster for video.
- Alt text that says what the picture shows for someone who cannot see it.

## Words

- Headline: the result, in plain words. Sub-headline: why it matters to the reader.
- Buttons: the verb of what happens. The same action keeps the same name everywhere on the page.
- Sentence case everywhere; no ALL CAPS labels; numbers as digits; dates as people say them ("17 December").
- Cut adverbs, hedges and "simply"; no exclamation marks except for a real win.
- Empty states say what to do next; errors say what happened and the fix.
