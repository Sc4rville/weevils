# Templates and starter kits worth studying or adapting

Open this file when a page needs a proven skeleton: a dashboard shell, a report layout with side notes, a gallery with
a lightbox, a scrollytelling sequence, a slide-like page, a changelog. It lists free and open-source templates, block
collections and starters, with their licence, and says what to take from each for a weevils page (one file or folder,
no build step, CDN libraries allowed, phone first at 390 px). Most React or Next.js kits here are for studying
structure and spacing, not for pasting: a weevils page is plain HTML, CSS and JS. Never vendor a template's files into
weevils or a page wholesale; take the structure, rebuild it in the page's own system, and keep any licence notice the
licence requires. Licences were read from each project's licence file or licence page in December 2026.

Licence shorthand: MIT, Apache-2.0, BSD-3, ISC are permissive (keep the notice); MPL-2.0 is file-level copyleft;
GPL-3.0 is copyleft; CC BY 3.0 needs visible credit; "study only" means look, never copy.

## 1. No-build HTML templates and example pages

The closest match to a weevils page: one HTML file, a stylesheet, a little JS.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| HTML5 UP | https://html5up.net/ | 44 responsive one-folder HTML templates, no framework | Whole-page skeletons that run from a folder as is | CC BY 3.0 (credit required): https://html5up.net/license |
| HTML5 UP: Multiverse | https://html5up.net/multiverse | Full-bleed image grid with a lightbox | A media library that opens each piece large with next/previous | CC BY 3.0 |
| HTML5 UP: Lens | https://html5up.net/lens | Photo viewer with a thumbnail rail | Viewer layout for a render or photo set | CC BY 3.0 |
| HTML5 UP: Editorial | https://html5up.net/editorial | Long-form layout with a collapsible sidebar menu | Report with a section index on desktop that folds away on a phone | CC BY 3.0 |
| HTML5 UP: Dimension | https://html5up.net/dimension | One screen with panels that open over it | A compact "card that opens" page for a short brief | CC BY 3.0 |
| HTML5 UP: Story | https://html5up.net/story | One-page sequence of full-width "spotlights" alternating image and text | Release chapters: one big change per screen | CC BY 3.0 |
| HTML5 UP: Prologue | https://html5up.net/prologue | Single page with a fixed side nav tracking the scroll | Sticky chapter index that highlights where you are | CC BY 3.0 |
| Bootstrap examples | https://getbootstrap.com/docs/5.3/examples/ | Official example pages: dashboard, pricing, album, blog, checkout, cheatsheet, headers, footers | Clean, conventional skeletons to start from and then de-Bootstrap | MIT: https://getbootstrap.com/docs/5.3/about/license/ |
| Bootstrap: Dashboard | https://getbootstrap.com/docs/5.3/examples/dashboard/ | Sidebar, header, chart and data table in one HTML page | The minimal dashboard anatomy; replace the chart and table styling | MIT |
| Bootstrap: Pricing | https://getbootstrap.com/docs/5.3/examples/pricing/ | Three plan cards and a comparison table | Proposal page skeleton: options, then the axes they differ on | MIT |
| Bootstrap: Cheatsheet | https://getbootstrap.com/docs/5.3/examples/cheatsheet/ | Every component on one page with a sticky side index | Reference-page structure for a mini tool's help or a style sheet | MIT |
| Pico CSS examples | https://picocss.com/examples | Minimal semantic-HTML pages (classless and class-based) | Pages that look decent with almost no classes; good for a quick report | MIT (repo archived Oct 2026; still usable): https://github.com/picocss/examples |
| Tufte CSS | https://edwardtufte.github.io/tufte-css/ | Book-like article styling with side notes, margin figures and full-width figures | Reports where evidence sits beside the claim in the margin | MIT: https://github.com/edwardtufte/tufte-css |
| LaTeX.css | https://latex.vercel.app/ | Makes a web page read like a typeset paper: theorems, footnotes, table of contents | A formal audit or technical report look, when the subject wants it | MIT: https://github.com/vincentdoerig/latex-css |
| Open Props | https://open-props.style/ | CSS custom properties (sizes, easings, shadows, gradients) with live demos | Token naming and easing curves for a page's own system | MIT: https://github.com/argyleink/open-props |
| GUI Challenges | https://github.com/argyleink/gui-challenges | Accessible, responsive components built from scratch in plain HTML/CSS/JS (tabs, switches, sidenav, toasts) | How to build one control properly without a framework | Apache-2.0 |
| One Page Love: free templates | https://onepagelove.com/free-templates | Index of free one-page templates from many authors | Find a one-page skeleton fast | Licence differs per template: check each |
| CodePen Spark | https://codepen.io/spark | Weekly picks of community Pens plus the weekly challenge gallery (charts, forms, colour) | Small, isolated techniques (a chart, a toggle, a scroll effect) | Public Pens are MIT by default (CodePen docs); still rebuild, credit the author |

