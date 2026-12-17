# Principles library: the best written design knowledge

Open this when a page works but does not feel right yet, or when you are unsure about a craft decision: how long a
line should be, how fast an animation should run, how big a tap target must be, which chart fits, how to word a
heading, when to add interaction at all. Every entry is free to read online and comes with one to three rules
written in our own words, ready to apply to a single page seen on a 390 px phone first. Read the source when a
rule matters for the page in front of you. Links checked December 2026.

## Hierarchy, composition and density

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Refactoring UI: 7 practical tips for cheating at design | https://medium.com/refactoring-ui/7-practical-tips-for-cheating-at-design-40c736799886 | Free excerpt of the best-known design book for developers ([book](https://refactoringui.com/)). | Make hierarchy with weight and colour before size (two weights: 400–500 and 600–700). Separate groups with space, background tone or a shadow, not borders. On a coloured background, never use grey text: use white at lower opacity or a lighter shade of the background's hue. | Free article; book paid |
| Laws of UX | https://lawsofux.com/ | Psychology principles behind interfaces, one page each. | Fitts: put the main action large and within thumb reach. Hick: fewer choices make faster decisions, so show three filters, not twelve. Jakob: use patterns people already know (tabs look like tabs). | Free to read |
| NN/g: Proximity principle | https://www.nngroup.com/articles/gestalt-proximity/ | Clear explanation of the Gestalt law that does most layout work. | Items close together read as one group: space inside a group must be clearly smaller than space between groups. This replaces most divider lines. | Free article |
| Matthew Ström: UI density | https://mattstromawn.com/writing/ui-density/ | The sharpest essay on what "dense" really means. | Judge density as value delivered per time and space, not as tight spacing. Remove decoration, keep the grouping and white space that explain relationships. A fast page is a dense page. | Free essay |
| iA: Web design is 95% typography | https://ia.net/topics/the-web-is-all-about-typography-period | Classic argument that text is the interface. | Treat text as the interface: line spacing, word and letter spacing, white space and colour restraint do more than the choice of typeface. | Free essay |
| Bret Victor: Magic Ink | https://worrydream.com/MagicInk/ | The essay on information software: most software is for learning, not for manipulating. | Treat a report as graphic design first: the answer should be visible without touching anything. Infer context (who, when, what changed) to show the relevant slice. Add interaction only where the page cannot know what the reader wants. | Free essay |
| Frank Chimero: The web's grain | https://frankchimero.com/blog/2015/the-webs-grain/ | On designing with the web's material instead of against it. | Stack vertically and let the page flow; arrange content first and fit the container around it; accept that images grow taller and text shorter as the screen widens, and plan for it. | Free essay |

## Typography

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Butterick's Practical Typography | https://practicaltypography.com/ | The most practical typography book, free online ([key rules](https://practicaltypography.com/summary-of-key-rules.html), [ten minutes](https://practicaltypography.com/typography-in-ten-minutes.html)). | Body text 15–25 px on screens; lines of 45–90 characters; line height 120–145 % of the size. Curly quotes, one space after a full stop, no underlines except links. | Free to read (pay what you wish) |
| The Elements of Typographic Style Applied to the Web | http://webtypography.net/ | Bringhurst's rules translated to CSS. | Aim for about 66 characters per line; increase line height as lines get longer; use real dashes and quotes. | Free online |
| Every Layout: Axioms | https://every-layout.dev/rudiments/axioms/ | Turns line length into a global CSS rule. | Cap text with `max-inline-size: 60ch` (in `ch`, so it scales with font size), applied globally with exceptions for containers. | Free chapter; full book paid |
| Google Fonts Knowledge | https://fonts.google.com/knowledge | Free typography course by the Google Fonts team ([choosing type](https://fonts.google.com/knowledge/choosing_type), [using type](https://fonts.google.com/knowledge/using_type)). | Pick screen faces with a large x-height and open shapes for small sizes; pair by contrast (serif + sans) or by shared skeleton; one family with several weights is often enough. | Free to read |
| Utopia: designing with fluid type scales | https://utopia.fyi/blog/designing-with-fluid-type-scales | Method for type that scales smoothly between phone and desktop. | Define a type scale at 390 px and at desktop, then interpolate each step with `clamp()`: no breakpoints, consistent rhythm. | Free article and tool |
| Smashing: Modern fluid typography with clamp() | https://www.smashingmagazine.com/2022/01/modern-fluid-typography-css-clamp/ | Practical maths and accessibility traps of fluid type. | Mix `rem` with `vw` inside `clamp()` so text still grows when the reader zooms; keep all fluid steps in sync. | Free article |

