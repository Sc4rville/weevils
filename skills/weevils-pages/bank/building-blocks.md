# Building blocks a no-build page can load

Open this when you are about to pick an icon set, a typeface, a palette, an animation library, a chart library or a
small helper for a single-file page. Everything here either loads from a public CDN (jsDelivr, unpkg, esm.sh, cdnjs,
Google Fonts, Fontshare, Bunny Fonts all work inside the weevils frame) or is a tool you use while designing. Check
the platform first: `<dialog>`, `popover`, `<details>`, `Intl` and CSS (`oklch()`, `clamp()`, container queries,
`@starting-style`) replace many libraries. Load a library only when it earns its weight, pin its version, and keep
to two font families. The frame has no origin: skip features that need `localStorage` or cookies. Licences checked
on GitHub and npm in December 2026.

## CDN hosts and module loading

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| jsDelivr | https://www.jsdelivr.com/ | Fastest multi-CDN mirror of npm and GitHub; serves any file of any version. | Default host: `cdn.jsdelivr.net/npm/pkg@1.2.3/file`. Add `/+esm` ([docs](https://www.jsdelivr.com/esm)) to get an ES module with dependencies rewritten. | Free, open source (MIT) |
| unpkg | https://unpkg.com/ | Simple npm file CDN, used in many docs. | `unpkg.com/pkg@version/path`; fine as a second choice. | Free (MIT) |
| esm.sh | https://esm.sh/ | Builds any npm package as a browser ES module on request. | The way to load module-only packages and React/Preact libraries: `import x from "https://esm.sh/pkg@1"`. SRI hashes are unreliable there. | Free (MIT) |
| cdnjs | https://cdnjs.com/ | Curated CDN with SRI hashes for popular libraries. | When you want an `integrity` attribute ready to paste. | Free (MIT) |
| Import maps (MDN) | https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script/type/importmap | Native way to map bare imports (`import "lit"`) to CDN URLs. | One `<script type="importmap">` lets buildless web components (Material Web, Lit) resolve their imports. | Web standard |
| JSPM | https://jspm.org/ | Import-map generator and CDN for native modules. | Generate an import map for a set of packages once, paste it. | Free |
| Skypack | https://www.skypack.dev/ | Once popular ESM CDN, now effectively abandoned. | Do not use; replace Skypack URLs with esm.sh or jsDelivr `+esm`. | Unmaintained |

## Icons