## 2. Tailwind template and block collections

A weevils page can load Tailwind from a CDN, but most pages are better with a small hand-written stylesheet. Use these
for layout and spacing ideas.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Tailwind Plus | https://tailwindcss.com/plus | Official paid templates and UI blocks by the Tailwind team; very high craft | Study the public previews for spacing and type scale | Paid licence; study only |
| Tailwind Plus "Commit" (live demo) | https://commit.tailwindui.com/ | The official changelog template: timeline of dated entries next to a fixed intro column | Release page anatomy: sticky product intro, dated entries with images | Paid template; study only |
| Cruip free templates | https://cruip.com/free-templates/ | Polished free landing pages and the Mosaic Lite dashboard (Next.js, React, Vue) | Landing-page rhythm and dashboard card hierarchy | GPL-3.0 per each README; no redistribution of the template itself |
| Cruip: Simple Light | https://github.com/cruip/tailwind-landing-page-template | Light landing page with hero, features, testimonials | Hero to features rhythm for a launch page | GPL-3.0 |
| Cruip: Open | https://github.com/cruip/open-react-template | Dark landing page | Dark launch page done without neon clichés | GPL-3.0 |
| HyperUI | https://www.hyperui.dev/ | Free Tailwind v4 components and sections, copy-paste HTML | Plain-HTML sections (stats, tables, banners) that need no JS framework | MIT: https://github.com/markmead/hyperui |
| Tailblocks | https://tailblocks.cc/ | 60+ Tailwind blocks in HTML: pricing, stats, timelines, galleries | Quick HTML structure for a stat row or timeline | MIT (unmaintained since 2023): https://github.com/mertJF/tailblocks |
| Flowbite blocks | https://flowbite.com/blocks/ | Tailwind sections: marketing, application UI, e-commerce | Application UI blocks (tables with filters, drawers) | Core library MIT; many blocks paid |
| Preline blocks | https://preline.co/blocks/ | Tailwind blocks and examples, free and premium | Marketing and app sections with dark mode | Dual MIT and Preline UI Fair Use License |

## 3. shadcn/ui blocks and community block sites

All React. Study for composition and density; rebuild the idea in plain HTML/CSS.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| shadcn/ui blocks | https://ui.shadcn.com/blocks | Official blocks: dashboards, sidebars, login, calendars | Calm neutral density; a sidebar that collapses on a phone | MIT |
| shadcn/ui dashboard example | https://ui.shadcn.com/examples/dashboard | Full dashboard page: KPI cards with trend, area chart, data table with tabs | The KPI row with delta and one chart above a sortable table | MIT |
| shadcn/ui charts | https://ui.shadcn.com/charts | Chart gallery (area, bar, line, pie, radar, radial) with tooltips | Chart framing: title, one-line takeaway, legend, quiet axes | MIT |
| Shadcnblocks | https://www.shadcnblocks.com/ | Large library of marketing and app blocks, free and premium | Section variety (pricing, changelog, feature grids) | Free blocks repo: MIT + Commons Clause (no resale); paid tiers commercial |
| Tailark | https://tailark.com/ | shadcn registry of marketing blocks in several styles | Hero, feature and pricing sections with restraint | Free blocks MIT (https://github.com/tailark/blocks); full access paid |
| Magic UI | https://magicui.design/ | Animated components (marquees, number tickers, bento, beams) | One animated detail, such as a number that counts to its value | MIT (https://github.com/magicuidesign/magicui); Pro paid |
| blocks.so | https://blocks.so/ | 60+ free shadcn blocks: forms, tables, stats, dialogs | App-style blocks for tools and lists | MIT (https://github.com/ephraimduncan/blocks) |
| Launch UI | https://www.launchuicomponents.com/ | Landing page kit with shadcn and Tailwind | Launch page sections | MIT (https://github.com/launch-ui/launch-ui) |
| Origin UI (now coss.com origin) | https://coss.com/origin | Hundreds of small, well-made inputs, sliders, tables, timelines | Fine detail on form controls for mini tools | MIT (https://github.com/origin-space/originui) |
| 21st.dev | https://21st.dev/ | Community registry of 12,000+ React components and templates | Search one pattern and compare many takes | Licence differs per component: check each |

