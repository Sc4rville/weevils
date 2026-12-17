# 2003: weevils as if it had shipped in 2003

The theme `y2003`, shown as « 2003 » in the selector (an id must start with a letter: `server/theme-pref.ts`). From the
person, 2026-12-17: « un thème 2003 … le faire littéralement que des trucs dispo en 2003, comme s'il était sorti en
2003 … pas de langage ou librairie ou rien qui existait pas, ou component ou tech de design ».

The challenge: every visual technique this theme uses existed in 2003. The look is weevils' own (lilac chrome, violet
title bars), never a copy of Windows XP's Luna, Mac OS X's Aqua, MSN Messenger or Winamp.

## The honest limit

The app's skeleton stays as it is: React, flexbox, its layout, its scripts, the custom properties every theme hands its
palette through (`src/styles.css`). Rewriting them for one theme would break every other theme. Inside that limit, the
theme's own visual layer, `y2003.css` and the bitmaps in `px/`, holds to 2003, and `test/theme-2003.test.ts` checks it.

## What it uses, and when each appeared

| technique | where | year |
|---|---|---|
| CSS2 properties only: borders, backgrounds, `background-image` tiled with `repeat-x`/`repeat`, `background-position`, `font`, `padding`, `margin`, `width`, `height`, `display`, `position`, `overflow`, `text-indent`, `outline`, `content` | everything in `y2003.css` | CSS1 1996, CSS2 1998 |
| CSS2 selectors: attribute selectors (`html[data-theme='y2003']`), descendant and child combinators, `:hover`, `:active`, `:focus`, `:first-child`, generated content `:before`/`:after` (single colon) | every rule | CSS2 1998 |
| `!important` to win over the skeleton's own rules; `@import` of the generated sign sheet (`y2003-icons.css`) | most rules | CSS1 1996, CSS2 1998 |
| units `px`, `em`, `%` only (no `rem`, `vw`, `calc`) | every length | CSS1 1996 |
| bevels from 1px borders in light/dark pairs (raised: white top-left, dark bottom-right; sunken: the reverse) | buttons, panels, fields, the status bar | CSS1 1996 |
| gradients and gloss as sliced bitmaps, a 1px-wide GIF tiled across (`repeat-x`) | title bars, buttons, toggles, panel heads | GIF89a 1989, CSS1 1996 |
| a tiled 4 × 4 GIF as a desktop pattern | behind For you's windows | 1996 |
| GIF89a images with one transparent colour and a palette of their own | every icon, reaction and sprite | 1989 |
| animated GIFs (frame loops, `NETSCAPE2.0` loop block) | the walking weevil, the working star, the « Loading… » progress blocks, the blinking caret | 1989 / 1995 |
| image replacement: the text pushed out with `text-indent: -999px`, a GIF in its place | reactions | 2003 (Phark method) |
| fonts a 2003 computer had: Verdana and Trebuchet MS (Microsoft's core fonts 1996, on Windows and Mac OS X), Tahoma (Windows 2000/XP), Lucida Console (Windows 2000), Monaco (Mac), Courier New, Bitstream Vera Sans (16 April 2003, GNOME) | `--font`, `--mono`, titles and chrome in `y2003.css` | 1996–2003 |
| a web-safe palette: violet `#6633CC`, lilac `#CCCCFF`, navy ink `#000033`, the slots' pastels (`#FFCCCC`, `#CCFFCC`…) | everything | 1996 |
| the caret at rest as an animated GIF: on, off, every 530 ms (Windows' own rate), eight times, then it stays | the box to write in | 1995 |
| the weevboss logo as GIFs in three tones, one per size and per ground (dark on a project colour, light on a title bar, red while the microphone listens) | the side bar, the strip over a session, the microphone | 1989 |

## What it does not use

No `border-radius`, `box-shadow`, `text-shadow`, CSS gradients, `rgba()`/`hsla()`/`oklch()`/`color-mix()`, `opacity`
to dim, transitions, transforms, CSS animations, web fonts, `filter`, `backdrop-filter`, `calc()`, `rem`, `:root`,
`:is()`, `:has()`, `::` pseudo-elements, nesting, SVG icons, canvas, emoji. Where the skeleton itself sets one of
these, `y2003.css` names the property only to switch it off (`none`, `0`, `normal`, `1`, a gradient text's fill back to
`currentColor`): never to draw with it. The app's star sky is a canvas everywhere else; here it is a row of GIF stars.

Motion: what moves is an animated GIF, frame by frame (the weevil walks in 8 frames, the star turns in 4, the caret
blinks every 530 ms like Windows' own). The app's own sliding and springing (the Motion library) is switched to
instant while the theme is worn (`MotionGlobalConfig.instantAnimations`, `src/ui/y2003/era.ts`): in 2003 a pane
appeared, it did not glide.

## Where it bends, and why

- **Fonts are the device's own** (no web font, as the challenge asks). An iPhone, a Mac and Windows have Verdana; a
  Linux desktop has Bitstream Vera Sans (or DejaVu, its continuation, under that name). Android has none of them and
  draws its own sans. This is the one theme exempt from « a theme's face is shipped by weevils »
  (`test/theme-fonts.test.ts`), and only for the faces listed above.
- **Sharp pixels on a sharp screen.** A 2003 screen drew one pixel of a GIF per pixel of the screen; a phone draws
  three. The icons and sprites ask to be scaled by whole pixels (`image-rendering: pixelated`, 2012) instead of
  blurred: the only modern property in the sheet that draws, and only to undo modern scaling.
- **Emoji written in a message** stay as the device draws them: a theme cannot rewrite what people type. The
  reactions weevils itself puts on a message are bitmaps.
- **The skeleton's hooks.** Three attributes were added to the markup so a stylesheet can find things the 2003 way:
  each icon says its name (`data-i`, `data-dir`), each reaction its state (`data-r`), and the star sky draws plain
  elements instead of a canvas when the theme asks for bitmaps (`next/src/sky.tsx`). Every other theme ignores them.
- **weevils' own rules win over 2003's habits.** A 2003 page underlined its links, ruled lines between rows and
  framed its boxes; weevils never does (« Contrast, not lines », `docs/design/contrast-not-lines.md`, and
  `test/no-underline.test.ts`). So the links here read by colour and weight, rows and windows by tone and space, and
  the only edges drawn are the bevels that give a control its relief.
- **Living links** keep the colours weevils computes for each kind of link (`--lk-a`), solid, without their drifting
  gradient: one custom property read, because the colour depends on the link's kind and the ground under it.

## The design system

Written before the sheet, and the sheet follows it.

### Palette

| role | colour | used for |
|---|---|---|
| ink | `#000033` | all text |
| quiet ink | `#4C4870` | times, machines, who wrote a line, placeholders (8.5:1 on white, 6.6:1 on face) |
| window | `#FFFFFF` | where words are read: the thread, a session, a post |
| face | `#E3E1EE` | chrome: the box to write in, the side bar, the status bar, buttons |
| bevel light | `#FFFFFF` | top and left edge of what stands out |
| bevel shadow | `#9C98B8` | inner shade, the top and left edge of what is sunken |
| bevel dark | `#4C4870` | bottom and right edge of what stands out, a window's frame |
| title | `#6633CC` | title bars (a glossy bitmap: `#C9B8FF` highlight, `#7B52E3` to `#6633CC` at the horizon, down to `#3F1896`), selection (white on it: 7.2:1) |
| title ink | `#FFFFFF` | words on a title bar or a selection |
| desk | `#9999CC` | behind the windows of For you |
| yours | `#EEEEFF` | what you wrote |
| note | `#FFFFCC` | weevboss's « while you were away » card |
| brief | `#F3F2F8` | weevboss's brief in a session, someone else's words |
| link | the colour of its kind, else `#0033CC`; visited `#663399` | links, never underlined (below) |
| working | `#006600` | the working star (lime `#99FF33` on a title bar or a selection) |
| runs alone | `#990066` | AutoMark |
| 24/7 | `#663300` | the 24/7 title |

The sixteen project slots are web-safe pastels walking the colour circle: `#FFCCCC #FF9999 #FFCC99 #FFFF99 #FFFFCC
#CCFF99 #CCFFCC #99FFCC #CCFFFF #99FFFF #99CCFF #CCCCFF #CCAAFF #FFCCFF #FF99FF #FF99CC` (`#CCAAFF` is the one off the
web-safe grid: `#CC99FF` left the working star under 3:1). They pass the bar every added theme passes
(`test/theme-contrast.test.ts`): ink at 6:1, the star, AutoMark and the 24/7 title at 3:1 on each and on its sub-band,
two slots apart always distinct.

### Bevel rule

- **raised**: `border: 1px solid; border-color: #FFFFFF #4C4870 #4C4870 #FFFFFF`, face inside.
- **sunken**: `border-color: #9C98B8 #FFFFFF #FFFFFF #9C98B8`, white inside.
- **pressed** (`:active`): sunken, and what is inside moves one pixel down and right (padding).
- A window: a title bar and a white body on the desk; no frame, no shadow under anything.
- Only a control has edges: a button, a toggle, a field, a drop-down box, a progress track, a panel's head. Rows, boxes
  and windows stand apart by their tone and the space between them.

### Type scale (px)

| size | face | used for |
|---|---|---|
| 10 | Verdana | times |
| 11 | Verdana / Tahoma | chrome: a post's title strip, who wrote a line, side bar sub-lines, a setting's value |
| 13 | Verdana | reading: messages, posts, rows |
| 13 bold | Tahoma | the title bar's two words, a session's name |
| 15 / 17 / 18 bold | Trebuchet MS | titles: a project, a post, a session |
| 12 | Lucida Console / Monaco / Courier New | code |

Lines at 1.5 for reading. The box to write in is 16px everywhere: a phone zooms into a smaller field, and telling
a phone from a computer would take a media query (2009).

### Bitmaps (`px/`, drawn in `scripts/y2003-bitmaps.mjs`)

Icons are 16 × 16 GIFs on a transparent ground: an ink outline, one or two fills from the palette, a white highlight.
A greyed button wears an embossed grey copy of its icon (`-off`), made from the same drawing. Sprites: the weevils
mark pixelated from the official logo's own shapes (`src/ui/weevil.tsx`), walking in 8 frames, breathing and sniffing
in 12, big (96 × 84) and small (24 × 21); the working star turning in 4 frames; AutoMark's loop going round in 8; the
progress blocks in 15; the caret; the weevboss logo. Icons not worth drawing by hand are the app's own vector drawn
once at 16 px with hard edges, in ink. The generator writes `y2003-icons.css` too, one rule per sign, so a new icon
cannot be forgotten (the test fails until it is drawn).