Use one set per page, at one stroke weight; label icons that act as buttons. Avoid css.gg: since v2.1.2 its licence
forbids commercial use without permission.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Lucide | https://lucide.dev/ ([repo](https://github.com/lucide-icons/lucide)) | Maintained successor of Feather; 1,500+ consistent 24 px stroke icons. | CDN: `lucide` UMD script + `lucide.createIcons()` on `<i data-lucide="name">`, or copy SVGs from [lucide-static](https://lucide.dev/guide/static). Stroke width is adjustable. | ISC |
| Phosphor | https://phosphoricons.com/ ([web package](https://github.com/phosphor-icons/web)) | Six weights per icon (thin to bold, fill, duotone). | Weight as hierarchy: regular in lists, bold or fill for the active state. CDN: `@phosphor-icons/web` script, then `<i class="ph ph-star">`. | MIT |
| Heroicons | https://heroicons.com/ ([repo](https://github.com/tailwindlabs/heroicons)) | Tailwind Labs' set in outline, solid, mini and micro sizes. | Size-specific drawings (16, 20, 24 px) that stay crisp small. Copy SVG. | MIT |
| Tabler Icons | https://tabler.io/icons ([repo](https://github.com/tabler/tabler-icons)) | 5,000+ stroke icons, very wide coverage. | When you need an unusual concept. CDN: `@tabler/icons-webfont` or SVGs. | MIT |
| Remix Icon | https://remixicon.com/ ([repo](https://github.com/Remix-Design/RemixIcon)) | Neutral line and fill pairs for every icon. | Line for idle, fill for selected. CDN: `remixicon` font CSS. | Remix Icon License v1.0 since Jan 2026: free incl. commercial, no reselling as an icon pack (older npm releases Apache-2.0) |
| Iconoir | https://iconoir.com/ ([repo](https://github.com/iconoir-icons/iconoir)) | Clean 1.5 px stroke set with a CSS class API. | CDN: `iconoir` CSS, then `<i class="iconoir-…">`. | MIT |
| Material Symbols | https://fonts.google.com/icons ([guide](https://developers.google.com/fonts/docs/material_symbols)) | Variable icon font with fill, weight, grade and optical-size axes. | Animate `FILL` from 0 to 1 on selection; match icon weight to text weight. Load via Google Fonts CSS. | Apache-2.0 |
| Bootstrap Icons | https://icons.getbootstrap.com/ ([repo](https://github.com/twbs/icons)) | 2,000+ icons with font and SVG builds. | CDN font CSS, `<i class="bi bi-…">`. | MIT |
| Radix Icons | https://www.radix-ui.com/icons ([repo](https://github.com/radix-ui/icons)) | Small, crisp 15×15 set for dense UI. | Icons for compact toolbars and tables. Copy SVG. | MIT |
| Ionicons | https://ionic.io/ionicons ([repo](https://github.com/ionic-team/ionicons)) | iOS and Material styles, as a web component. | `<ion-icon name="…">` from a CDN module script. | MIT |
| Font Awesome Free | https://fontawesome.com/ ([licence](https://fontawesome.com/license/free)) | The most recognised icon font. | Brand icons; free solid and regular styles. CDN: `@fortawesome/fontawesome-free`. | Icons CC BY 4.0, fonts OFL, code MIT |
| Simple Icons | https://simpleicons.org/ ([repo](https://github.com/simple-icons/simple-icons)) | 3,000+ brand logos as SVG with official colours. | Logos of tools and services mentioned on the page. | CC0 for the files; trademarks stay with brands |
| Iconify | https://iconify.design/ ([`iconify-icon`](https://iconify.design/docs/iconify-icon/)) | One API over 200,000+ icons from 150+ open sets. | `<iconify-icon icon="set:name">` fetches only the icons used; [browse sets](https://icon-sets.iconify.design/) and check each set's licence. | MIT (code); each set keeps its licence |
| Fluent UI System Icons | https://github.com/microsoft/fluentui-system-icons | Microsoft's regular and filled icons at several sizes. | Office-like pages. | MIT |
| Carbon icons | https://www.carbondesignsystem.com/building-blocks/foundations/icons/library | IBM's icons, strong on data and technical concepts. | Icons for infrastructure, data and AI subjects. | Apache-2.0 |
| Octicons | https://primer.style/octicons/ ([repo](https://github.com/primer/octicons)) | GitHub's icons: repos, PRs, commits, checks. | Git and code-review subjects. | MIT |
| Material Design Icons (Pictogrammers) | https://pictogrammers.com/library/mdi/ | 7,000+ community icons in the Material style. | Niche objects (devices, vehicles, home). | Icons Apache-2.0 (Pictogrammers Free License) |
| Pixelarticons | https://pixelarticons.com/ ([repo](https://github.com/halfmage/pixelarticons)) | Pixel-grid icon set. | Retro or game subjects. | MIT |
| MingCute | https://www.mingcute.com/ ([repo](https://github.com/mingcute-design/mingcute-icons)) | Soft, rounded line and fill icons. | Friendly consumer pages. | Apache-2.0 |
| Feather | https://feathericons.com/ ([repo](https://github.com/feathericons/feather)) | Historic minimal stroke set. | Use Lucide instead (same style, maintained). | MIT; inactive |
| Noto Color Emoji | https://fonts.google.com/noto/specimen/Noto+Color+Emoji ([repo](https://github.com/googlefonts/noto-emoji)) | Open emoji font. | Same emoji on every device when emoji carry meaning. | OFL |
| OpenMoji | https://openmoji.org/ | Open emoji in a consistent outlined style. | Illustrative emoji in a flat, line-art page. | CC BY-SA 4.0: credit and share-alike |

## Font services

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Google Fonts | https://fonts.google.com/ ([CSS API](https://developers.google.com/fonts/docs/css2)) | Largest open font library; variable fonts and axis ranges via the CSS2 API. | Request only the weights or the axis range you use, with `display=swap`. | Mostly OFL; served by Google (visitor IPs reach Google) |
| Bunny Fonts | https://fonts.bunny.net/ | Drop-in mirror of the Google Fonts API without logging. | Swap `fonts.googleapis.com` for `fonts.bunny.net` when privacy matters. | Same font licences; free |
| Fontshare | https://www.fontshare.com/ | ITF's free foundry service: Satoshi, General Sans, Clash Display, Cabinet Grotesk, Switzer, Gambetta. | Distinctive grotesks and display faces that are not on Google Fonts. Load via its CSS API. | Each family lists ITF Free Font License (commercial use allowed, not open source, don't modify or redistribute files) or OFL |
| Fontsource | https://fontsource.org/ ([CDN](https://fontsource.org/docs/getting-started/cdn)) | Every open font packaged on npm, also served by jsDelivr. | Pin an exact font version from jsDelivr instead of Google. | Font licences (mostly OFL) |
| Velvetyne | https://velvetyne.fr/ | Libre foundry of experimental display type. | One striking display face for a title, never for body text. | Mostly OFL (check each) |
| Collletttivo | https://www.collletttivo.it/ | Italian collective of open-source typefaces. | Characterful display faces. | Mostly OFL (check each) |
| The League of Moveable Type | https://www.theleagueofmoveabletype.com/ | The first open-source type foundry (League Spartan, Orbitron, Ostrich Sans). | Historic open display faces. | OFL |
| Use & Modify | https://usemodify.com/ | Curated list of beautiful open-source fonts. | Find a display face with personality. | Links to each font's licence |
| Google Fonts Knowledge | https://fonts.google.com/knowledge | Free typography lessons from Google Fonts. | Choosing and pairing type, variable fonts, readability. | Free to read |