## 4. Dashboards, admin shells and data apps

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Tremor Blocks | https://blocks.tremor.so/ | 300+ blocks now free: KPI cards (29), chart compositions, bar lists, status monitoring, tables, filter bars, empty states | KPI card with spark chart; "status monitoring" tracker bars for uptime | MIT: https://blocks.tremor.so/license |
| Tremor templates | https://blocks.tremor.so/templates | Free full templates: Dashboard, Insights, Overview, Planner (apps) and Solar (website), plus report pages | How a whole data app is laid out: filter bar, KPI row, detail tables | MIT (e.g. https://github.com/tremorlabs/template-dashboard) |
| Tremor dashboard (live demo) | https://dashboard.tremor.so/overview | Running demo of the open-source dashboard template | Spacing, chart colour restraint, table density | Apache-2.0: https://github.com/tremorlabs/template-dashboard-oss |
| TailAdmin (free) | https://github.com/TailAdmin/tailadmin-free-tailwind-dashboard-template | Tailwind admin dashboard with charts, tables, calendar | Admin shell; check the free scope against the paid demo | MIT |
| Tabler | https://tabler.io/admin-template | Large open-source HTML dashboard kit on Bootstrap: 100+ pages, dark mode, RTL; live demo at preview.tabler.io | Plain-HTML dashboard pages and data tables | MIT: https://github.com/tabler/tabler |
| AdminLTE | https://adminlte.io/ | Long-standing free Bootstrap admin template | Widely recognised admin patterns | MIT: https://github.com/ColorlibHQ/AdminLTE |
| Windmill Dashboard | https://windmillui.com/dashboard-html | Accessible, multi-theme Tailwind dashboard in HTML | Light/dark dashboard with good focus states | MIT (https://github.com/estevanmaito/windmill-dashboard) |
| Observable Framework examples | https://github.com/observablehq/framework/tree/main/examples | Static data apps: API report, dams dashboard, energy dashboard, Plot downloads | Report and dashboard structure built from real data snapshots | ISC: https://github.com/observablehq/framework |
| Evidence | https://evidence.dev/ | Reports written in Markdown + SQL that render charts and tables | Report rhythm: prose, then a chart, then a table, repeated | MIT: https://github.com/evidence-dev/evidence |
| Quarto dashboards | https://quarto.org/docs/dashboards/ | Dashboards from notebooks, exportable as self-contained HTML | Rows and columns of value boxes and charts | MIT (quarto-cli) |

## 5. Reports, essays and one-pagers

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Quarto gallery | https://quarto.org/docs/gallery/ | Articles, reports, books, dashboards and presentations made with Quarto | Report and article layouts with margin notes and cross-references | MIT |
| Closeread | https://closeread.dev/ | Scrollytelling for Quarto: sticky figures with text that scrolls past | Highlight parts of a figure as the reader scrolls | MIT: https://github.com/qmd-lab/closeread |
| Distill article template | https://distill.pub/guide/ | The template behind Distill's interactive research articles: figures in body, page or screen width, footnotes, citations | Column widths that let a figure break out of the text column | Apache-2.0: https://github.com/distillpub/template (Distill paused since 2021) |
| Idyll | https://idyll-lang.org/ | Markup language for interactive essays with variables bound to text | "Reactive document" idea: a number in the text changes with a slider | MIT (inactive since 2023) |
| The Pudding starter | https://github.com/the-pudding/starter | The Pudding's older starter for visual essays | Structure of a one-page data story | MIT |

