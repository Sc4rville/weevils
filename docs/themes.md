# Themes

The theme line in the settings band (`~ … theme`) cycles through `THEMES` in `src/ui/app-context.tsx`. This file
records every theme, the idea behind it, and what is still free, so each new theme takes a direction nobody took yet.


Every theme follows [Fit the system](design/fit-the-system.md) and [Contrast, not lines](design/contrast-not-lines.md):
it dresses the shared surfaces and draws no new ones; emphasis and separation by colour, tone and layout, never
underlines, hairline dividers or outlined boxes.

## Adding a theme: the checklist

A theme is a `:root[data-theme='<id>']` block in `src/styles.css` (ink, logo filter, top/bottom bands, devil, calm,
working star `--fluo`, the 16 project slots `--p0…--p15`, voice logo `--anim-*`, `--mix`, `--dl`), plus:

- `src/ui/app-context.tsx`: `Theme`, `THEMES` (selector order), `THEME_COLOR` (hex of `--agent`, the iOS status bar);
- `src/i18n/bands.ts`: the label in fr and en;
- **fonts**: a theme's text is drawn in a face weevils ships, never one the device happens to have (2026-12-04: chalk
  dust named Chalkboard SE, so an iPhone showed it in another typeface than a laptop). With no `--font` of its own, a
  theme wears the app's own, Adwaita Sans; code and the terminal screen wear Noto Sans Mono (`--mono`), both in
  `src/fonts` with their `@font-face` at the head of `src/styles.css`. A typeface of its own comes the same way (below);
  `test/theme-fonts.test.ts` checks that the first family of every stack is a shipped face;