## Layout and CSS craft

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Every Layout | https://every-layout.dev/ | Layout from a few intrinsic primitives (Stack, Box, Center, Cluster, Sidebar, Switcher, Grid…). | Build pages from composable primitives that respond to their content, not to device breakpoints. Space siblings with one rule on the parent (the Stack). | Some chapters free; book paid |
| Defensive CSS | https://defensivecss.dev/ | Ahmad Shadeed's catalogue of CSS that survives real content ([intro](https://ishadeed.com/article/defensive-css/)). | Assume text will be longer and images odd-sized: `min-width: 0` on flex children, `overflow-wrap: anywhere` on long strings, `object-fit` on images, no fixed heights. | Free |
| Ahmad Shadeed: Conditional CSS | https://ishadeed.com/article/conditional-css/ | How modern CSS adapts components to their content. | Use `:has()`, container queries and `flex-wrap` so a card changes layout when it has an image or room, without JS. | Free article |
| Smashing: Stop treating container queries like media queries | https://www.smashingmagazine.com/2026/09/stop-treating-css-container-queries-traditional-media-queries/ | Recent, practical guide to container queries. | Use container queries for components that appear in several widths; query `inline-size`, not `size`, or the layout can collapse. | Free article |
| Josh Comeau: A modern CSS reset | https://www.joshwcomeau.com/css/custom-css-reset/ | Each line of a reset explained. | Border-box sizing, no default margins, body line height about 1.5, images as blocks with `max-width: 100%`, form controls inherit fonts, balanced headings with `text-wrap`. | Free article |
| Piccalilli: A (more) modern CSS reset | https://piccalil.li/blog/a-more-modern-css-reset/ | Andy Bell's reset with reasons. | Line height 1.1 on headings and controls, 1.5 on body; `text-wrap: balance` on headings; `scroll-margin-block` on `:target` so anchored sections are not hidden; no text inflation on phones. | Free article |
| CUBE CSS | https://cube.fyi/ | A light methodology: Composition, Utility, Block, Exception. | Let layout (composition) and the cascade do most work; handle variations with data attributes (`[data-state="done"]`) instead of new classes. | Free |
| SmolCSS | https://smolcss.dev/ | Small modern CSS snippets for layout and components. | Responsive grid without media queries: `grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr))`. | Free |
| CSS-Tricks: Complete guide to CSS Grid | https://css-tricks.com/complete-guide-css-grid-layout/ | The reference sheet everyone keeps open ([Flexbox guide](https://css-tricks.com/snippets/css/a-guide-to-flexbox/)). | Use `gap` instead of margins between items; named grid areas make a phone-to-desktop rearrangement one block of CSS. | Free |
| web.dev: Learn Responsive Design | https://web.dev/learn/design/ | Free course by Jeremy Keith on responsive design. | Responsive images with `srcset` and `sizes`; macro layout with grid, micro layout with container queries; theming through `prefers-color-scheme`. | Free (CC BY 4.0) |
| web.dev: Learn CSS | https://web.dev/learn/css/ | Free, modern CSS course. | Logical properties (`margin-inline`, `padding-block`) so layouts survive other writing directions; understand cascade and specificity so overrides stay one line. | Free (CC BY 4.0) |
| Resilient Web Design | https://resilientwebdesign.com/ | Jeremy Keith's free book on progressive enhancement. | Make the core content work with plain HTML, then add CSS and JS as enhancements that can fail without breaking the page. | Free online book |

