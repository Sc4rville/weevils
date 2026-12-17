# Fit the system: the TLOU rule (2026-12-17)

The owner's standing rule for every UI change, the one the owner calls the TLOU design philosophy: **a change fits
into the design system already there.** It never clutters or pollutes it, it lines up, and nothing in it is freestyle. Done
right, it looks as if it had always been there.

- **Reuse before you add.** A new row, button, field or list is built from the pieces the screen already has: their
  component, class, sizes and spacing. A new piece needs a reason the existing ones cannot meet.
- **Nothing extra.** No chrome to make a change stand out: no line, outline, frame, badge, label or help text.
  [Contrast, not lines](contrast-not-lines.md) says how to stand out and keep apart without them.
- **Clear alignment.** Edges and words start on the columns already there (a band's mark column, the reading
  column); type and spacing come from the scale in use.
- **No freestyle.** No one-off font size, colour, radius, shadow or native control where the app has its own. A
  theme dresses the shared surfaces; it never draws new ones.
- **Check it in place.** Capture the screen with the change beside the same screen without it, in two themes.

The same rule goes to every session weevils starts, for any project's interface (server/i18n/agent-tools.ts).