- `src/styles.css`: `--auto-fluo` (AutoMark); never a red `--alert` (2026-11-26: a state is never an alarm, a paused
  session or a failure reads in the theme's own colours; red is only `--destroy`, for something truly destroyed);
  `src/ui/h24.css`: `--automated-ink`; `src/ui/infra.css`:
  `--warn`/`--crit` when the defaults clash; `src/ui/foryou.css`: `--fy-ok`, `--fy-who-*`, `--fy-g1…4` when needed;
- a **dark** theme also joins every `[data-theme='dark']` rule (`.msg.orch.ext`, `.peek-item.orch.ext`, `.wv-flash`,
  `.hint`, `::highlight(wv-ask)`, `.fy-sheet-back`, `--warn`/`--crit`; `grep -rn "data-theme='synthwave'" src` lists them):
  the defaults assume a light theme;
- the server needs nothing: it keeps any well-formed theme id (`server/theme-pref.ts`), each app applies only the
  themes it knows;
- `shared/link-colors.ts`: the theme's grounds (agent band, 16 slots, h24, devil, calm) so living links get a shade
  that reads on it; a dark theme also goes in `LIGHT_TEXT`;
- a pick with **two halves** (System, frost): its dark half is a second block with its own id (`<id>-dark`), listed
  in `DARK_HALF` (`src/ui/app-context.tsx`) and in the first-paint script of both `index.html`, never in `THEMES`;
- `next/src/next.css`: a light theme belongs in the `.nx-fx-busy` list; outside the theme kinds, so a nightly run
  leaves it to the person (it would stop the run landing by itself);
- tests: add the id to the theme lists in the tests (`grep -rn "'graphite'" src test`) and to `ADDED` in
  `test/theme-contrast.test.ts` (ink ≥ 6:1, working star, AutoMark and 24/7 title ≥ 3:1 on every band and sub-band,
  no `--alert` of its own, project slots ≥ 2 apart at ΔOK ≥ 0.05); `test/logo-palette.test.ts` checks the logo and the
  recording colour;
- **System comes first.** `system` is the theme a new install wears and the first in the selector; everything above
  applies to it twice, once per half (« System », below). A theme added later never takes its place as the default;
- project colours are slots, not hues: a project keeps its slot in every theme, only the slot's colour changes. Keep
  slots ordered (neighbours close, slots ≥ 2 apart distinct): the For you cards and feed bands rely on it.

- **dress** (the way a theme gets its character, 2026-12-02): the same weevils in another outfit, never a pattern over
  it. A theme may dress its icons in `src/ui/dress.ts` (`DRESS`: the line's width, ends and corners, and its own
  drawing of the signs with the most character, the working star first; the star sky in next draws the same star),
  and its type, labels and details in `src/ui/dress.css` (a typeface it ships in `src/fonts`, `--font-display` for
  titles, `--who-*` for how a speaker's name is set, a caret, a selection, a rule or a seal on what the person wrote).
  Nothing is laid over the content: no texture, no overlay (`test/theme-contrast.test.ts` refuses `--texture` and any
  `html::after`), and every colour a detail adds is measured at 4.5:1 there;
- **a world** (2026-12-14) is the other kind of theme: it keeps the skeleton and changes the shape of things
  (« Worlds », below). Everything above applies to it, plus its section in `src/ui/worlds.css`, its line in
  `src/ui/dress.ts` (`WORLDS`: its own line for the icons, no sign redrawn), its place in the quiet-words list and in
  `WORLD_BRIEF` of `shared/link-colors.ts`, and the grounds it really paints in its link row;
- landing: a theme run's branch merges into next by itself once the checks pass (docs/automations/auto-merge.md).
  The run's post about its themes is held by weevils until they are on next **and** built in the running app, then
  shown with « Try this theme »; a theme that never lands is never announced (« The post », below).

## System

The theme most people see and keep (2026-12-13, from the person: « le thème le plus important de weevils, le plus
neutre en même temps signature … qui va plaire à n'importe qui en gardant notre typo signature »). It is weevils with
everything loud taken away, never weevils made generic:

- **what stays**, because it is weevils: the typeface (Adwaita Sans, the app's own), the square rule, the flat bands,
  your words as a square bubble whose right side fades into the page, the asterisk that turns while something works,
  the same icons (no dress in `src/ui/dress.ts`), and each project's own hue, the very hues of light and dark;
- **what goes**: saturated grounds. The page is paper (or near-black) with a breath of weevils' violet; a project's
  band is a whisper of its hue. Colour is kept for what it says, and each says one thing: the green star (it works),
  the magenta AutoMark (it runs alone), the four link colours (you can tap), and weevils' violet under your own words
  in weevboss's thread, in the caret and in a selection;
- **two halves, one pick.** The person picks `system`; the page wears `system` on a light device and `system-dark` on
  a dark one, and turns with the device (`wornTheme`, `useDeviceDark` in `src/ui/app-context.tsx`). Each half is a
  whole theme in the styles: its own block, its place in every light or dark rule, its row in
  `shared/link-colors.ts`. `system-dark` is never offered, stored or linked: only `system` is. The first paint wears
  it too (the small script in `index.html` and `next/index.html`), so nobody sees another theme's colour flash by;
- **a new device wears it** (`DEFAULT_THEME`). An install where someone picked a theme keeps that pick; the earlier
  default (light or dark, chosen once from the device and then frozen) is still in the list, for who liked it;
- **the bar is higher than for any other theme** (`test/theme-contrast.test.ts` « system »): text at 7:1 on every band
  and sub-band, the signs at 3:1, a link at 4.5:1 on the sub-bands too, and the quiet words the app dims (a machine's
  name, a time, a plan, who wrote a line, a placeholder) held at 4.5:1 by a floor of its own in `src/ui/dress.css`;
  states that dim a whole thing (off, resting, paused, disabled) keep their dimming;
- **the slots.** Light half: chroma 0.045, each hue as pale as a screen can show it at that strength while two slots
  at least 2 apart stay distinct (ΔOK ≥ 0.05) and none leaves the sRGB gamut, so the yellows and aquas sit nearest
  the paper and the violets a step deeper, as hues do by nature (L 0.87 to 0.96). Dark half: the same hues at four
  even depths (L 0.25 to 0.31). Change one and the test says which pair, or which slot's gamut, broke;
- **a trap, and its fix**: the build turns `oklch()` into `lab()`, and a colour as close to grey as System's grounds
  then loses its hue wherever a shade is derived from it (`oklch(from var(--agent) …)`: the composer came out pink
  on a violet-white page). Its `--agent` is said once more inside `@supports (color: oklch(from red l c h))`, which
  the build leaves alone; the test checks both say the same.

## Worlds

From the person, 2026-12-14: « des nouveaux thèmes qui cette fois sont VRAIMENT différents. Seul le squelette de
weevils reste … sinon rien en commun … pour que chacun puisse choisir celui qui lui paraît le plus propre ». A dressed
theme is the same person in another outfit; a **world** keeps only the skeleton (the same layout, the same
components, everything working the same) and has its own shape language, depth, surface, rhythm, borders, motion and
line. Five of them, each from a family of interfaces people already find beautiful, each as far from the four others
as from weevils' own look:

| world | from | ground | shape and borders | depth | type | what moves |
|---|---|---|---|---|---|---|
| `swiss` | the International Typographic Style: Vignelli's Unigrid and subway manual, IBM's grid | white paper, black ink | square; a 3px black rule where a block begins, hairlines between rows, a flag of the project's colour on the left | none | Archivo, two weights, tight at size, labels in small spaced capitals | one signal red, for what works |
| `paper` | e-ink tablets and writing apps (reMarkable, Daylight, iA Writer) | warm paper, soft black | every block a card drawn with one pen line, soft corners, the project's colour on its tab | none: outlines only | Literata, a book face, a little looser | a pen's blue; nothing shimmers, the star turns in steps |
| `console` | the quiet luxury of developer tools (Linear, Vercel's Geist, Raycast) | true near-black | hairlines at 13 % of the ink, 8px corners, nothing filled; a project's name is written in its colour | none | Geist Mono for everything | green for what works; what you wrote stands behind a violet prompt; the star ticks like a spinner |
| `aurora` | spatial interfaces (Apple's materials and Liquid Glass, visionOS) | a night sky lit from three sides | very round (24px), no borders: a line of light on the upper edge | translucent panes over the sky, the side bar frosted | Figtree, light and open | mint star with a glow |
| `frost` | aurora itself, on neutral grounds (Apple's light and dark materials) | a sky next to grey: graphite on a dark device, warm off-white on a light one | aurora's, the very same rules | aurora's; on the light half the glass is whiter than the sky behind it | Figtree, like aurora | one quiet blue for what works |
| `toy` | tactile learning apps (Duolingo's keys, Headspace) | sugar colours on a violet-white page | everything round (22px); each block a key on a lip a step darker than itself | the lip, and the key goes down under the finger | Nunito, labels in small capitals | deep green star |

What they share, and what holds them:

- **the skeleton is untouched**: no component, no layout and no behaviour changes; a world is CSS only
  (`src/ui/worlds.css`, loaded after every other sheet of the default app) plus its tokens (`src/styles.css`), like any
  theme. The classic app wears a world's colours and typeface, not its shapes;
- **what says weevils in each**: the asterisk that turns while something works, never redrawn (`WORLDS` in
  `src/ui/dress.ts` gives each world its own line for the icons and no drawing of its own), weevils' mark, the lowercase
  names, and weevils' violet (console's prompt, toy's page and key);
- **two ways to leave the bands**: swiss and console paint none (a block that carries a project's colour hands its
  children the page, and keeps the colour for a flag or a name: `--flag`); paper, aurora and toy turn them into cards
  with room around them (`--card-r`, `--card-gap`). The bubble of what you wrote is shaped by `--mine-bg`, `--mine-r`,
  `--mine-border`, `--mine-shadow`, and `--mine-mask: none` for a whole shape (next.css);
- **nothing is laid over the content**, as for every theme: aurora's sky is the ground itself, behind everything; the
  overlay test reads `worlds.css` too;
- **measured**: text at 7:1 on every ground a world really paints, the signs at 3:1, a link at 4.8:1 on those grounds
  and their sub-bands (`shared/link-colors.ts`), quiet words held at 4.5:1 by the same floor as System; glass is for
  what you handle, the words you read sit on near-solid tints (Apple's own rule for its materials);
- **one mode each**: swiss, paper and toy are light, console and aurora dark. System follows the device, and so does
  frost (below).

**Frost, aurora's sibling** (2026-12-15, from the person: « la même chose, le même design, mais sans des couleurs
aussi laides … un nouveau thème plus neutre qui garde les mêmes éléments de design : le verre dépoli, les formes »).
Aurora stays as it is; frost is its design on a neutral palette:

- **one design, written once**: every rule that shapes the glass (the radii, the blur, the edge of light, the depth,
  the weights, the bubbles' corners) is one rule for `aurora`, `frost` and `frost-dark` in `src/ui/worlds.css`. A theme
  of the family only names what its sky and its glass are made of (`--sky`, `--glass-edge`, `--glass`, `--glass-head`,
  `--glass-brief`, `--glass-hot`, `--glass-line`, `--glass-rule`, `--pane-shadow`, `--box-shadow`, `--star-glow`,
  `--alt-dl`, `--pane-veil`), plus the three grounds derived from a block's own colour (a session's sky, what you
  wrote, the strip of recent messages). A test holds this: a theme of the family may not shape anything by itself;
- **two halves, one pick**, like System: `frost` on a light device, `frost-dark` on a dark one (`DARK_HALF` in
  `src/ui/app-context.tsx`, the first paint in both `index.html`). `frost-dark` is never a pick and never stored; it
  is a whole theme in the styles, in every dark-theme list, `frost` in the light ones. An icon's line is found by
  what the page wears (`dressOf` in `src/ui/dress.ts`);
- **neutral first**: the sky and the page stay next to grey (chroma ≤ 0.025), a project keeps its hue as a whisper
  (chroma 0.018), four steps of lightness. So frost is **not** held to the distance the other themes keep between two
  slots (0.05): no palette this quiet can hold it (searched: none exists under chroma 0.03), and in a world of cards a
  pane stands apart by its edge, its shadow and the room around it, not by its fill. One accent, a quiet blue, for
  what works; what runs alone is a warm grey;
- **on a light sky glass is whiter than what lies behind it**: a veil of white in each pane (`--pane-veil`), light on
  the upper edge, a hair of shade around it, a soft shadow under what you wrote;
- **measured like System**: text at 7:1 on every band, every light of each sky and your own words, quiet words at
  4.5:1, the signs at 3:1; links on the real grounds, the glass over the sky included (`FROST_GLASS` in
  `shared/link-colors.ts`).

Cut, on purpose (fewer and excellent): **neo-brutalism** (thick outlines, hard offset shadows: it overlaps swiss on one
side and toy's lips on the other, and is the least calm of the lot), **an instrument panel** (hardware greys and one
orange: its character sits in details too small to make a world), **dark cinematic** (a display serif at reading size
hurts, and velvet, film stock and art déco already hold that ground), **Japanese paper** (folded into paper).

## 2003

From the person, 2026-12-17: « un thème 2003 … que des trucs dispo en 2003, comme s'il était sorti en 2003 … pas de
langage ou librairie ou rien qui existait pas, ou component ou tech de design ». weevils as if it had shipped in 2003:
a glossy violet title bar with the two words as toolbar toggles, bevelled buttons, a lilac face for the chrome, white
windows for reading, a status bar with its grip under the box to write in, For you as windows on a tiled desk,
settings in combo boxes, and everything that moves an animated GIF (the weevil walking while it loads, the « Loading… »
blocks, the working star, the caret). Its own kind, not a world: the challenge is the era's techniques, not a shape
language. The id is `y2003` (an id starts with a letter), shown « 2003 ».

Its whole look is `src/ui/y2003/y2003.css`, written in CSS2 (no radius, shadow, gradient, transition, transform,
filter, rgba or rem: a later property only to switch it off), and the bitmaps of `src/ui/y2003/px/`, GIF89a drawn by
`scripts/y2003-bitmaps.mjs` (every icon, reaction, sprite and slice of gloss; it writes `y2003-icons.css` too, one
rule per sign). `src/ui/y2003/CHALLENGE.md` holds the techniques with their year, the bends, and the design system
(palette, bevel rule, type scale) the sheet follows; `test/theme-2003.test.ts` keeps the sheet to CSS2 and the
bitmaps to the generator. The skeleton gives it three hooks the other themes ignore: each icon names itself (`data-i`,
`data-dir`), each reaction its state (`data-r`), and the star sky becomes plain elements when a dress asks for bitmaps
(`dress.bitmap`, which also turns Motion's slides instant: `src/ui/y2003/era.ts`). Its fonts are the device's own
(Verdana, Tahoma, Trebuchet MS, Lucida Console; Bitstream Vera on Linux): the one exemption from shipped faces.
« Contrast, not lines » holds as everywhere: the only edges are a control's bevel; links are not underlined, rows
and windows stand apart by tone and space.

## A theme of your own

The checklist above is for weevils' own themes, shipped to everyone in `src/styles.css`. A theme or a look that one
person wants for themselves never goes there: in their install it would be a local change to weevils' code, which an
update has to work around. It goes in **their own layer**, outside the code (`server/custom-layer.ts`,
docs/updates.md « The person's own layer »):

- `~/.config/weevils/custom/themes/my-<name>.css`: a theme of their own. The id starts with `my-` (so it never takes
  the place of one of weevils' own) and every rule is scoped under it, `:root[data-theme='my-<name>'] { --agent: …;
  --ink: …; }` for the colours, `[data-theme='my-<name>'] .band { … }` for the rest; `@media`, `@supports`,
  `@font-face` and `@keyframes` are fine. A first line `/* name: Sunset */` names it in the list; its `--agent`, when
  it is a hex colour, colours the phone's status bar.
- `~/.config/weevils/custom/style.css`: touches over every theme.
- CSS only, and only what stays on the machine: no `@import`, `url()` only for a `data:` image or font, no escapes
  outside strings, 64 KB a file. A file that breaks a rule is left out whole; `GET /api/custom` says which and why.
- It reaches every device within a few seconds (the snapshot carries the layer's revision) and joins the theme list
  after weevils' own, by its own name. It is kept in the person's vault on their GitHub (`refs/custom/layer`,
  encrypted, `server/weevbook/vault-custom.ts`) and comes back by itself on a new machine.
- It can never keep weevils from opening: a device that finds the app hidden after loading it takes it back at once,
  and one that fell over twice in a row with the same layer opens without it for an hour or until it changes
  (`src/custom-layer.ts`); the person
  reads one calm line, never an alert. `#safe` at the end of the address opens without it too.

## Trying a theme

The person was getting « new theme » posts and could not find the themes (2026-11-27: « je reçois dans le for you et
je peux jamais les tester »). So a theme is one tap away from wherever it is announced, and one tap from undone:

- **the link**: `#theme=<id>` at the end of this weevils' address (`https://<address>/#theme=departures`; several:
  `#theme=departures,newsprint`). The app opened on it applies the theme at once, takes the request out of the
  address, and shows for a moment a calm line low on the screen: « <theme> · back to my theme » (`src/ui/theme-try.tsx`,
  `shared/theme-link.ts`). Both apps, any page;
- **a For you post** that announces themes carries them (`ForYouItem.themes`): under its title, « Try this theme »
  (one link per theme, by name, when it announces several). Once tapped, the same line says the theme's name and
  « back to my theme »; the theme the person had is kept on the device until they go back, pick another or keep it;
- **the settings' theme line** opens the list of every theme by name (`ThemeLine`, `src/ui/prefs.tsx`): a tap applies,
  the list stays open to try the next. While a theme is only being tried, its first line goes back to the person's
  own. A new theme needs nothing here: the list is `THEMES`;
- trying is picking: the theme is saved like any pick (every device), so the person can look at the whole app in it.
  Going back is another pick, to the remembered theme.

### The post

A post offers themes when it was given a theme link: `weevils show <picture> "words" --link '#theme=<id>'` (or
`weevils post … --link`, or `weevils link <post id> '#theme=<id>'` for a post already out; the post keeps its own
link). An automation's run needs no flag: its post carries the themes its worktree adds over `origin/next`
(`server/live-themes.ts`), whatever its agent wrote.

**A post that offers a theme is shown only when the running app has it**, in the classic app and in the default one
(read from the built styles, so it can only say what a phone can do). Posted earlier, it waits unseen and appears by
itself, dated from that moment, when the theme is on next and built; the command answers « held » instead of
« shown ». If the theme never lands, the post never shows. When a run's themes land, its own post stands for the
news (picture, words, try links); without one, weevils says « new theme X is in your selector » with the same links.

A page that meets a theme it does not know (in a post, in the address, as the person's saved theme) is older than the
server's build: it asks for the new one at once (`next/src/fresh.ts` `freshNow`), instead of waiting for its next
return to the screen.

## The bar for a new theme

From the person, 2026-11-23: « more creative, take risks ». Corrected 2026-12-02, after the textured themes laid one
fixed pattern over everything (posts and chat boxes included: « c pas une interface ca c du vandalisme ») : a theme is
**the same person dressed differently** — the same layout, the same square rule, the same structure, and its own
icons, typeface, palette and small liberties (borders, corner details, separators, the caret, how the star and the
names look). A new theme brings all of these, together:

- **an outfit for the icons** in `src/ui/dress.ts`: how the line is drawn, and its own working star at least;
- **a typeface** that carries the idea, shipped with weevils (`src/fonts`, a latin woff2 under the OFL, its licence
  added to `src/fonts/LICENSES.md`, its `@font-face` in `src/ui/dress.css`) and first in its stack, the phone's own
  fonts after it only for characters outside the subset, a generic family last; never fetched from elsewhere, never a
  font only some devices have (it would look different on each);
- **a palette nobody would expect** (clashing pairs, near-monochrome with one scream, two-tone duotone);
- **one or two details** in `src/ui/dress.css` that never cover text.

Since 2026-12-14 there is a second kind, the **worlds** (above): they may change the shape of everything, never the
skeleton, and never by laying something over the content. A new theme says which kind it is.

Fewer, excellent themes beat many weak ones: a theme without an identity of its own is not added. Risks are welcome;
only the measured floor is not negotiable: the contrast tests, slots ≥ 2 apart distinct, both languages, phone and
desktop. Each run lands its themes on next by itself (no question to the person, no branch left waiting): keep the
worktree clean (screenshots and scratch files outside it, in `/tmp`), commit everything the themes need, and the
checks decide.

## The themes

| id | fr / en | kind | idea | project slots | what moves |
|---|---|---|---|---|---|
| `system` | système / system | light **and** dark, with the device | weevils with everything loud taken away: paper or near-black with a breath of violet, ink `#17151d` / `#f3f1f8`; weevils' violet under your own words; the default (« System », above) | the hues of light and dark as whispers: chroma 0.045, L 0.87–0.96 (as pale as each hue goes) / four depths L 0.25–0.31 | forest-green star on paper, neon green on black; magenta AutoMark; rose 24/7 title |
| `swiss` | suisse / swiss | light, **world** | a poster of the International Typographic Style: white paper, black rules, a flag of colour, Archivo | the hues of light as tints (chroma 0.05, L 0.86–0.95); their full voice on the flag | signal-red star, cobalt AutoMark, black 24/7 title |
| `paper` | papier / paper | light, **world** | an e-ink page: warm paper, cards drawn with a pen, Literata | the muted colours of colour e-ink (chroma 0.04, L 0.82–0.94), on each card's tab | pen-blue star, sanguine AutoMark, ink 24/7 title |
| `console` | console / console | dark, **world** | a developer's tool at night: near-black, hairlines, Geist Mono | four depths just above black (chroma 0.045, L 0.2–0.26); a project's name in its colour | terminal-green star, violet AutoMark and prompt, amber 24/7 title |
| `aurora` | aurore / aurora | dark, **world** | panes of glass over a night sky: round, translucent, Figtree | deep jewel tints for the glass (chroma 0.075, L 0.27–0.36) | mint star, rose AutoMark, pale-gold 24/7 title |
| `frost` | givre / frost | light **and** dark, with the device, **world** | aurora's glass without its colours: graphite at night, warm off-white by day, Figtree | a whisper of each hue (chroma 0.018), four steps: L 0.915–0.965 light, 0.26–0.335 dark | quiet-blue star, warm-grey AutoMark and 24/7 title |
| `toy` | jouet / toy | light, **world** | keys to press: sugar colours, everything round, a lip under each block, Nunito | sugar pastels (chroma 0.08, L 0.83–0.92) | deep-green star, grape AutoMark, caramel 24/7 title |
| `y2003` | 2003 / 2003 | light, **its own kind** | weevils shipped in 2003: CSS2 and GIF bitmaps only, a glossy violet title bar, bevels, windows, a status bar, the device's Verdana (« 2003 », above) | web-safe pastels (`#FFCCCC` … `#FF99CC`), white rows under a raised head of the project's colour | animated GIFs: a green star (lime on violet), a magenta loop, a walking weevil, « Loading… » blocks |
| `light` | clair / light | light | vivid, black text | full rainbow, L 0.80 | green star, magenta AutoMark |
| `dark` | sombre / dark | dark | deep but warm, white text | full rainbow, L 0.44 | neon green, pink |
| `zen` | zen / zen | light | paper, sand, stone; reading | full rainbow, earthy pastel L 0.84 C 0.05 | muted green, plum |
| `graphite` | graphite / graphite | light | all greys, one blue for what moves | no hue: 16 grey steps | one blue for everything |
| `desert` | désert / desert | light | late-afternoon desert: terracotta top, sage 24/7, sand calm band, umber ink | **powdered earth** sage → ochre → terracotta → clay rose → mauve (180° arc, chroma 0.065: the first *dusty* palette), 4 steps | turquoise-jewel star, cochineal-red AutoMark, burnt-sienna 24/7 title |
| `synthwave` | synthwave / synthwave | dark | 80s neon night: violet-black top, magenta horizon 24/7, pale-pink ink | **retro sun** violet → magenta → pink → coral → orange → yellow (145° arc through red), 4 neon intensities | grid-cyan star, neon-pink AutoMark, sun-yellow 24/7 title |
| `botanical` | botanique / botanical | light | herbarium plate: leaf-green top, petal-pink 24/7, cream paper calm band, forest-floor ink | **greens** straw → leaf → fern → eucalyptus → sky (140° arc centred on green, chroma 0.085), 4 steps: the first light theme built on greens | flower-fuchsia star, iris-violet AutoMark, berry 24/7 title |
| `deco` | art déco / art deco | dark | black lacquer and gold leaf: gilded-black top, emerald 24/7, oxblood devil band, cream ink; **dress** Josefin Sans, a sunburst star around a diamond, names in spaced gold capitals, gold hairlines on what you wrote | **metals and patinas** verdigris → malachite → brass → gold → bronze → copper (140° arc, chroma 0.085), 4 steps | gold-leaf star, jade AutoMark, champagne 24/7 title |
| `vaporwave` | vaporwave / vaporwave | dark | pastel dusk of an empty mall: dusk-teal top, powder-pink 24/7, deep indigo calm band, lavender-white ink | **muted pastels** teal → cyan → periwinkle → lavender → orchid → pink (180° cool-to-pink arc, chroma 0.075: dusty, not neon), 4 steps | mint star, bubblegum-pink AutoMark, peach 24/7 title |
| `chalkboard` | tableau noir / chalkboard | dark | a classroom slate wiped in a hurry: slate green-black top, chalk-tray wood 24/7, red-chalk devil band, deep slate calm band, chalk-white ink; **dress** Kalam (a hand on the board), every icon drawn in chalk, round and a little off true, names underlined in chalk | **coloured chalks smudged on slate**, the whole circle at low chroma (0.055), 4 depths | yellow-chalk star, blue-chalk AutoMark, pink-chalk 24/7 title |
| `chalkdust` | poussière de craie / chalk dust | dark | **the chalkboard as it was before 2026-12-02, kept by request**: the same slate colours, the app's own typeface (Adwaita Sans, shipped: until 2026-12-04 it asked for `Chalkboard SE`, which only Apple devices have, so an iPhone and a laptop showed two different themes; the person kept the laptop's), everyone's icons, and its grain: chalk dust and two eraser smears in screen blend at 12 % over the whole window, never catching a tap. The one theme with a grain (the contrast test lets it alone through) | same as chalkboard | same as chalkboard |
| `blueprint` | bleu d'architecte / blueprint | dark | **grain** a cyanotype print: Prussian-blue paper, white lines, paper fibre and two sun-faded patches; Architects Daughter (a draughtsman's hand), names in pale-cyan capitals, the star a centre mark (a cross through a circle), a drafting-pen line | cyan → blue → indigo → violet (145° arc, chroma 0.085), 4 depths | correction-pencil amber star, pale-cyan AutoMark, peach 24/7 title |
| `film` | pellicule / film stock | dark | **grain** a release print: warm silver black, coarse silver grain, a light leak in a corner and the projector's hot spot; Courier Prime (the screenplay's face), names in amber capitals, the star a four-point projector glint | **two-strip Technicolor**, orange → green-teal (180° arc, chroma 0.065), 4 depths | tungsten-amber star, cyan AutoMark, coral 24/7 title |
| `kiln` | terre cuite / kiln | dark | **grain** fired terracotta under a turquoise glaze: clay body grain and the light specks of grog; Fraunces (a soft roman), names in turquoise glaze, the star a six-petal potter's stamp | earth glazes, red → ochre → celadon (160° arc, chroma 0.075), 4 depths | turquoise-glaze star, Naples-yellow AutoMark, pale-turquoise 24/7 title |
| `velvet` | velours / velvet | dark | **grain** an aubergine theatre curtain: a very fine pile and the sheen where light catches crushed velvet; Cormorant Garamond, names in gold small capitals, the star an eight-pointed star in gold thread | jewel tones, amethyst → garnet → topaz (140° arc, chroma 0.08), 4 depths | gold-thread star, emerald AutoMark, rose 24/7 title |
| `seaglass` | verre de mer / sea glass | light | **grain** glass the sea has tumbled: pale aquamarine, frost and milky clouds; Quicksand (soft, worn round), a round-ended asterisk star, a thick soft line | sea-glass colours, amber → olive → seafoam → cobalt → lavender (240° arc, chroma 0.055), 4 depths | cobalt star, bottle-green AutoMark, amethyst 24/7 title |
| `atlas` | atlas / atlas | light | a hand-coloured plate from an old atlas: vellum top, sea-green 24/7, boundary-rose devil band, lowland-green reply, pale vellum calm band, sepia ink; **dress** Alegreya, a compass-rose star, a fletched send arrow and a loupe, names in small capitals, a map's neatline around what you wrote | **hypsometric tints**, sea → plains → hills → mountains → peaks: cyan-green → green → straw → ochre → brown → rose-mauve (210° arc descending, chroma 0.06), 4 steps | route-carmine star, Prussian-blue AutoMark, burnt-sienna 24/7 title |
| `crt` | cathodique / CRT | dark | an amber monochrome monitor in a dark room: warm near-black bands, amber-glow 24/7, red devil band; **ink in P3 amber** `#ffdca0`, the first dark theme whose text is a colour; **dress** VT323 (the terminal's letters), every key icon in 7 × 7 pixels, names in capitals behind a « > » prompt, a phosphor bar beside what you wrote | **a badly tuned screen**, amber → red → violet → blue → cyan (280° arc, chroma 0.075), 4 dim depths | phosphor-green star (the one scream), cyan AutoMark, hot-amber 24/7 title |
| `woodblock` | estampe / woodblock | dark | a Japanese woodblock print at night: Prussian-blue top (the *bero-ai* of the waves), block-wood 24/7, seal-vermilion devil band, verdigris reply, deep indigo calm band, washi-cream ink `#f8eedb`; **dress** Shippori Mincho, brush icons and a star of three tapered brush strokes, your name pressed as a red seal | **the print's pigments**, indigo → blue → green → ochre → vermilion → safflower (270° arc descending, chroma 0.07), 4 depths | persimmon star, wave-foam AutoMark, safflower-pink 24/7 title |
| `departures` | départs / departures | dark | a station's split-flap board at night: **enamel black with no hue at all** on top (the first truly black dark theme), platform-sign blue 24/7, closed-signal red devil band, clear-signal green reply, deeper black calm band, flap-white ink `#f6f2e3`; **dress** Barlow Condensed, names and titles in capitals, solid signage icons (the sign's arrow for send), even figures | **the lines of a network map by night**, the whole circle from blue, descending (chroma 0.065), 4 depths | flap-yellow star, « on time » green AutoMark, header-yellow 24/7 title |
| `newsprint` | papier journal / newsprint | light | the front page of a daily: warm newsprint grey top, financial-pages salmon 24/7, faded stop-press red devil band, racing-sheet green reply, paler paper calm band, press-black ink `#14110e`; **near-monochrome with one scream**, the masthead red, kept for what works; **dress** Newsreader, the printer's six-teardrop asterisk, hairline icons, names as bylines, For you titles as headlines, a double column rule over the box | **the tinted papers of a kiosk**, pink → salmon → buff → yellow → green → blue → lilac (300° arc, chroma 0.045: the palest slots of all), 4 steps | masthead-red star, crossword-ballpoint blue AutoMark, headline-black 24/7 title (the first 24/7 title with no colour) |

### Grain

A grain theme lays a material over the whole window, the way chalk dust does: fine noise (`feTurbulence`) and soft
radial gradients, never a motif, at 12 % in screen blend, never catching a tap. Each sets `--grain` and `--grain-size`
(`src/styles.css`); one shared `::after` layer draws them, and `test/theme-contrast.test.ts` holds the list (`GRAIN`)
and those limits. Under the grain, the theme is measured like any other, and dressed like one: a shipped typeface,
its own star, names in one of its accents. A pattern (ripples, chips, grids) stays refused.

### Retired (2026-12-02)

`coastal`, `carbon` and `terrazzo` left the selector: their identity was the pattern laid over the window (sand
ripples, carbon smudges, stone chips), and without it nothing of their own was left. A person who wore one, or an old
link that names one, gets the theme standing for it (`RETIRED_THEMES` in `src/ui/app-context.tsx`: coastal → zen,
carbon → newsprint, terrazzo → desert); an old post announcing one keeps its words without the try link.

## Log

### 2026-12-17 — 2003: weevils as if it had shipped in 2003

Asked as a challenge, « faut respecter le challenge »: nothing in its look that didn't exist in 2003. The design
system first (`src/ui/y2003/CHALLENGE.md`), then the bitmaps, then the sheet. First slot palette tried: the web-safe
pastels with `#CC99FF`; the working star fell under 3:1 on its sub-band, so `#CCAAFF` (off the grid by one step), and
the sub-band step was brought to −0.03. The logo's light plane read at 1.8:1 on the mid pastels: its GIFs are the
cutout through `brightness(.6)`, baked in, with a light copy for the violet title bar. Its textarea stays at 16px
everywhere: telling a phone from a computer would take a media query, which came later.

### 2026-12-15 — frost: aurora's glass, neutral

Asked for an alternative to aurora, « le même design, mais sans des couleurs aussi laides », aurora kept (« Frost,
aurora's sibling », above). Aurora's rules became the rules of a family of three ids, its own values moved into
variables unchanged; frost adds two token blocks and three one-line grounds per half. First palette tried: System's
pale slots under the glass (chroma 0.045), which still read as candy panes on a light sky; the quiet one (0.018)
cannot hold the 0.05 distance between slots, so frost has its own test instead (hue kept, chroma capped, in gamut,
four steps). Checked: the theme, font, logo, dress and link-colour tests, type check, both languages, the public
guard; on the real app's data at 390 px, both halves on weevboss's thread, the side bar, settings, a session and For
you; aurora captured before and after on the same screens. Not checked: a real iPhone or Android phone, Safari, a
side talk, pages, devil mode. Lesson: a capture taken while the side bar is still coming in shows a link without its
ink (the gradient is not painted yet): wait 3 s after opening it.

### 2026-12-14 — five worlds: swiss, paper, console, aurora, toy

Asked for themes « VRAIMENT différents », where only weevils' skeleton stays (« Worlds », above). Researched first:
the references behind each direction, with what could be measured on them (Gumroad's and neobrutalism.dev's shadows,
Linear's and Geist's greys and hairlines, Apple's rules for its materials, Duolingo's key lip, reMarkable's and
Daylight's papers, the Unigrid's black band). Nine directions weighed, five built, four cut (listed above). Built as
CSS over the same skeleton, with three small hooks added to the bubble's layer in next.css (`--mine-r`,
`--mine-border`, `--mine-mask`); no component touched. Checked: the theme, font, logo, dress and link-colour tests,
type check, both languages, the public guard; both apps built; on the real app's data at 390 px, each world on
weevboss's thread, the side bar, settings, your factory, a session, For you and the theme list, every visible text
measured in the page (the only lines under 4.5:1 are the ones the app dims on purpose: a resting automation); the
thread and For you at 1440 px; the classic app's home. Not checked: a real iPhone or Android phone, Safari (aurora's
frosted side bar needs `backdrop-filter`, which Safari has had for years, unseen here), a side talk, pages, devil
mode, the later onboarding steps. Lessons: a sheet that reshapes others must load after them (`next/src/main.tsx`
imports `worlds.css` last); `:is()` takes the weight of its heaviest argument, so one long selector in a shared list
outweighs every later rule; a mask on the bubble's layer also cuts its shadow (`--mine-mask: none`); a custom property
that reads `--c` must be declared on the block that carries it, not on `:root`.

### 2026-12-13 — System: the default, neutral and still weevils

Asked as the most important theme: the one that pleases anyone and stays unmistakably weevils (« System », above).
Until now a new install took light or dark from the device once and kept it for good, both of them loud (a lavender
or deep-violet screen, saturated bands). What was audited on the running app, phone and laptop, and what System does
about it: grounds too loud to sit in all day (paper and near-black); sixteen saturated bands stacked in the side bar
(whispers of the same hues); weevboss's brief a grey slab inside a session (a sheet of its paper); quiet labels at
3.3:1 (held at 4.5:1); a composer that came out pink on a violet-white page (the `@supports` fix); a default that
never followed the device after the first day (it does now, live). Checked: the theme tests, both apps built, the
real app's thread, a session, the side bar, settings, your factory and For you, light and dark, at 390 px and
1440 px, every visible text measured in the page. Not checked: a real iPhone or Android phone, a Mac's Safari.

### 2026-12-02 — no more textures: the themes get dressed

The person, about the textured themes: « illisible », « c une texture fixe avec weevils transparent », then on a
terrazzo screenshot « ca fais juste tache … c pas une interface ca c du vandalisme ». What they meant by texture was
never a pattern: « imagine weevils avec exactement le meme layout la meme regle carree mais icones differentes … comme
la meme personne mais habillee differemment ». The `html::after` texture layer and every `--texture` are gone; the
seven themes with an idea of their own got a dress (icons, a shipped typeface, labels, one or two details), the three
whose idea was the pattern were retired (above). The contrast test now refuses any overlay and measures the colours
the dress adds.


### 2026-12-02 (later) — chalk dust: the old chalkboard comes back

Seeing the dressed chalkboard, the person: « ohhh nn chalkboard etait magnifique remet l ancien theme chalkboard sous
un autre nom », then « celui avec le grain la, il etait si beau ». `chalkdust` is that theme exactly as it was
(`src/styles.css` before 75c15ffc): it shares chalkboard's colour blocks, restores the old font stack, and draws the
old grain as its own `::after` layer, the only one left. The dressed `chalkboard` stays next to it. A grain is no
longer refused on principle for this one theme, because the person asked for it by name; it stays refused for any
other theme, and a new theme still gets a dress, not a pattern.


### 2026-12-02 (evening) — five grain themes: blueprint, film stock, kiln, velvet, sea glass

Seeing chalk dust live: « envoi de autre thems dust ils sont trop beau jai envie de voir des folie, des beaux themes
comme ca ». Five themes in its spirit: a deep material with a fine grain over the whole window, calm colours, bright
text, a few accents, plus a typeface of their own (Architects Daughter, Courier Prime, Fraunces, Cormorant Garamond,
Quicksand, all OFL, in `src/fonts`) and their own star. Chalk dust's grain became the shared layer (« Grain » above).


### 2026-12-04 — one look on every device: the themes ship their fonts

From an iPhone: « et pk les themes sont pas les memes sur iphone ? ya une autre typo sur le chalkdust », the laptop's
chalk dust being the one they liked. Chalk dust asked for `Chalkboard SE`, `Chalkboard`, `Marker Felt`, `ui-rounded`,
then `system-ui`: an iPhone has Chalkboard SE, a Linux laptop has none of them and drew it in its system font (Adwaita
Sans, GNOME's Inter). Every theme without a dress had the same flaw, milder: the system font, SF Pro on an iPhone,
Segoe UI on Windows, Adwaita Sans or Noto Sans on Linux; and code fell to each device's monospace (Courier on an
iPhone). Now the app ships its own faces: Adwaita Sans (variable, every weight and optical size the CSS asks for, roman
and italic) for every theme without a typeface of its own, chalk dust included, and Noto Sans Mono for code and the
terminal screen, latin plus a latin-ext file fetched only when a word needs it (`scripts/subset-fonts.py`,
`src/fonts/LICENSES.md`). The dressed themes already shipped theirs. `test/theme-fonts.test.ts` holds the rule: the
first family of every font stack is a face weevils serves, never `local()`, never fetched from elsewhere.


### Note (2026-11-21): what shipped

The nightly runs of 2026-11-14 to 11-17 built sunset, abyss, riso, moss, candy, phosphor, bauhaus and blueprint on an
older line of history that never reached main; their entries below record the ideas, not shipped themes. desert and
synthwave are the first nightly themes on main. Porting one of the earlier eight means taking its blocks from that
log entry's branch and following the checklist above.

### 2026-11-14 — sunset, abyss

First nightly run. The four existing themes all use either the full rainbow (light, dark, zen) or no hue at all
(graphite). Both new themes take a third road: an **analogous palette**, one arc of the colour wheel, with the
lightness alternating over three steps so that slots stay apart. One light, one dark.

- **sunset** (couchant): rose dusk band on top (`#E189C5`), golden 24/7 band at the bottom, so the page reads as a sky
  going down to the horizon. Plum ink `#240e2c`. Projects in warm colours only. The working star turns deep teal, the
  one cool note, so it still jumps out of a warm page. AutoMark and the "automated" title in evening indigo. Logo:
  sepia-tinted dark grey. Alert and warning one step deeper so they stay distinct from the coral bands.
- **abyss** (abysses): deep indigo top band (`#26245E`), teal floor at the bottom, pale sea-foam ink `#e6fbff`.
  Projects in cold colours only, at three depths. The working star glows cyan-green like plankton; AutoMark and the
  "automated" title glow jellyfish pink. Logo: light, like dark. Behaves as a dark theme everywhere (hints, scrim,
  flashes, outside authors' bubbles brought to its depth).

Checked: contrast tests above, the whole suite, typecheck and i18n; screenshots of home, footer theme line and For
you on desktop (1280×900) and mobile (390×844), in en and fr.

### 2026-11-15 — riso, moss

Second nightly run. Two directions from the list below.

- **riso**: the print-shop look. Pink top band (`#FF8FB8`), yellow 24/7, cream calm band, ink `#0f1040` like a blue
  print. Projects only take the mixes of the three riso inks (blue, pink, yellow), so green never appears in a
  project; it is kept for the working star (deep riso green). AutoMark and "automated" in blue ink. For you gradient
  walks blue → pink → yellow.
- **moss**: the warm dark counterpart of abyss. Moss-green top (`#2E3A1F`), bark-brown 24/7 band, cream ink `#fbf8ea`.
  Projects from fir green through olive and ochre to rust and wine, three depths. Firefly-yellow star, amanita-red
  AutoMark. Joins every dark-theme rule like abyss.

Checked: contrast tests (riso needed a darker ink and star to clear 6:1 and 3:1; moss a wider arc, 165°, to keep
slots apart), front-end suite, typecheck, i18n; swatch screenshots of the bands at 1280×900 and 390×844. Not checked:
full-app screenshots (logging into the live app needs the access code, which a nightly run must not read).

### 2026-11-16 — candy, phosphor

Third nightly run. Two directions from the list below, one light, one dark.

- **candy** (bonbon): the first *pastel pop* theme. Top band almost white (`#FBEFF6`), mint 24/7, pale pink calm
  band, aubergine ink `#2a0a3a`. Projects in bright pastels from mint to peach over three sugar levels (lighter and
  more saturated than light or zen). Star in strong mint, AutoMark in barley-sugar magenta. For you gradient mint →
  sky → pink → peach.
- **phosphor** (phosphore): the terminal look. Near-black green bands (`#0E1A10`), CRT-green ink `#d4ffcc`. Projects
  follow the three classic phosphors (P4 blue-white, P1 green, P3 amber) over **four** scan intensities (the first
  theme with four lightness steps, needed to keep a 150° arc apart). White-amber star, cyan AutoMark. Joins every
  dark-theme rule.

Checked: contrast tests (candy needed a deeper AutoMark, phosphor a lighter ink to clear 6:1), whole front-end suite,
typecheck, i18n; swatch screenshots at 1280×900 and 390×844. Not checked: full-app screenshots (access code).
Unrelated: two `server/optimizers-sessions` tests fail inside the automation worktree (task sessions), untouched here.

### 2026-11-17 — bauhaus, blueprint

Fourth nightly run. Two directions from the list below, one light, one dark.

- **bauhaus**: flat primaries. Yellow top band (`#F2C72E`), pale blue 24/7, red-tinted devil band, cream calm band,
  black ink. Projects only take the primaries and their mixes (blue → violet → red → orange → yellow), three lightness
  steps; green never appears. Cobalt star, vermilion AutoMark, brick 24/7 title. For you gradient blue → red → yellow.
- **blueprint** (plan): the architect's print. Prussian-blue top (`#0B2D5C`), white ink. Projects in tracing-paper
  blues over four line weights. White-cyan star, orange correction-pencil AutoMark and 24/7 title (the one warm
  note). Joins every dark-theme rule.

Checked: contrast tests (bauhaus needed a deeper AutoMark; blueprint a 130° arc and chroma 0.1 to keep slots apart),
whole suite (same two unrelated `server/optimizers-sessions` failures as last run), typecheck, i18n. Not checked:
screenshots (no browser driver in the worktree, and the live app needs the access code).

### 2026-11-21 — desert, synthwave

Fifth nightly run. Two directions from the list below, one light, one dark.

- **desert** (désert): the dusty counterpart of sunset. Terracotta top band (`#D9A07E`), pale sage 24/7, sand calm
  band, umber ink `#1f120a`. Projects in low-chroma (0.065) powdered earth tones over a 180° arc and **four** steps,
  the first light theme with four (low chroma needs the extra step to keep slots apart). Turquoise star (darkened to
  L 0.37 to clear 3:1 on the deepest slot), cochineal AutoMark. For you gradient sage → ochre → terracotta → mauve.
- **synthwave**: violet-black top (`#1E0B3A`), magenta horizon 24/7, pale-pink ink. Projects walk the retro-sun
  gradient from violet through pink and coral to yellow (warm, unlike abyss's cold arc on similar dark bands), four
  neon intensities. Cyan grid star, neon-pink AutoMark, sun-yellow 24/7 title. Joins every dark-theme rule.

Checked: contrast and logo tests (desert needed a deeper ink, star and AutoMark), whole suite (pre-existing failures
only: two `server/optimizers-sessions`, one `server/background`, the same on the untouched branch), typecheck, i18n;
real-app screenshots (onboarding) in en and fr plus slot swatches at 1280×900 and 390×844, from a throwaway server in
an empty home. Lesson for next runs: start that throwaway server with `env -i` (clean environment), or it inherits the
machine's mail bridge settings and reads the real inbox.

### 2026-11-22 — botanical, vaporwave

Sixth nightly run. Two directions from the list below, one light, one dark.

- **botanical** (botanique): a herbarium plate. Leaf-green top band (`#A6D2A7`), petal-pink 24/7, cream paper calm
  band, rose-hip devil band, forest-floor ink `#0c1f10`. Projects only in greens and their neighbours, from straw
  through leaf and fern to eucalyptus and a pale sky (140° arc, four steps, chroma 0.085). The flowers carry what
  moves: fuchsia working star, iris-violet AutoMark, berry 24/7 title. For you gradient straw → leaf → fern →
  eucalyptus. First try started the arc at hue 80, which read as peach on the first project: moved to 100 (straw).
- **vaporwave**: the pastel answer to synthwave. Dusk-teal top band (`#0D3343`), powder-pink 24/7, deep indigo calm
  band, lavender-white ink `#f7f3ff`. Projects in muted pastels on a cool-to-pink arc (teal → periwinkle → lavender →
  orchid → pink), four depths, low chroma, where synthwave is saturated and warm. Mint star, bubblegum-pink AutoMark,
  peach 24/7 title. Joins every dark-theme rule.

Checked: contrast, logo and link-colour tests (both passed at the first values), whole front-end suite (src, test,
shared: all green), typecheck, i18n; real-app screenshots in en and fr at 1280×900 and 390×844 plus slot swatches,
from a throwaway server (`env -i`, empty home, its own access code, own ports for the app and the hooks). Not
touched: `server/` (its git-heavy tests fail inside the automation worktree, as on the untouched branch). Tooling
note for next runs: no Docker for this user and no `~/.local/share/weevils/capture`; playwright-core from another
project with `executablePath` set to the cached `chromium_headless_shell` works.

### 2026-11-23 — coastal, deco

Seventh nightly run. Two directions from the list below, one light, one dark.

- **coastal** (littoral): a day at the seaside. Surf-blue top band (`#9FD0E8`), sand 24/7, coral devil band, foam
  devil-reply, sea-spray calm band, navy ink `#030d22`. Projects in blues only, from sea foam through turquoise, azure
  and cornflower to lavender (160° arc, four steps, chroma 0.07). Pale blues leave the sRGB gamut fast: chroma 0.09 or
  a top step above L 0.86 clipped, so the arc is wide and the chroma low. Buoy-red star, kelp-green AutoMark,
  harbour-blue 24/7 title. For you gradient sea foam → turquoise → azure → lavender.
- **deco** (art déco): black lacquer and gold leaf. Gilded-black top band (`oklch(0.2 0.028 85)`, `#1C1507`), emerald
  24/7, oxblood devil band, bronze devil-reply, cream ink `#f8f0dc`. Projects walk the metals and their patinas
  (verdigris → brass → gold → bronze → copper), four depths: synthwave is neon and runs violet → yellow, deco is
  green → copper and low-key. Gold star, jade AutoMark, champagne 24/7 title. Joins every dark-theme rule.

Checked: contrast, logo and link-colour tests, whole front-end suite (src, test, shared: all green), typecheck, i18n,
public guard; real-app screenshots (onboarding, For you, menu with the theme line) in en and fr at 1280×900 and
390×844 plus slot swatches, from a throwaway server (`env -i`, empty home, own ports). Not touched: `server/`.

Lesson for next runs (it cost a round): the build (LightningCSS) turns every `oklch()` into `lab()`, and Chrome then
reads a colour of chroma under about 0.02 as hueless when a rule derives a shade from it (`oklch(from var(--c) …)`,
`.tone` sub-bands, the composer): the hue becomes 0 and a warm near-black turns mauve. Keep `--agent` and `--calm` at
chroma ≥ 0.02 (or exactly 0, like graphite), and check the composer's computed colour in the browser. desert's and
botanical's calm bands (chroma 0.016) take a faint pink tint in that one derived shade; untouched here.

### 2026-11-23 (later) — textures

The person asked for bolder themes with texture, landing by themselves. Added the texture layer (`--texture*`, above),
its bounds in the contrast test, and gave the two newest themes one each: coastal a wet-sand grain with tide ripples
(two `data:` SVGs, multiply, 0.12), deco a gold fan-scale pattern (two offset radial gradients, 0.1). Also fixed why
the coastal/deco run did not land by itself: a `shots-tmp/` folder an earlier run left in the worktree counted as
uncommitted work (`server/auto-merge.ts` now looks at tracked files only), and the push of the branch, refused as
non-fast-forward, hid the « Land it » line (now offered either way).

### 2026-11-24 — carbon, chalkboard

Eighth nightly run, the first under the bolder bar: both themes change the typeface, both carry a texture, and the
first one colours the text itself.

- **carbon** (papier carbone): the order pad with its carbon copies. The bold moves: the text is the blue-violet of a
  carbon copy (`#1d2470`), the first theme whose ink is a colour rather than a near-black; the whole app is set in the
  phone's monospace (the first theme with its own `--font`); a texture of paper fibre (stretched `feTurbulence`,
  horizontal) tinted carbon blue, with two large soft carbon smudges. The bands are the sheets of the pad (white
  original, canary, pink, green copies); projects take the copies' tints over a 280° arc, four steps. Rubber-stamp red
  star, ledger-green AutoMark. First try put the weevboss band at `#ebf7ff` (chroma 0.019): the composer, derived from
  it, turned pink in Chrome (the low-chroma lesson again); `#e2f7ff` (chroma 0.03) fixed it.
- **chalkboard** (tableau noir): the classroom slate. Bold moves: the typeface `Chalkboard SE` on Apple devices (a
  chalk hand; elsewhere the rounded or system sans, no download), and chalk dust over everything (white
  `feTurbulence` speckles, screen) with two pale eraser smears. Slate green-black bands, chalk-tray wood 24/7, chalk
  white ink; projects are coloured chalks smudged into the slate, the whole circle at low chroma, four depths. Yellow
  chalk star, blue chalk AutoMark, pink chalk 24/7 title. Joins every dark-theme rule.

Left for the person: the next interface has one theme list of its own in `next/src/next.css` (`.nx-fx-busy`, a
darker hue for a busy machine's icon on light themes). carbon belongs in it, but a file outside the theme kinds keeps a
run from landing by itself (`server/auto-merge.ts`), so it is not in this run: there carbon's busy icon stays at the
default, lighter hue. Checked: contrast, logo and link-colour tests (passed at the first values), whole front-end suite (failures
only in `server/` git-heavy tests and `test/macos-launchd`, as on the untouched branch), typecheck, i18n; screenshots of
weevboss, For you, the menu and the classic screen in en and fr at 1280×900 and 390×844, plus slot swatches, from a
throwaway server (`env -i`, empty home, own ports, a few fake Claude Code projects so the bands have colours). Not
seen: Chalkboard SE itself (the run's browser is Linux; iPhone and Mac have it). Tooling note: this worktree's
`node_modules` had fallen behind (`modern-screenshot` missing, typecheck failing): `NODE_ENV=production` is set here,
so reinstall with `npm ci --include=dev`. The next interface builds apart: `vite build -c next/vite.config.ts`.

### 2026-11-25 — atlas, crt

Ninth nightly run. One light, one dark, each with more than one bold move.

- **atlas**: an old atlas plate, engraved then coloured by hand. Bold moves: the first serif theme (`ui-serif`, so New
  York on Apple devices, Georgia or Noto Serif elsewhere, nothing downloaded); a texture that makes the window a map,
  contour lines of four hills in sepia over the graticule (meridians and parallels every 132px); and slots that are
  the **hypsometric tints** of a relief map, ordered by altitude from the sea to the peaks, so a project's slot reads
  as a height. Vellum top band, sea-green 24/7, sepia ink `#1c1206`. Route-carmine star, Prussian-blue AutoMark,
  burnt-sienna 24/7 title (coastal's buoy-red / kelp / harbour-blue trio avoided on purpose). First try used one
  360px contour tile: on desktop it repeated like wallpaper; now two tiles of different sizes (560×500, 430×610,
  offset), each drawn wrapping across its edges with `<use>` so it stays one 8 KB `data:` SVG.
- **crt** (cathodique): an amber monochrome monitor. Bold moves: amber text on warm black (the first dark theme with
  a coloured ink; carbon did it on light); a three-layer texture, scanlines, the RGB phosphor grille as 1px vertical
  stripes, and a vignette for the tube's corners; a palette of dim, slightly wrong colours walking amber → red →
  violet → blue → cyan, with phosphor green kept for the working star alone. System sans kept: carbon owns
  monospace. Joins every dark-theme rule. The slots are darker than other dark themes' (L 0.2–0.35): amber ink is
  less bright than white and needs them to clear 6:1.

Checked: contrast, slot, texture, logo and link-colour tests (passed at the first values), typecheck, i18n, the
front-end suite (src, test, shared: only `test/macos-launchd` fails, as before); `server/` git-heavy tests fail inside
the automation worktree as on the untouched branch. Screenshots of weevboss, For you, the menu and slot swatches in en
and fr at 1280×900 and 390×844 from a throwaway server (`env -i`, empty home, own ports 4391/4392, six fake Claude
Code projects). Not seen: New York itself (Linux browser; it falls back to the system serif). For you stays empty in a
blank home: its cards' colours come from the slots, seen in the swatches.

Note for the person: carbon and chalkboard (2026-11-24) had not reached main when this run started; this branch
carries them too. A theme that touches `shared/link-colors.ts` makes the landing run the whole test suite
(`touchesServer`), and that suite's git-heavy `server/` tests fail inside the automation worktree: if this run does
not land either, that is the likely reason. Like carbon, atlas belongs in the `.nx-fx-busy` list of
`next/src/next.css` (a light theme), left to the person for the same reason.

### 2026-11-26 — terrazzo, woodblock

Tenth nightly run. One light, one dark, each with three bold moves (typeface, texture, palette).

- **terrazzo**: a Memphis-era terrazzo floor. The texture is the idea: chips of seven stones (Verona red, Prato green,
  black, ochre, lilac, coral, blue) as irregular polygons, generated with a seed, each drawn again across the tile's
  edge it overlaps so nothing is cut, on two tiles (380×330 and 270×310, offset) so the floor does not read as a
  grid. The bands clash on purpose, mustard top against lilac 24/7, tomato devil band against mint reply. First
  rounded theme (`ui-rounded`; elsewhere the system sans, nothing downloaded). The AutoMark needed L 0.40 (0.42 gave
  2.9:1 on the deepest slot).
- **woodblock** (estampe): a night print in the manner of Hokusai. The texture is the grain of the cherry-wood block
  showing through the flat colour, a `feTurbulence` stretched to `0.004 0.09` with light veins, in screen: on the blue
  bands it also reads as the lines of the sea. A faint *bokashi* (a gradient glow from the bottom) makes the page a
  print's sky. First mincho typeface (Hiragino Mincho, Yu Mincho, then the system serif; atlas's `ui-serif` is a
  different face on Apple devices). Slots are the print's pigments, cool to warm. Joins every dark-theme rule.

Checked: contrast, slot, texture, logo and link-colour tests (woodblock at the first values, terrazzo after the
AutoMark fix), typecheck, i18n, the front-end suite (only `test/macos-launchd` fails, as before; `server/` git-heavy
tests fail inside the automation worktree as before). Screenshots of weevboss, For you, the menu and slot swatches in
en and fr at 1280×900 and 390×844 from a throwaway server (`env -i`, empty home with its own access code written
beforehand, ports 4391/4392, six fake Claude Code projects). Lesson: the theme is shared by the server (POST
`/api/theme`, carried back by the snapshot), so a screenshot script must POST the theme it shows, or the last one
picked wins over localStorage. Not seen: SF Pro Rounded and Hiragino Mincho themselves (Linux browser).

Note for the person: carbon, chalkboard, atlas and crt have still not reached main; this branch carries them and these
two. `shared/link-colors.ts` makes the landing run the whole suite (`touchesServer`), and its git-heavy `server/` tests
fail inside the automation worktree: that is very likely what keeps all six waiting. terrazzo belongs in the
`.nx-fx-busy` list of `next/src/next.css` (a light theme), left to the person like carbon and atlas.

### 2026-11-27 — departures, newsprint

Eleventh nightly run. One dark, one light, each with three bold moves (typeface, texture, palette), both from the
list below (condensed typefaces, newsprint).

- **departures** (départs): the split-flap board of a station at night. The texture is the object itself: three
  gradients and no SVG draw rows of half-flaps lit from above, the hinge through the middle of each row and the gaps
  between columns, so the whole window is a wall of flaps and every band, whatever its colour, is made of them. First
  condensed typeface (Avenir Next Condensed, Roboto Condensed through Android's `sans-serif-condensed`, Arial Narrow;
  elsewhere the system sans, nothing downloaded). First dark theme whose bands are a true black, chroma exactly 0
  (dark is violet, deco gilded, crt warm): the colour comes only from the slots, the lines of a network map, and from
  the flap yellow of what works. Joins every dark-theme rule.
- **newsprint** (papier journal): the front page of a daily. The first halftone: two offset dot grids make a 45°
  screen, two large white patches on tiles of different sizes erase it in places so it reads as a printed tone
  rather than a wallpaper, a pulp grain lies over it, and a faint shadow line across the middle of the window is the
  paper's fold. Times New Roman, the newspapers' own roman (atlas's `ui-serif` is New York on Apple devices, a
  different face). Near-monochrome: grey paper, black ink, a black 24/7 headline, and one red, the masthead's, for
  the working star alone. The slots are the palest of all themes (chroma 0.045), which needs a 300° arc to keep them
  apart. The star needed L 0.45 (0.48 gave 2.95:1 on the deepest slot).

Checked: contrast, slot, texture, logo and link-colour tests, typecheck, i18n, public guard, the whole front-end
suite (src, test, shared: all green; `test/logo.test.tsx` counts the themes' logo filters, now 18). Screenshots of
weevboss, For you (cards in their project's slot), the menu, the theme line (« départs », « papier journal »,
« departures », « newsprint ») and slot swatches in en and fr at 1280×900 and 390×844, from a throwaway server
(`env -i`, the empty home of the last run, ports 4391/4392). Not seen: the condensed face itself (the run's Linux
browser has none and falls back to the system sans) and Times New Roman (it falls back to Liberation Serif, the same
metrics). Dark yellows and dark cyans leave the sRGB gamut early: departures' slots stay at chroma 0.065 (0.075
clipped five of them).

newsprint is in the `.nx-fx-busy` list of `next/src/next.css` (a light theme), added the same day. This run's
worktree was on the branch `feat/theme-textures`, level with main, not on the `auto/…` branch named in its brief:
the work is committed there, without switching branch.

Tooling note for next runs: `weevils post --help` does not print a usage, it posts « --help » in For you (it happened
in this run, and a run has no command to take a post back): the usage is the header of `server/weevils-cli`. The
pictures of a run go in a dated folder next to the worktree (`<worktree>.shots/<date>/`), which `weevils page library
"Title" <folder>` turns into the page; weevils' own data folder is hidden from a run.

## Directions not taken yet (ideas for the next runs)

- **Worlds weighed and cut on 2026-12-14** (see « Worlds »): neo-brutalism, an instrument panel (Teenage Engineering,
  Braun, Playdate), dark cinematic, Japanese paper. One of them comes back only with an idea that answers why it was
  cut.
- **High contrast / accessibility**: pure black and white bands with thick separators, AAA text everywhere.
- **Candy-pastel dark**: brighter, sugary pastel slots on black (vaporwave stays dusty and low-chroma).
- **Forest night**: a dark green theme (botanical is the day version; moss, never shipped, was its warm cousin).
- **Ink wash**: sumi-ink greys bleeding into wet paper, one red seal (newsprint took the printed page and its halftone).
- **Glacier / arctic**: a near-white icy light theme with one aurora accent (coastal is warm-sand and blues; this would
  be cold and almost monochrome).
- **Lacquer red**: a dark red-lacquer theme (woodblock took the indigo print, deco black and gold).
- **Thermal receipt**: carbon took monospace and coloured ink; a true one-ink receipt (16 slots in one faded hue) does
  not pass the slots ≥ 2 apart rule at low chroma: it needs a hue arc of 200° or more.
- **Serif worlds**: atlas took `ui-serif` for a map, newsprint Times for a daily; a library card catalogue or a
  paperback (Baskerville, Palatino) is free.
- **Geometric typefaces**: departures took the condensed sans; a geometric face (`"Avenir Next"`, Futura, `"Century
  Gothic"`) for a poster or a swimming-pool world is free.
- **Woven and ruled textures**: tartan or twill (crossing translucent stripes), a knit, the Seyès ruling of a French
  school notebook with its red margin, graph paper in orange: all free. Taken so far: grain, ripples, fan scales,
  fibre, chalk dust, contour lines, scanlines, stone chips, wood grain, split flaps, halftone.
- **Stained glass**: jewel colours held by dark leading, on a dark theme.
- **Seasonal / time of day**: a theme that follows the clock (dawn → noon → dusk → night) needs a product decision first.

## Six new worlds (16 December 2026)

All six keep the same components, navigation, controls and signature typeface option. Mist, Glade and Floe follow
light and dark device preferences, including first paint. Existing System, Frost and Aurora remain unchanged.

| Theme | Material and arrangement |
| --- | --- |
| Mist | Thin pearl panes, tight spacing and a continuous sidebar with hairline dividers. |
| Glade | Sage glass, leaf-shaped corners, wider margins and a rounded drawer. |
| Floe | Blue glass tiles with raised edges, ruled headers and a squared writing dock. |
| Orbit | Midnight instrument panels with rising planets, amber and turquoise rails and a focus glow. |
| Arcade | Cartridge labels, pixel hearts that hop into place, hard shadows and a spring-loaded send key. |
| Ribbon | Cream pages, italic serif headings and satin bookmarks that unfurl from the binding. |

The six worlds reuse Frost's project colours. Their own skies, bubbles and panels are defined in
`src/ui/worlds.css`. Keep the background bounds in `PANE_GROUNDS` in `shared/link-colors.ts` in sync when changing
these materials. The contrast tests measure reading text at 7:1, links and coloured bylines at 4.5:1 and signs at 3:1.
Decorative shapes occupy their own space in the byline. Motion respects reduced motion preferences.