## 6. Scrollytelling, timelines and slide-like pages

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Scrollama | https://github.com/russellsamora/scrollama | Tiny scrollytelling library on IntersectionObserver, from The Pudding | Trigger a step when a paragraph enters, with a sticky graphic; loads from a CDN | MIT |
| Introducing Scrollama | https://pudding.cool/process/introducing-scrollama/ | The Pudding's walkthrough of the sticky-graphic pattern | Why steps must be readable without the effect | Study only |
| The Pudding Svelte starter | https://github.com/the-pudding/svelte-starter | Current Pudding starter for stories (Svelte, build step) | Project layout of a professional data story | MIT |
| svelte-scroller | https://github.com/sveltejs/svelte-scroller | Small scroller component for sticky foreground/background stories | The two-layer scrolly model | Permissive (MIT-style licence) |
| Mapbox storytelling | https://github.com/mapbox/storytelling | One-config template: chapters fly a map from place to place | A place-based report: each chapter moves the map | BSD-3-Clause |
| TimelineJS | https://timeline.knightlab.com/ | Timelines from a spreadsheet, embeddable | Phase-by-phase plan or history with media per event | MPL-2.0: https://github.com/NUKnightLab/TimelineJS3 |
| StoryMapJS | https://storymap.knightlab.com/ | Slides tied to points on a map | Trip or site-visit reports | MPL-2.0 |
| JuxtaposeJS | https://juxtapose.knightlab.com/ | Before/after image comparison slider | Before/after on a release or redesign page | MPL-2.0 |
| reveal.js | https://revealjs.com/ | The HTML presentation framework: slides, fragments, speaker notes, PDF export | Slide-by-slide pacing for a briefing page; works from a CDN | MIT: https://github.com/hakimel/reveal.js |
| Shower | https://shwr.me/ | Minimal HTML slide engine, slides as plain HTML sections | Slides that are also a readable page | MIT |
| Slidev | https://sli.dev/ | Markdown slides for developers (build step) | Code-heavy talk layouts | MIT |
| Marp | https://marp.app/ | Markdown to slides (HTML, PDF) | Writing a deck as text first | MIT |

## 7. Changelog and release-notes templates and tools

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Keep a Changelog | https://keepachangelog.com/en/1.1.0/ | The common changelog format: Added, Changed, Deprecated, Removed, Fixed, Security, newest first | Group the long tail by kind; date every version; an "Unreleased" section | MIT: https://github.com/olivierlacan/keep-a-changelog |
| Magic UI changelog template | https://changelog-magicui.vercel.app/ | Minimal Next.js changelog: one MDX file per dated entry, timeline layout, dark mode | Timeline entry anatomy with a date rail | MIT per README (https://github.com/magicuidesign/changelog-template) |
| Track changelog template | https://allshadcn.com/templates/track-changelog-template-astro-nextjs/ | Free changelog landing page (Astro and Next.js versions) from shadcnblocks, for releases, fixes and improvements | Compare its entry layout with Commit and Magic UI's before choosing one | Listed as free; check the licence in its download |
| git-cliff | https://git-cliff.org/ | Generates changelogs from commits with templates | Raw material only: turn its output into benefits before publishing | MIT or Apache-2.0: https://github.com/orhun/git-cliff |
| release-please | https://github.com/googleapis/release-please | Release PRs and changelogs from conventional commits | Version and date discipline | Apache-2.0 |
| Changesets | https://github.com/changesets/changesets | Per-change notes written by humans, collected at release | The habit of writing the note when the change is made | MIT |

## 8. Framework starters and theme galleries (mostly for study)

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Astro themes (free) | https://astro.build/themes/?price=free | Official directory filtered to free themes: blogs, docs, portfolios, landing pages | Find a layout, then read its source for structure | Licence per theme |
| AstroPaper | https://github.com/satnaing/astro-paper | Minimal, accessible blog theme with light/dark | Readable article measure and accessible defaults | MIT |
| Astro Nano | https://github.com/markhorn-dev/astro-nano | Tiny, fast portfolio and blog | How little a page needs | MIT |
| Astro Cactus | https://github.com/chrismwilliams/astro-theme-cactus | Simple blog theme suited to changelogs and notes | Dated entry lists | MIT |
| Starlight | https://starlight.astro.build/ | Astro's documentation theme: sidebar, search, on-page table of contents | Long reference pages with "on this page" navigation | MIT: https://github.com/withastro/starlight |
| Astro examples | https://github.com/withastro/astro/tree/main/examples | Official minimal examples (blog, portfolio, with-markdown…) | Minimal starting structures | MIT |
| Next.js examples | https://github.com/vercel/next.js/tree/canary/examples | Hundreds of official examples | Pattern lookup, not page design | MIT |
| Vercel templates | https://vercel.com/templates | Gallery of deployable templates by framework and use case | Browse portfolio, blog and dashboard starters | Licence per template |
| Framer Marketplace templates | https://www.framer.com/marketplace/templates/ | Free and paid Framer site templates, often motion-heavy | Section pacing and motion ideas | Study only (Framer marketplace terms) |
| Webflow templates | https://webflow.com/templates | 7,000+ free and paid Webflow templates | Layout ideas across industries | Study only (Webflow template licence) |
| Figma Community website templates | https://www.figma.com/community/website-templates | 50,000+ community website designs | Visual direction before building | Licence shown per file |