## Open typefaces for UI and display, with pairing notes

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Inter | https://rsms.me/inter/ ([repo](https://github.com/rsms/inter)) | The default UI sans of the 2020s, with tabular figures and an optical-size display cut. | Use `font-feature-settings: "tnum"` for numbers in tables; Inter Display (opsz axis) for big headings. Pair with a serif (Source Serif 4, Newsreader) for character. Too common alone. | OFL |
| Geist and Geist Mono | https://vercel.com/font ([repo](https://github.com/vercel/geist-font)) | Vercel's Swiss-style sans with a matching mono. | Sans + mono from one family for technical pages (logs, numbers). | OFL |
| IBM Plex (Sans, Serif, Mono, Condensed) | https://www.ibm.com/plex/ ([repo](https://github.com/IBM/plex)) | One superfamily covering every role. | Plex Sans for UI, Plex Serif for long text, Plex Mono for code: harmony without effort. | OFL |
| Manrope | https://fonts.google.com/specimen/Manrope | Geometric-grotesk hybrid, open and modern. | Friendly product pages; pairs with a mono like JetBrains Mono. | OFL |
| Space Grotesk and Space Mono | https://fonts.google.com/specimen/Space+Grotesk | Grotesk derived from Space Mono, with quirky details. | Tech or science subjects with personality; pair with Space Mono for data. | OFL |
| Instrument Serif and Instrument Sans | https://fonts.google.com/specimen/Instrument+Serif | Condensed display serif with a matching sans. | Editorial headlines in Instrument Serif over Instrument Sans or Inter body. | OFL |
| Fraunces | https://fonts.google.com/specimen/Fraunces | "Old style soft" variable serif with optical size, softness and "wonk" axes. | Warm, expressive headlines; body in a plain sans (Inter, DM Sans). | OFL |
| JetBrains Mono | https://www.jetbrains.com/lp/mono/ ([repo](https://github.com/JetBrains/JetBrainsMono)) | Mono designed for reading code, tall x-height. | Code, commands and IDs; also tabular numbers in dashboards. | OFL |
| DM Sans | https://fonts.google.com/specimen/DM+Sans | Low-contrast geometric sans with an optical-size axis. | Clean body text that pairs with expressive serifs. | OFL |
| Source Serif 4 | https://fonts.google.com/specimen/Source+Serif+4 | Text serif with optical sizes from caption to display. | Long reports: comfortable at 17–19 px. | OFL |
| Newsreader | https://fonts.google.com/specimen/Newsreader | Serif designed for on-screen news reading, with optical sizes. | Article-like pages and release notes with a journalistic tone. | OFL |
| Literata | https://fonts.google.com/specimen/Literata | Book serif made for e-reading (Google Play Books). | Very long reading on phones. | OFL |
| Bricolage Grotesque | https://fonts.google.com/specimen/Bricolage+Grotesque | Variable grotesk with optical size and width, quirky at display sizes. | A memorable headline face; keep body in a calm sans. | OFL |
| Atkinson Hyperlegible Next | https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next | Designed by the Braille Institute for low-vision readers; glyphs hard to confuse. | Pages for broad or older audiences; codes people must read correctly. | OFL |
| Recursive | https://www.recursive.design/ ([repo](https://github.com/arrowtype/recursive)) | One variable font from sans to mono and from linear to casual. | A single file covering UI, code and playful headings. | OFL |
| Mona Sans and Hubot Sans | https://fonts.google.com/specimen/Mona+Sans ([repo](https://github.com/github/mona-sans)) | GitHub's variable grotesk with weight and width axes; Hubot is its techno sibling. | Width axis for big condensed headings without a second family. | OFL |
| Public Sans | https://fonts.google.com/specimen/Public+Sans ([repo](https://github.com/uswds/public-sans)) | Neutral sans made for the U.S. government. | Plain, trustworthy public-service tone. | OFL |
| Schibsted Grotesk | https://fonts.google.com/specimen/Schibsted+Grotesk | Newsroom grotesk from a media group. | Dense, news-like information pages. | OFL |
| Figtree | https://fonts.google.com/specimen/Figtree | Clean, friendly geometric sans. | Consumer pages; legible at small sizes. | OFL |
| Plus Jakarta Sans | https://fonts.google.com/specimen/Plus+Jakarta+Sans | Modern sans with slightly condensed forms. | Marketing-style release pages. | OFL |
| Onest | https://fonts.google.com/specimen/Onest | Sans with strong Cyrillic support. | Pages in Latin and Cyrillic. | OFL |
| EB Garamond | https://fonts.google.com/specimen/EB+Garamond | Revival of Claude Garamond's types. | Classic, literary tone; heritage or history subjects. | OFL |
| Playfair Display | https://fonts.google.com/specimen/Playfair+Display | High-contrast display serif. | Large titles only; overused, so make sure the subject wants it. | OFL |
| Satoshi (Fontshare) | https://www.fontshare.com/fonts/satoshi | Modernist geometric sans, popular in product design. | A fresher alternative to Inter for headings and UI. | ITF Free Font License |
| General Sans (Fontshare) | https://www.fontshare.com/fonts/general-sans | Neo-grotesk with a confident, contemporary feel. | Bold headlines with plain body. | ITF Free Font License |
| Modern Font Stacks | https://modernfontstacks.com/ | System font stacks grouped by style. | Zero-download type: pick a stack (humanist, geometric, old style, mono) that renders well on every OS. | Free (CC0) |

