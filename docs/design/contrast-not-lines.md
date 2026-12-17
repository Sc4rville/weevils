# Contrast, not lines (2026-12-17)

The owner's rule, for every screen and every theme: **say it with contrast, colour and layout; never underline,
rule off or outline something to make it stand out or to keep things apart.** weevils owns its environment, it does
not pollute it. It is the lines part of [Fit the system](fit-the-system.md).

- **Emphasis is weight and contrast.** A link or the one action reads by its colour, its weight, a small arrow; no
  underline. Something quiet is quieter (lower opacity, lighter weight), not boxed.
- **Separation is space and tone.** Items in a list stand apart by the space between them, or each sits on its own
  soft surface (`color-mix(in oklab, currentColor 6–9%, transparent)`). No hairline between rows, no rule under a
  heading, zebra tone for a table's rows.
- **A field is a surface**, a step off the ground it sits on (rounded like the theme's boxes), slightly stronger
  when focused; never a line under it, never an outlined box.
- **A button is filled.** The main action is filled in the words' colour (the box's ink); a secondary choice a soft
  tone of it; the picked one of a set is the filled one. No outlined pills.
- **Nothing lies over a box.** A state of a box (a key to paste, a question) changes the box itself: its colour, its
  inner layout (src/ui/setup.tsx SetupComposer, next/src/next.css « A setup question »).
- **No small explanatory text** next to a control (the owner's standing rule): the layout says it.

Kept on purpose: the shape of a control (a checkbox's square, a switch's track), the brand's hard ink offset marks
(docs/next-interaction.md motion style), the tour's halo, a pill floating over arbitrary content that needs an edge.

Applied first on 17 Dec: the key box, For you's result articles, a proposal's items, the agent keys list, the
machine page's fields and copy lines, option chips (`.opt`), the relay and weevbook search fields, the session menu,
Markdown tables. A theme (docs/themes.md) dresses these surfaces; it never brings lines back.