## Interaction and motion

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Rauno Freiberg: Invisible details of interaction design | https://rauno.me/craft/interaction-design | The best essay on why some interfaces feel right. | Respond to the finger at once and keep every animation interruptible. Commit destructive actions only when the gesture ends. Skip animation for actions used many times a day. | Free essay |
| Emil Kowalski: What makes a great animation | https://emilkowal.ski/ui/great-animations | Short, concrete rules from the author of Sonner and Vaul. | Keep UI animations under 300 ms; use ease-out for responsive motion; animate only to explain a change or keep spatial context. | Free article |
| Emil Kowalski: 7 practical animation tips | https://emilkowal.ski/ui/7-practical-animation-tips | Numbers you can copy. | Press feedback: scale buttons to 0.97 on `:active`. Never enter from `scale(0)`; start around 0.93–0.95. Set `transform-origin` to the trigger so popovers grow from where you tapped. | Free article |
| Emil Kowalski: You don't need animations | https://emilkowal.ski/ui/you-dont-need-animations | When to leave motion out. | If people see it many times a day, do not animate it; keyboard-triggered actions should be instant; delight animations only for rare moments. | Free article |
| Vercel Web Interface Guidelines | https://vercel.com/design/guidelines ([repo](https://github.com/vercel-labs/web-interface-guidelines)) | A checklist of interface details, written by Vercel's design engineers. | Inputs at least 16 px on phones (no iOS zoom); `tabular-nums` for numbers that compare; delay loaders 150–300 ms and keep them at least 300–500 ms to avoid flicker; non-breaking space between number and unit (`10 MB`). | Free; guidelines repo open |
| Material 3: Easing and duration | https://m3.material.io/styles/motion/easing-and-duration | Google's motion tokens with reasons. | Duration grows with the distance and size of what moves; use one emphasised curve for most transitions; keep a small, named set of durations. | Free to read |
| Apple HIG: Motion | https://developer.apple.com/design/human-interface-guidelines/motion | Apple's rules for purposeful motion. | Motion should communicate (status, feedback, where something came from), never decorate; offer a reduced-motion version for everything. | Free to read |
| Josh Comeau: Interactive guide to CSS transitions | https://www.joshwcomeau.com/animation/css-transitions/ | Transitions explained with live demos. | Ease-out for things arriving, ease-in for things leaving; animate `transform` and `opacity` for smooth frames. | Free article |
| Josh Comeau: Designing beautiful shadows | https://www.joshwcomeau.com/css/designing-shadows/ | How light and elevation work in CSS. | One consistent light source for every shadow; layer several soft shadows; tint shadows with the background hue instead of black. | Free article |
| NN/g: Response times, the 3 important limits | https://www.nngroup.com/articles/response-times-3-important-limits/ | Classic thresholds for perceived speed. | 0.1 s feels instant, 1 s keeps the flow, 10 s is the limit of attention: beyond 1 s show progress, beyond 10 s show how long. | Free article |
| NN/g: Animation duration | https://www.nngroup.com/articles/animation-duration/ | Research-based timing guidance. | Most UI animations belong between about 100 and 500 ms; small changes at the short end. | Free article |
| MDN: prefers-reduced-motion | https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion | The media query every animated page needs. | Replace movement with a fade or nothing when the reader asks for reduced motion; never hide content behind an animation. | Free (CC BY-SA) |

## Phones and touch

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Steven Hoober: How do users really hold mobile devices? | https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php | Field study of 1,300+ people using phones. | 49 % one-handed, 36 % cradled, 15 % two-handed: design for all three. Keep frequent actions in easy reach and risky ones away from accidental taps. | Free article |
| Luke Wroblewski: Designing for large screen smartphones | https://www.lukew.com/ff/1927/designing-for-large-screen-smartphones | Thumb-reach zones on big phones. | Move frequent actions to the bottom of the screen; a menu in the top corner strains the thumb on large phones. | Free article |
| NN/g: Touch target size | https://www.nngroup.com/articles/touch-target-size/ | Research on accurate tapping. | Targets at least 1 × 1 cm (about 44 px) with about 2 mm between them. | Free article |
| web.dev: Accessible tap targets | https://web.dev/articles/accessible-tap-targets | Google's guidance for touch targets. | Tap targets of about 48 px with space around them; a small icon can keep a large invisible hit area. | Free (CC BY 4.0) |

## Usability and words

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| NN/g: 10 usability heuristics | https://www.nngroup.com/articles/ten-usability-heuristics/ | The most cited checklist in UX. | Show system status at all times; recognition over recall (show options, don't make people remember); aesthetic and minimalist design: every extra element competes with the useful ones. | Free article |
| NN/g: Progressive disclosure | https://www.nngroup.com/articles/progressive-disclosure/ | The principle behind "deep on demand". | Show the few things most people need first; move the rest one tap away; more than two levels of disclosure loses people. | Free article |
| NN/g: How users read on the web | https://www.nngroup.com/articles/how-users-read-on-the-web/ | The study that found people scan rather than read. | Meaningful subheadings, highlighted keywords, one idea per paragraph, half the words you first wrote. | Free article |
| NN/g: F-shaped reading pattern | https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/ | Eye-tracking evidence of scanning. | Put the information-carrying words at the start of headings, list items and paragraphs. | Free article |
| NN/g: Inverted pyramid | https://www.nngroup.com/articles/inverted-pyramid/ | Journalism's structure applied to the web. | Conclusion first, then supporting detail, then background. A page's headline is its result. | Free article |
| NN/g: Empty states | https://www.nngroup.com/articles/empty-state-interface-design/ | How to design screens with nothing in them yet. | An empty state says what will appear here, why it is empty, and offers the action that fills it. | Free article |
| NN/g: Visibility of system status | https://www.nngroup.com/articles/visibility-system-status/ | The first heuristic, in depth. | Every action gets visible feedback quickly; say what is happening and what happened. | Free article |
| Calm Technology | https://calmtech.com/ | Principles for technology that respects attention. | Ask for as little attention as possible; inform without overwhelming; work at the edge of attention and come to the centre only when needed. | Free to read |