## Type, space, shadow and easing tools

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Utopia | https://utopia.fyi/ | Fluid type and space scales as `clamp()` values from two viewport sizes. | Generate 5–7 type steps that grow smoothly from 390 px to desktop; no breakpoints needed. | Free tool |
| Typescale | https://typescale.com/ | Live preview of modular type scales. | Pick a ratio (1.2 for dense UI, 1.333 for editorial). | Free tool |
| Modular Scale | https://www.modularscale.com/ | The original modular-scale calculator. | Harmonious sizes from one base and ratio. | Free tool |
| Shadow palette generator (Josh Comeau) | https://www.joshwcomeau.com/shadow-palette/ | Layered shadows that share one light source. | Elevation from several soft shadows tinted with the background hue. | Free tool |
| Smooth Shadows | https://smoothshadows.com/ | Generates layered, eased shadows. | A single realistic shadow for the one raised element. | Free tool |
| cubic-bezier.com | https://cubic-bezier.com/ | Visual editor for CSS easing curves. | Tune one ease-out curve and reuse it everywhere. | Free tool |
| easings.net | https://easings.net/ | Cheat sheet of common easing functions. | Choose ease-out for entering, ease-in for leaving. | Free reference |

## Colour palettes and tools

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Radix Colors | https://www.radix-ui.com/colors ([repo](https://github.com/radix-ui/colors)) | 30+ scales of 12 steps with a role per step and matching dark scales. | Steps 1–2 page, 3–5 component fills, 6–8 borders, 9–10 solid, 11–12 text. CDN: `@radix-ui/colors` CSS files. | MIT |
| Open Color | https://yeun.github.io/open-color/ ([repo](https://github.com/yeun/open-color)) | Balanced 13-hue, 10-step UI palette. | Quick, even scales as CSS variables. CDN: `open-color`. | MIT |
| Tailwind palette | https://tailwindcss.com/docs/colors | Widely known 11-step scales, defined in OKLCH since v4. | Borrow a hue's OKLCH steps as a starting point, then shift it toward your subject. | MIT |
| OKLCH picker | https://oklch.com/ ([repo](https://github.com/evilmartians/oklch-picker)) | Picker and converter for OKLCH, showing the displayable gamut. | Build scales by keeping chroma and hue, stepping lightness; the [Evil Martians essay](https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl) explains why. | Free tool (MIT) |
| Harmonizer | https://harmonizer.evilmartians.com/ ([repo](https://github.com/evilmartians/harmonizer)) | Generates palettes where every hue has the same contrast at the same step (OKLCH + APCA). | Status colours (green, amber, red) that read equally strong. | Free tool |
| Huetone | https://huetone.ardov.me/ ([repo](https://github.com/ardov/huetone)) | Palette editor in LCH with APCA and WCAG checks. | Tune a full palette by lightness, not by eye. | MIT |
| Leonardo (Adobe) | https://leonardocolor.io/ ([repo](https://github.com/adobe/leonardo)) | Generates colours from target contrast ratios. | Ask for "4.5:1 on this background" and get the colour. | Apache-2.0 |
| Accessible Palette | https://accessiblepalette.com/ | Builds scales with consistent contrast across hues. | Colour sets where step N always passes on white. | Free tool |
| Realtime Colors | https://www.realtimecolors.com/ | Preview a palette and font pair on a realistic page. | Test text, background, primary, secondary, accent together before building. | Free tool |
| Coolors | https://coolors.co/ | Fast palette generator and explorer. | Explore a mood, then rebuild the chosen hues as scales. | Free tier; account for more |
| UI Colors | https://uicolors.app/ | Turns one hex into a Tailwind-style 50–950 scale. | A full scale from a brand colour pulled from the subject. | Free tool |
| Colorbox (Lyft) | https://colorbox.io/ | Step-based scale generator with curves for hue, saturation, lightness. | Fine control over how a scale darkens. | Free tool |
| APCA contrast calculator | https://apcacontrast.com/ ([repo](https://github.com/Myndex/apca-w3)) | Perceptual contrast model proposed for WCAG 3. | Check thin or small text and dark mode, where WCAG 2 ratios mislead. Still meet WCAG 2 AA. | Free tool; APCA has its own licence |
| WebAIM contrast checker | https://webaim.org/resources/contrastchecker/ | The standard WCAG 2 contrast check. | Body text ≥ 4.5:1 (aim 7:1), large text and UI parts ≥ 3:1. | Free tool |
| Who Can Use | https://www.whocanuse.com/ | Shows which vision types can read a colour pair. | Explain contrast choices in human terms. | Free tool |
| Inclusive Colors | https://www.inclusivecolors.com/ | Builds accessible palettes and exports them. | Accessible palette with preview of pairings. | Free tool |
| ColorBrewer | https://colorbrewer2.org/ | The classic sequential, diverging and qualitative schemes for maps and charts. | Pick the scheme type by data type; colour-blind-safe filter. | Free; schemes Apache-2.0 |
| Paul Tol's colour schemes | https://sronpersonalpages.nl/~pault/ | Colour-blind-safe qualitative, diverging and sequential schemes with exact hex values. | The "bright" 7-colour scheme for categories; use schemes as given, never interpolate qualitative ones. | Free reference (technical note) |
| Viz Palette | https://projects.susielu.com/viz-palette | Tests a chart palette for colour-vision deficiencies and name conflicts. | Paste your series colours and fix the pairs that collide. | Free tool |
| chroma.js | https://gka.github.io/chroma.js/ ([repo](https://github.com/gka/chroma.js)) | Colour scales and conversions in JS. | Generate a data colour scale at runtime. CDN: **Yes**. | BSD-3-Clause (+ Apache-2.0 ColorBrewer data) |
| Culori | https://culorijs.org/ ([repo](https://github.com/danburzo/culori)) | Modern colour library: OKLCH, gamut mapping, interpolation. | Interpolate in OKLCH for even gradients. CDN: **esm.sh**. | MIT |
| Color.js | https://colorjs.io/ ([repo](https://github.com/color-js/color.js)) | By CSS Color spec editors; every CSS colour space. | Contrast and gamut checks in the browser. CDN: **esm.sh**. | MIT |

