---
name: weevils-pages
description: How every page made in weevils is designed. Use it before writing any page a person will open, and when asked to improve, redesign or polish one; a page published with `weevils page` (report, preview, opportunities, library, render, proposal) and its sub-pages, a page of the pages band, release notes, an explainer, a comparison, a plan, a dashboard, a list to act on, a mini tool, any HTML result. It gives the creed (every element earns its place, more useful content, beauty, interaction that answers), the method, page recipes, a starter kit and a bank of award-level references.
---

# Making a weevils page

A page is how weevils hands a person a result they can see and touch. They open it on their phone, from a link in a
chat, often between two other things. In three seconds they should know what it is about and why it matters to them;
in thirty they should have touched something and learned something; and they should want to come back to it.

A page is a designed document, as in Notion: it sits in the person's theme (`weevils.css`: their ground, ink and
type, light or dark), and its accents, layout and one memorable element come from its subject. Something big is a
page and its sub-pages (`--parent`), never one endless page. A choice is a proposal page the app draws (tappable
cards, the recommended option marked, never a gate): never boxes to tick, « ? » buttons or anything rotated in a page
of yours.

## The creed

Read `references/philosophy.md` once for the reasons and examples. The short form:

1. **Every element has a job.** If you cannot say what a line, label, colour, icon or animation helps the reader
   understand or do, delete it.
2. **Not less content: more useful content.** Cut the filler, then fill the page with what helps: the real numbers,
   the actual pictures, the example, the before and after, the thing to tap.
3. **Understood at a glance, deep on demand.** The headline says the result in plain words. Details sit one tap away
   (expand, filter, switch), never hidden, never dumped flat.
4. **Subtract first.** Excellence comes from what is removed. Before you add, look for what to remove. Before you
   publish, remove one more thing.
5. **Contrast, not lines.** Structure with space, size, weight, tone and colour. No divider rules, outlined boxes,
   underlines or grids of identical shadowed cards.
6. **Beauty from the subject.** Each page gets its own palette, type and layout from what it is about. One memorable
   element, everything around it quiet and aligned to one system.
7. **Interaction that answers.** Everything you can touch changes what you see or does something real: filter,
   compare, scrub, expand, copy, choose, play. Feedback is instant and visible.
8. **Real progress, real dopamine.** Show what now works, numbers that moved, real media. Vary the formats; never a
   wall of identical sentences.
9. **Plain, positive words.** The reader's words, short sentences, sentence case, active verbs. No jargon, ids, file
   paths, commands, agent notes or raw transcripts. Calm, never alarmist; an error says what happened and the fix.
10. **Honest.** Real data only, with its limits where they matter. Recommend clearly; the choice stays the
    person's. A page authorizes nothing (no spending, no publishing, no restart).

## The method

Do these in order; the first four take minutes and decide everything.

1. **Brief.** Who opens it, the one thing they must get, the one thing they can do. Write the headline sentence now:
   a result, not a label ("Updates now install themselves, and step back if anything breaks", not "Release notes").
2. **Gather the real content first.** Facts, numbers, dates, pictures, clips, quotes, links, what changed. Design
   follows content; a page designed around placeholders is wrong once the content arrives. No lorem, no fake stats.
3. **Pick the recipe and references.** Find the page's type in `references/page-types.md`. Open `bank/README.md`
   and pick two or three references that fit the subject (`bank/exemplars.md` lists real pages by type). Write down
   what you take from each: a structure, a type treatment, an interaction. Take ideas, never copy a site.
4. **Plan a small system, then check it.** 4 to 6 named colours drawn from the subject; one or two typefaces with a
   scale; a layout sketched in a few ASCII lines (phone first); the one memorable element; each interaction with the
   job it does. Then read `references/anti-patterns.md` and change any part of the plan that reads like a default
   you would produce for any page.
5. **Build.** One folder, `index.html` plus files beside it. Start from `kit/` when it helps (`kit/base.css` is
   scaffolding with tokens you redefine, not a look; `kit/page.js` has the sandbox-safe helpers). Semantic HTML,
   CSS variables, plain JS; a library from a public CDN only when it earns its weight. The constraints of the frame
   the page runs in are in `references/technical.md`: read them before using storage, the clipboard or links.
6. **Look at it, then cut.** Screenshot it at phone size (390 × 844) and desktop size (1440 × 900) and look like a
   stranger would. Fix what is off: alignment, rhythm, contrast, a line that wraps badly, a tap target too small.
   Then remove one thing. Craft details are in `references/craft.md`.
7. **Publish and say it in one sentence.** `weevils page <folder> "Title" --kind <kind>` prints the living link;
   open it to check it shows the right content, then put the link in your reply or post with one useful sentence.
   Same title and kind later updates the same address.

## Quality floor (never announced, always there)

- Phone first at 390 px, nothing overflows sideways; on a wide screen more room, not more clutter.
- Contrast WCAG AA at least (body text aim for 7:1); visible keyboard focus; tap targets 44 px; nothing needs hover.
- `prefers-reduced-motion` respected; no motion blocks reading; no layout shift while loading.
- Fast: no framework for a page that needs none, media lazy-loaded and sized, at most two font families.
- Works in light and dark, or is deliberately one of them because the subject wants it.
- Every link and button works; links to other sites open in a new tab.

## Where things are

| File | Open it when |
|---|---|
| `references/philosophy.md` | the creed's reasons, with do and don't pairs (read once) |
| `references/page-types.md` | choosing the structure of a report, release, list, library, render, proposal, a page and its sub-pages, tool, dashboard, explainer |
| `references/craft.md` | typography, colour, layout, components, motion, interaction, charts, media, words |
| `references/anti-patterns.md` | checking a plan or a page for generic looks and weevils' don'ts |
| `references/technical.md` | the page's sandbox, assets, CDN, weevils data for band pages, publishing, screenshots |
| `kit/` | `base.css` (tokens, reset, layout primitives, a few components), `page.js` (safe storage, copy, chips, reveal), `starter.html` |
| `bank/README.md` | the reference bank: design systems, components, building blocks, galleries and awards, templates, exemplars by page type |