## Accessibility

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| WCAG 2.2 quick reference | https://www.w3.org/WAI/WCAG22/quickref/ | The official success criteria, filterable. | Text contrast 4.5:1 (3:1 for large text and UI parts); targets at least 24 × 24 px (2.5.8); focus never hidden behind sticky bars (2.4.11). | W3C |
| The A11Y Project checklist | https://www.a11yproject.com/checklist/ | WCAG turned into a practical checklist. | Visible labels (placeholders are not labels); headings in order; focus visible; no information by colour alone. | Free |
| Inclusive Components | https://inclusive-components.design/ | Heydon Pickering's deep dives on cards, tabs, toggles, tooltips, data tables, notifications. | Make a whole card clickable from its heading link (a stretched pseudo-element) rather than wrapping everything in a link; announce updates with a live region; prefer toggletips (on tap) to hover-only tooltips. | Free articles |
| MDN: prefers-color-scheme | https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-color-scheme | The media query for light and dark. | Define colours as variables once and swap them in dark mode; check contrast in both. | Free (CC BY-SA) |

## Data visualisation

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Edward Tufte | https://www.edwardtufte.com/ | The founder of modern information design (data-ink, chartjunk, small multiples). | Spend ink on data, not decoration; compare with small multiples that share scales; show the comparison the reader needs. | Free notebook pages; books paid |
| Tufte: Sparkline theory and practice | https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/ | The original definition of word-sized graphics. | Put sparklines inline with numbers and words; label the first and last values; mark the latest point with an accent colour; aim for slopes around 45°. | Free |
| FT Visual Vocabulary | https://github.com/Financial-Times/chart-doctor/tree/main/visual-vocabulary | The FT newsroom's chart-choice poster. | Choose the chart from the relationship you want to show: deviation, correlation, ranking, distribution, change over time, magnitude, part-to-whole, spatial, flow. | Free (see repo) |
| Datawrapper: choosing colours for data vis | https://www.datawrapper.de/blog/colors | Lisa Charlotte Muth's practical colour rules. | Grey for context, colour only for what matters; seven categories at most; light = low and dark = high in gradients; never a rainbow scale. | Free article |
| Datawrapper blog | https://www.datawrapper.de/blog | The best ongoing writing on everyday charts. | Title a chart with its takeaway; label lines directly instead of using a legend. | Free |
| Fundamentals of Data Visualization (Claus Wilke) | https://clauswilke.com/dataviz/ | Complete free book on figure design. | Proportional ink: shaded areas must match the values, so bars start at zero. Encode key differences twice (colour and shape). Larger axis labels than you think; no 3D. | Free online; CC BY-NC-ND 4.0 |
| The Economist: Mistakes, we've drawn a few | https://medium.economist.com/mistakes-weve-drawn-a-few-8cdd8a42d368 | A newsroom shows its own bad charts and fixes them. | Do not cherry-pick axis ranges to force a relationship; when a chart confuses, change its form or split it rather than annotate around it. | Free article |
| Chartability | https://chartability.fizz.studio/ | Testable accessibility heuristics for charts (POUR + CAF). | Run its shortlist: contrast of marks, not colour alone, keyboard access, a text or table alternative. | Free |
| Storytelling with Data blog | https://www.storytellingwithdata.com/blog | Cole Nussbaumer Knaflic's practical chart makeovers. | Declutter first; make everything grey, then colour only the series that tells the story; write the conclusion as the title. | Free |
| From Data to Viz | https://www.data-to-viz.com/ | Decision tree from data type to chart, with a caveats section. | Start from your data's shape (one number, a series, categories, a relation) and read the caveats before choosing a pie, spaghetti or radar chart. | Free |
| The Data Visualisation Catalogue | https://datavizcatalogue.com/ | Reference of chart types by function. | Look up how a less common chart (bullet, slope, marimekko) is read before using it. | Free |
| Stripe: Designing accessible colour systems | https://stripe.com/blog/accessible-color-systems | How Stripe rebuilt its palette in a perceptual colour space. | Build every hue on the same lightness curve so yellow and blue have the same contrast range; then a rule like "five steps apart passes for small text" holds everywhere. | Free article |

## Quality and craft

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Linear: Why is quality so rare? | https://linear.app/now/why-is-quality-so-rare | Linear's essay on craft as the input that creates quality. | Ask of every change "does this improve quality?", not only "does it ship faster?"; quality pulls people in without pushing. | Free essay |
| Karri Saarinen's 10 rules for crafting products | https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/ | Linear's co-founder on product craft. | Treat the spec as the baseline, not the finish line; develop and trust judgement instead of testing every detail. | Free article |
| Linear Method | https://linear.app/method | Short principles for building software with focus. | Scope down until the result is small and clear; launch and keep launching. | Free |
| Atomic Design (Brad Frost) | https://atomicdesign.bradfrost.com/ | The free book that named design-system thinking. | Build a page from a few small parts (atoms, molecules) reused consistently, not from one-off pieces. | Free online book |