## Motion

Respect `prefers-reduced-motion`; animate `transform` and `opacity`; one purposeful motion beats many.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Motion | https://motion.dev/ ([repo](https://github.com/motiondivision/motion)) | Formerly Framer Motion; its vanilla `animate()` uses the Web Animations API with springs. | `animate(el, {…}, {type: "spring"})` and `inView()` for scroll reveals. CDN: **Yes** ([quick start](https://motion.dev/docs/quick-start), jsDelivr `+esm`). | MIT |
| GSAP | https://gsap.com/ ([licence](https://gsap.com/standard-license)) | The most capable timeline animation library; all plugins (ScrollTrigger, SplitText, MorphSVG…) free since 2025. | Sequenced timelines and scroll-scrubbed stories. CDN: **Yes** (`gsap`). | Free incl. commercial, but proprietary "no charge" licence (not open source); forbids building tools that compete with Webflow |
| anime.js | https://animejs.com/ ([repo](https://github.com/juliangarnier/anime)) | Light, expressive animation engine (v4: timelines, scroll, draggable). | Staggered entrances and SVG line drawing. CDN: **Yes**. | MIT |
| Lottie (lottie-web) | https://lottie.airbnb.tech/ ([repo](https://github.com/airbnb/lottie-web)) | Plays After Effects animations exported as JSON. | A real product animation instead of a GIF. CDN: **Yes**. | MIT |
| dotLottie web | https://github.com/LottieFiles/dotlottie-web | Faster `.lottie` player, with a `<dotlottie-wc>` element. | Compact, interactive Lottie playback. CDN: **Yes** (`@lottiefiles/dotlottie-wc`). | MIT |
| Rive | https://rive.app/ ([web runtime](https://rive.app/docs/runtimes/web/web-js)) | Interactive vector animations with state machines (used by Duolingo). | Animations that react to taps or values. CDN: **Yes** (`@rive-app/canvas`). | Runtime MIT; editor proprietary |
| View Transition API (MDN) | https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API | Native animated transitions between two DOM states. | Wrap a filter or tab change in `document.startViewTransition()` behind a feature check; name the element that should morph. | Web standard |
| Web Animations API (MDN) | https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API | `element.animate()` with no library. | Small, cancellable animations from JS without any dependency. | Web standard |
| CSS scroll-driven animations (MDN) | https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations | Animations tied to scroll position in pure CSS. | Progress bars and reveals with `animation-timeline`, inside `@supports`. | Web standard |
| AutoAnimate | https://auto-animate.formkit.com/ ([repo](https://github.com/formkit/auto-animate)) | One call animates items added, removed or reordered in a list. | `autoAnimate(list)` so filtering and sorting feel continuous. CDN: **esm.sh**/jsDelivr. | MIT |
| NumberFlow | https://number-flow.barvian.me/ ([vanilla](https://number-flow.barvian.me/vanilla)) | Animated, formatted number transitions; respects reduced motion by default. | `<number-flow>` for counters and KPIs that change. CDN: `import "https://esm.sh/number-flow"`. | MIT |
| canvas-confetti | https://www.kirilv.com/canvas-confetti/ ([repo](https://github.com/catdad/canvas-confetti)) | Tiny, performant confetti. | One burst when a real milestone is reached; use its `disableForReducedMotion` option. | ISC |
| Lenis | https://lenis.dev/ ([repo](https://github.com/darkroomengineering/lenis)) | Smooth-scroll library common on award sites. | Usually skip on weevils pages: replacing native scroll hurts phones and accessibility. | MIT |

## Data visualisation

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Observable Plot | https://observablehq.com/plot/ ([repo](https://github.com/observablehq/plot)) | Concise grammar of graphics from the D3 team; good defaults. | The fastest way to a clean, honest chart in a few lines. CDN: **Yes**: `import * as Plot from "https://cdn.jsdelivr.net/npm/@observablehq/plot@0.6/+esm"`. | ISC |
| D3 | https://d3js.org/ ([repo](https://github.com/d3/d3)) | The foundation for custom visualisation. | Scales, shapes and transitions for a chart no library offers. CDN: **Yes**. | ISC |
| Chart.js | https://www.chartjs.org/ ([repo](https://github.com/chartjs/Chart.js)) | Popular canvas charts, simple config, responsive. | Standard bar, line, doughnut charts quickly. CDN: **Yes** ([install](https://www.chartjs.org/docs/latest/getting-started/installation.html)). | MIT |
| Apache ECharts | https://echarts.apache.org/ ([repo](https://github.com/apache/echarts)) | Feature-rich: zoom, brush, maps, large data, touch. | Interactive dashboards with data zoom on phones. Heavy: load only what you need. CDN: **Yes**. | Apache-2.0 |
| uPlot | https://github.com/leeoniya/uPlot | Tiny, very fast time-series charts. | Thousands of points (metrics, logs over time) with almost no weight. CDN: **Yes**. | MIT |
| Vega-Lite | https://vega.github.io/vega-lite/ ([embed](https://github.com/vega/vega-embed)) | Declarative JSON chart grammar. | A chart as data (spec) an agent can write reliably. CDN: **Yes** ([usage](https://vega.github.io/vega-lite/usage/embed.html)). | BSD-3-Clause |
| Recharts | https://recharts.org/ ([repo](https://github.com/recharts/recharts)) | React charting on D3, widely used in dashboards. | Its composable chart anatomy (axis, tooltip, legend). CDN: **esm.sh** (+React). | MIT |
| visx | https://visx.airbnb.tech/ ([repo](https://github.com/airbnb/visx)) | Airbnb's low-level React visualisation primitives. | Building-block approach to custom charts. CDN: **esm.sh** (+React). | MIT |
| Frappe Charts | https://frappe.io/charts ([repo](https://github.com/frappe/charts)) | Small, dependency-free SVG charts, incl. a GitHub-style heatmap. | A contribution-style calendar heatmap for activity. CDN: **Yes**. | MIT |
| Plotly.js | https://plotly.com/javascript/ ([repo](https://github.com/plotly/plotly.js)) | Scientific charts: 3D, statistical, maps. | When the subject is scientific. Large bundle. CDN: **Yes**. | MIT |
| billboard.js | https://naver.github.io/billboard.js/ ([repo](https://github.com/naver/billboard.js)) | D3-based reusable charts (successor of C3). | Simple config charts with D3 underneath. CDN: **Yes**. | MIT |
| Nivo | https://nivo.rocks/ ([repo](https://github.com/plouc/nivo)) | React charts with rich types (calendar, sankey, chord). | Chart type ideas beyond bar and line. CDN: **esm.sh** (+React). | MIT |
| ApexCharts | https://apexcharts.com/ ([repo](https://github.com/apexcharts/apexcharts.js)) | Interactive SVG charts with polished defaults. | Check the licence before use. CDN: **Yes**. | Revenue-threshold licence: free under $2M, paid above; not open source |
| Highcharts | https://www.highcharts.com/ | Mature charts with excellent accessibility module. | Its accessibility features as a model (keyboard, sonification, descriptions). | Proprietary; free only for non-commercial use |
| Leaflet | https://leafletjs.com/ ([repo](https://github.com/Leaflet/Leaflet)) | Light, mobile-friendly maps. | A map of places mentioned on the page. Tiles need attribution; respect the [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/). CDN: **Yes**. | BSD-2-Clause |
| MapLibre GL JS | https://maplibre.org/ ([repo](https://github.com/maplibre/maplibre-gl-js)) | Open vector-tile maps with smooth zoom and styling. | Styled maps matching the page palette. Needs a tile source. CDN: **Yes**. | BSD-3-Clause |
| Mermaid | https://mermaid.js.org/ ([repo](https://github.com/mermaid-js/mermaid)) | Diagrams (flow, sequence, timeline, Gantt) from text. | A flow or architecture diagram written as text. CDN: **Yes** (ESM). | MIT |
| Rough.js | https://roughjs.com/ ([repo](https://github.com/rough-stuff/rough)) | Hand-drawn, sketchy graphics. | A sketched look for a proposal or early idea. CDN: **Yes**. | MIT |
| Tabulator | https://tabulator.info/ ([repo](https://github.com/tabulator-tables/tabulator)) | Interactive tables: sort, filter, group, edit, responsive collapse. | Large tables that collapse columns on phones. CDN: **Yes**. | MIT |
| Grid.js | https://gridjs.io/ ([repo](https://github.com/grid-js/gridjs)) | Lightweight table with search, sort, pagination. | Small searchable tables. CDN: **Yes**. | MIT |
| AG Grid Community | https://www.ag-grid.com/ | Most capable data grid; free community edition. | Spreadsheet-like data. Heavy; enterprise features paid. CDN: **Yes**. | MIT (community); Enterprise proprietary |

## Small interaction libraries

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Alpine.js | https://alpinejs.dev/ ([repo](https://github.com/alpinejs/alpine)) | Declarative behaviour in HTML attributes (`x-data`, `x-show`, `x-on`). | State for filters, tabs and toggles with no build. Avoid the [`$persist`](https://alpinejs.dev/plugins/persist) plugin (localStorage). CDN: **Yes**. | MIT |
| htmx | https://htmx.org/ ([repo](https://github.com/bigskysoftware/htmx)) | HTML attributes that swap server responses into the page. | Rarely useful here: weevils pages have no backend. | 0BSD |
| petite-vue | https://github.com/vuejs/petite-vue | 6 KB subset of Vue for sprinkling interactivity. | Vue-style templates in plain HTML. CDN: **Yes**. | MIT; little activity since 2024 |
| Preact + htm | https://preactjs.com/guide/v10/no-build-workflows/ ([htm](https://github.com/developit/htm)) | React-like components without a build, JSX replaced by tagged templates. | Component code for richer tools: `import { html, render } from "https://esm.sh/htm/preact/standalone"`. | MIT (Preact), Apache-2.0 (htm) |
| Lit | https://lit.dev/ ([repo](https://github.com/lit/lit)) | Small library for web components. | One custom element for a reusable widget. CDN: **esm.sh**/jsDelivr. | BSD-3-Clause |
| Vue (global build) | https://vuejs.org/guide/quick-start.html#using-vue-from-cdn | Full Vue from a CDN without tooling. | Larger tools with reactive state. CDN: **Yes**. | MIT |
| VanJS | https://vanjs.org/ ([repo](https://github.com/vanjs-org/van)) | Ultra-small reactive UI library in plain JS. | Reactive state in a single tiny file. CDN: **Yes**. | MIT |
| Stimulus | https://stimulus.hotwired.dev/ ([repo](https://github.com/hotwired/stimulus)) | Controllers attached to existing HTML. | Organise behaviour for server-rendered style pages. CDN: **Yes**. | MIT |
| Datastar | https://data-star.dev/ ([repo](https://github.com/starfederation/datastar)) | Signals and hypermedia in HTML attributes. | Client-side signals in attributes, like Alpine; its server streaming needs a backend. CDN: **Yes**. | MIT |

## Content helpers

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| `Intl` (MDN) | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl | Built-in formatting for numbers, dates, relative times, lists, plurals. | [`NumberFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat) (`notation: "compact"` → "12K"), [`RelativeTimeFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/RelativeTimeFormat) ("3 days ago") in the reader's language. No library needed. | Web standard |
| Native `<dialog>`, `popover`, `<details>` (MDN) | https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog | Modal, popover and disclosure built into HTML, accessible by default. | Use [`popover`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/popover) for menus and tips, [`<details>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/details) for "deep on demand". | Web standard |
| marked | https://marked.js.org/ ([repo](https://github.com/markedjs/marked)) | Fast Markdown to HTML. | Render Markdown notes inside the page. Sanitise the output. CDN: **Yes**. | MIT |
| markdown-it | https://github.com/markdown-it/markdown-it | Spec-compliant Markdown with plugins. | When you need footnotes, tables, anchors. CDN: **Yes**. | MIT |
| DOMPurify | https://github.com/cure53/DOMPurify | The standard HTML sanitiser. | Clean any HTML you inject (Markdown output, fetched text). CDN: **Yes**. | MPL-2.0 or Apache-2.0 |
| highlight.js | https://highlightjs.org/ ([repo](https://github.com/highlightjs/highlight.js)) | Code highlighting with auto-detection and many themes. | Readable code samples with one CDN theme. CDN: **Yes**. | BSD-3-Clause |
| Shiki | https://shiki.style/ ([repo](https://github.com/shikijs/shiki)) | VS Code-grade highlighting from TextMate grammars. | Exact editor colours for code-heavy pages. Heavier. CDN: **esm.sh**. | MIT |
| Prism | https://prismjs.com/ ([repo](https://github.com/PrismJS/prism)) | Light, extensible highlighter. | Small pages with a little code. CDN: **Yes**. | MIT |
| KaTeX | https://katex.org/ ([repo](https://github.com/KaTeX/KaTeX)) | Fast maths typesetting. | Formulas in an explainer. CDN: **Yes**. | MIT |
| Fuse.js | https://www.fusejs.io/ ([repo](https://github.com/krisk/Fuse)) | Fuzzy search in the browser. | Search-as-you-type over a list of items. CDN: **Yes**. | Apache-2.0 |
| SortableJS | https://sortablejs.github.io/Sortable/ ([repo](https://github.com/SortableJS/Sortable)) | Drag-and-drop reordering with touch support. | Let the reader rank or reorder items. CDN: **Yes**. | MIT |
| Embla Carousel | https://www.embla-carousel.com/ ([repo](https://github.com/davidjerleke/embla-carousel)) | Lightweight carousel with real swipe physics. | Swipeable galleries on phones. CDN: **Yes**. | MIT |
| Swiper | https://swiperjs.com/ ([repo](https://github.com/nolimits4web/swiper)) | Full-featured touch slider. | Rich galleries with effects (prefer CSS scroll-snap when enough). CDN: **Yes**. | MIT |
| PhotoSwipe | https://photoswipe.com/ ([repo](https://github.com/dimsemenov/PhotoSwipe)) | Lightbox with pinch-zoom and swipe. | Full-screen image viewing in a media library. CDN: **Yes** (ESM). | MIT |
| Day.js | https://day.js.org/ ([repo](https://github.com/iamkun/dayjs)) | 2 KB date library with Moment's API. | Date maths when `Intl` is not enough. CDN: **Yes**. | MIT |
| Tom Select | https://tom-select.js.org/ ([repo](https://github.com/orchidjs/tom-select)) | Searchable select and tag input. | Multi-select filters with search. CDN: **Yes**. | Apache-2.0 |
| flatpickr | https://flatpickr.js.org/ ([repo](https://github.com/flatpickr/flatpickr)) | Popular date picker. | Range pickers; try native `<input type="date">` first. CDN: **Yes**. | MIT; little activity since 2024 |
| node-qrcode | https://github.com/soldair/node-qrcode | QR codes in the browser (canvas or SVG). | A QR code to open a link on another device. CDN: **esm.sh** (no prebuilt browser file in 1.5). | MIT |
