# Design systems worth learning from

Open this when you need a proven answer to a design question before you invent one: how to build a colour scale
with reliable contrast, how to size type for a phone, how to word an error or a button, how to lay out a dashboard,
what a good empty state or chart looks like. Each entry says what that system does better than the others, so go
straight to the part that matches your problem. These are references to learn from, not looks to wear: a weevils
page takes its look from its subject. Most systems ship code for React or a build step; the docs are what you read.
Where a package works from a CDN, `components.md` says so. Links checked December 2026.

## Platform and big-company systems

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Material Design 3 (Google) | https://m3.material.io/ | The most complete public system: colour roles, type roles, motion tokens, layout. Material You won an iF Gold Award in 2022 ([report](https://9to5google.com/2022/05/18/material-you-on-android-12-awarded-prestigious-if-gold-design-award/)). | Colour *roles* (primary, on-primary, surface, surface-container…) instead of raw hex; tonal palettes built from one seed colour; the [colour roles page](https://m3.material.io/styles/color/roles) is a model for naming your 4–6 tokens. | Docs free to read; Material Web code Apache-2.0 |
| Material 3 motion | https://m3.material.io/styles/motion/overview | Clearest public spec of easing and duration tokens. | Use a short list of named durations and easings (short for small state changes, longer for large surfaces); emphasised easing for things entering the screen. | Docs |
| Apple Human Interface Guidelines | https://developer.apple.com/design/human-interface-guidelines/ | The reference for touch ergonomics, hierarchy and restraint on phones. | 44 pt minimum hit targets; Dynamic Type thinking (text that scales); [Typography](https://developer.apple.com/design/human-interface-guidelines/typography) and [Charts](https://developer.apple.com/design/human-interface-guidelines/charts) pages; `font-family: system-ui` gives SF on Apple devices without loading it. | Docs only; SF fonts may not be embedded on the web |
| Microsoft Fluent 2 | https://fluent2.microsoft.design/ | Best-documented token layering (global tokens, then alias tokens with meaning). | Two-layer tokens: raw values (`--blue-60`) feed semantic ones (`--color-brand-bg`); its [typography ramp](https://fluent2.microsoft.design/typography) and [motion](https://fluent2.microsoft.design/motion) pages. | Docs; code MIT |
| IBM Carbon | https://www.carbondesignsystem.com/ | Won a Red Dot award in 2022. The strongest public guidance on data visualisation and the grid. | The [2x Grid](https://www.carbondesignsystem.com/building-blocks/foundations/2x-grid/overview) (16 columns, 8 px mini unit); [data-viz chart choice and palettes](https://www.carbondesignsystem.com/building-blocks/data-visualization/overview) tested for colour blindness; [productive vs expressive motion](https://www.carbondesignsystem.com/building-blocks/foundations/motion/overview). | Apache-2.0 |
| IBM Design Language | https://www.ibm.com/design/language/ | The brand layer behind Carbon: IBM Plex, colour, motion, illustration. | How one type family (Plex) carries sans, serif and mono roles; [type basics](https://www.ibm.com/design/language/typography/type-basics/) on scale and line length. | Docs; Plex is OFL |
| Adobe Spectrum 2 | https://spectrum.adobe.com/ | Its colours are generated from target contrast ratios with Adobe Leonardo, so every token passes WCAG on its theme's backgrounds ([how they rebuilt it](https://adobe.design/ideas/reinventing-adobe-spectrum-s-colors)). | [Colour fundamentals](https://spectrum.adobe.com/page/color-fundamentals/): pick colours by contrast ratio, not by eye; [writing for readability](https://spectrum.adobe.com/page/writing-for-readability/): short sentences, left-aligned running text. | Docs; Spectrum Web Components Apache-2.0 |
| Atlassian Design System | https://atlassian.design/ | The most practical semantic tokens and writing guidance in a product system. | Token names that say intent (`color.background.danger`, `space.200`); the [8 px spacing scale](https://atlassian.design/foundations/spacing); [voice and tone](https://atlassian.design/foundations/content/voice-tone) and [writing guidelines](https://atlassian.design/content/writing-guidelines). | Docs; @atlaskit packages Apache-2.0 |
| Salesforce Lightning (SLDS 2) | https://www.lightningdesignsystem.com/ | Pioneered "styling hooks": theming a whole UI through CSS custom properties. | Expose a few CSS variables as the only knobs; offer comfy and compact density. | Docs; the SLDS 2 source repo is CC BY-NC 4.0, the old repo is archived |
| SAP Fiori | https://www.sap.com/design-system/fiori-design-web | Enterprise floorplans: list report, object page, overview page. | For dense business pages: a fixed header with key facts, then sections; filter bar above the list. | Docs; UI5 Web Components Apache-2.0 |
| AWS Cloudscape | https://cloudscape.design/ | Best public patterns for operational dashboards, empty states and loading. | [Content density modes](https://cloudscape.design/foundation/visual-foundation/content-density/); [data-vis colours](https://cloudscape.design/foundation/visual-foundation/data-vis-colors/) in a fixed categorical order; dashboard and empty-state [patterns](https://cloudscape.design/patterns/). | Apache-2.0 |

## Product and company systems

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Shopify Polaris | https://shopify.dev/docs/api/polaris | Long the benchmark for product content and voice ("actionable language"); now shipped as web components for Shopify apps. | Buttons as verb + noun ("Add product"), merchant-first plain words, one primary action per view. | Docs; the React library is archived (MIT, [archive](https://shopify.github.io/polaris-react-archive/)) |
| GitHub Primer | https://primer.style/ | Functional colour tokens and the best public *UI patterns* set. | [UI patterns](https://primer.style/product/ui-patterns/): empty states, loading, saving, degraded experiences, progressive disclosure, notification messaging; [accessibility](https://primer.style/accessibility/) guidance. | MIT |
| Vercel Geist | https://vercel.com/geist/introduction | Tight, high-contrast neutral system with a clear job per colour step. | [Colour scale](https://vercel.com/geist/colors): steps 100–300 backgrounds, 400–600 borders, 700–800 strong fills, 900–1000 text; Geist Sans and Mono pairing ([typography](https://vercel.com/geist/typography)). | Docs; Geist font OFL |
| Radix Themes | https://www.radix-ui.com/themes/docs/overview/getting-started | Best-defined colour scale roles, light and dark pairs that match. | The 12-step rule ([understanding the scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)): 1–2 page backgrounds, 3–5 component backgrounds, 6–8 borders, 9–10 solid, 11–12 text. | MIT |
| Linear | https://linear.app/now/how-we-redesigned-the-linear-ui | A widely admired product look, explained by its makers. | Generate a theme from 3 inputs (base, accent, contrast) in LCH so lightness is even; Inter Display for headings, Inter for text; see also its [brand page](https://linear.app/brand) and [Method](https://linear.app/method). | Docs only |
| Stripe Apps design | https://docs.stripe.com/stripe-apps/design | Stripe's public UI rules, in a compact form. | [Patterns](https://docs.stripe.com/stripe-apps/patterns) and [style and voice](https://docs.stripe.com/stripe-apps/style); with Stripe's [accessible colour systems](https://stripe.com/blog/accessible-color-systems) essay: colours five levels apart always pass for small text. | Docs only |
| Wise Design | https://wise.design/ | A 2023 rebrand built as a system: D&AD shortlist (branding design systems, 2024), Design Week award for writing (2023) ([case study](https://raggededge.com/work/wise)). | One bright brand green against deep green and neutrals ([colour](https://wise.design/foundations/colour)); heavy display type for short headlines ([typography](https://wise.design/foundations/typography)). | Docs only |
| Monzo tone of voice | https://monzo.com/tone-of-voice | Rare public voice guide from a bank, short and specific. | Lead with what matters to the reader; one joke at most; apologise once, only when at fault; say who does what. | Docs only |
| Duolingo design | https://blog.duolingo.com/hub/design/ | The reference for celebration, character and progress feedback. | Reward real progress visibly (streak, counters, a burst of motion), round friendly shapes, one loud colour. | Blog posts; brand assets proprietary |
| Spotify Encore | https://medium.com/spotify-design/reimagining-design-systems-at-spotify-2fe20fbb3552 | "A system of systems": shared foundation, then web, mobile and local layers. | Keep one small foundation (colour, type, space) and let each page add its local layer. | Article (spotify.design itself is gone) |
| Airbnb DLS | https://medium.com/airbnb-design/building-a-visual-language-behind-the-scenes-of-our-airbnb-design-system-224748775e4e | Historic (2016) account of building a design language from a mess of one-offs. | Treat components as words of a language: few, reusable, combined. | Article |
| Elastic EUI | https://eui.elastic.co/ | Built for data-heavy apps: data grids, filters, charts. | Dense tables with column controls; time pickers; badge and health colours. | Not OSI open source: SSPL / Elastic License 2.0 |
| Uber Base | https://base.uber.com/ | Mobility-scale system; Base Web is its open React kit. | Strong black-and-white baseline with colour reserved for meaning. | Docs; [Base Web](https://baseweb.design/) MIT |
| Pinterest Gestalt | https://gestalt.pinterest.systems/ | Accessibility built into every component page. | Write the accessibility notes for each interactive piece (label, focus, keyboard) before styling it. | Apache-2.0 |
| Kiwi.com Orbit | https://kiwicom.github.io/orbit/ | Travel-booking system with careful component docs (intro, example, usage, status). | Itinerary and timeline layouts; when-to-use / when-not on each component. | MIT (orbit.kiwi no longer resolves) |
| Ant Design | https://ant.design/ | Huge enterprise system with written design values. | [Proximity](https://ant.design/docs/spec/proximity) spacing (8/16/24 steps by relationship); [data display](https://ant.design/docs/spec/data-display) rules. | MIT |
| PatternFly (Red Hat) | https://www.patternfly.org/ | Open-source enterprise system with precise chart rules. | [Chart guidelines](https://www.patternfly.org/components/charts/overview/design-guidelines/): left-aligned title above, legends only with several series, ≤ 6 pie segments; [chart colours](https://www.patternfly.org/components/charts/colors-for-charts/design-guidelines/). | MIT |
| Red Hat Design System | https://ux.redhat.com/ | Web components (Lit) with public foundations. | [Foundations](https://ux.redhat.com/foundations/) for colour, spacing and type as tokens. | MIT |
| GitLab Pajamas | https://design.gitlab.com/ | Strong UI-text and data-viz sections for a dev tool. | [Data visualisation](https://design.gitlab.com/data-visualization/overview) rules for small dashboards. | MIT (gitlab-ui) |
| Workday Canvas | https://design.workday.com/ | HR and finance at scale; clear accessibility notes. | Form layouts with visible labels and help text. | Canvas Kit Apache-2.0 |
| Zendesk Garden | https://garden.zendesk.com/ | Support-tool system, calm and readable. | Quiet neutral palette where status colour carries the meaning. | Apache-2.0 |
| Morningstar | https://design.morningstar.com/ | Finance data at density, with a separate Data Visualization System next to its product and marketing systems. | Treat charts as their own small system (colours, chart types, annotation rules) shared by every page. | Docs only |
| J.P. Morgan Salt | https://www.saltdesignsystem.com/ | Explicit [density levels](https://www.saltdesignsystem.com/salt/foundations/density): high, medium and low for desktop, plus a mobile density. | Choose density per page: a trading-style table wants high, a phone page wants the mobile one. | Apache-2.0 |
| Sprout Social Seeds | https://seeds.sproutsocial.com/ | Concrete data-viz and writing rules from an analytics product. | [Charts](https://seeds.sproutsocial.com/patterns/charts/): sort bars high to low, one hue's shades for related series, never stretch axes; [writing](https://seeds.sproutsocial.com/writing/). | Docs only |
| SEEK Braid | https://seek-oss.github.io/braid-design-system/ | Layout through a few primitives (Stack, Columns, Inline, Tiles, Box). | Build every page from stack, columns and inline spacing instead of ad-hoc margins. | MIT |
| HPE Design System | https://design-system.hpe.design/ | Grommet-based system with good layout and template pages. | Page templates for dashboards and detail views. | Grommet Apache-2.0 |
| Siemens iX | https://ix.siemens.io/ | Industrial system for monitoring screens, light and dark. | Status colours and dense panels that stay readable in dark mode. | MIT |
| Porsche Design System | https://designsystem.porsche.com/ | Luxury-brand restraint in a web-component kit. | Large type, generous space, near-monochrome palette. | Code Apache-2.0; brand assets restricted |
| Orange Design System | https://system.design.orange.com/ | Telecom system; its app was reported as a 2023 Red Dot winner (UI/UX). | One brand colour on black and white, used with discipline. | Docs; Boosted (Bootstrap fork) MIT |
| Nord (Nordhealth) | https://nordhealth.design/ | Healthcare system built as web components, very well written docs. | Read its component docs for wording and states. | Package licence limits use to Nordhealth work: learn, don't load |
| The Washington Post (WPDS) | https://build.washingtonpost.com/ | A newsroom system: reading, headlines, bylines. | Article typography and story layouts. | Docs |
| BBC GEL | https://www.bbc.co.uk/gel | Global Experience Language: grids, icons, accessible patterns for huge audiences. | [Foundations](https://www.bbc.co.uk/gel/foundations) for responsive grids and readable type at every size. | Docs |
| Mozilla Protocol | https://protocol.mozilla.org/ | Marketing-site system for mozilla.org. | Its call-out, feature-card and split blocks as structures for explainer pages. | MPL-2.0 |
| Firefox Acorn | https://acorn.firefox.com/ | Firefox's product system, public. | Iconography and colour for a browser-scale product. | Docs |
| Auro (Alaska Airlines) | https://auro.alaskaair.com/ | Web components with clear per-component docs. | Framework-free components as an example of a CDN-friendly system. | Apache-2.0 |

## Public-sector systems (best for plain words and forms)

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| GOV.UK Design System | https://design-system.service.gov.uk/ | Widely cited as best in class for forms and plain language; GOV.UK won the Design Museum's Design of the Year 2013 ([GDS post](https://gds.blog.gov.uk/2013/04/17/gov-uk-wins-design-of-the-year-2013/)). | One thing per page ([question pages](https://design-system.service.gov.uk/patterns/question-pages/)); [error summary](https://design-system.service.gov.uk/components/error-summary/) plus inline errors; [check answers](https://design-system.service.gov.uk/patterns/check-answers/) before acting. | MIT code; content OGL v3 |
| GOV.UK Service Manual | https://www.gov.uk/service-manual | The method behind the system. | [Writing for user interfaces](https://www.gov.uk/service-manual/design/writing-for-user-interfaces) and [form structure](https://www.gov.uk/service-manual/design/form-structure). | OGL v3 |
| U.S. Web Design System | https://designsystem.digital.gov/ | Federal system with token-based spacing and Public Sans. | [Design tokens](https://designsystem.digital.gov/design-tokens/) where spacing is counted in units (1 unit = 8 px). | Public domain (with OFL/Apache parts) |
| NHS digital service manual | https://service-manual.nhs.uk/design-system | Designed for anxious, unwell readers. | Its [content guide](https://service-manual.nhs.uk/content): short sentences, the reader's words, the action first. | MIT code |
| GC Design System (Canada) | https://design-system.canada.ca/ | Bilingual (English and French) by design. | Components that hold longer French strings without breaking; language toggle. | MIT |
| NL Design System | https://nldesignsystem.nl/ | Shared components themed by many Dutch public bodies. | One component set, many brands: theme only through tokens. | EUPL-1.2 |
| CFPB Design System | https://cfpb.github.io/design-system/ | U.S. consumer-finance agency: money explained plainly. | Explaining numbers and choices to non-experts. | CC0 |

## Content and voice guides

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Mailchimp Content Style Guide | https://styleguide.mailchimp.com/ | The classic public voice guide; still the most quoted. | [Voice and tone](https://styleguide.mailchimp.com/voice-and-tone/): voice stays, tone shifts with the reader's mood; writing for accessibility and translation. | CC BY-NC 4.0 |
| GOV.UK A to Z style guide | https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/style-guides/a-to-z-style-guide/ | Word-by-word decisions for plain English. | Numbers as digits, sentence case, no "click here". | OGL v3 |
| Microsoft Writing Style Guide | https://learn.microsoft.com/en-us/style-guide/welcome/ | Product writing at scale, warm and crisp. | "Get to the point fast"; bias-free wording; UI text conventions. | Docs |
| Google developer documentation style guide | https://developers.google.com/style | Precise rules for technical explanations. | Explain a procedure in numbered steps, one action each. | CC BY 4.0 |
| Apple Style Guide | https://support.apple.com/guide/applestyleguide/welcome/web | Terminology and tone for consumer tech. | Naming of gestures and UI parts in help text. | Docs |

## Data-visualisation guidance inside design systems

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Carbon data visualisation | https://www.carbondesignsystem.com/building-blocks/data-visualization/overview | Most thorough DS chart guide: chart types, colour, dashboards. | Its categorical palettes used in a fixed order; chart type chosen by the question the chart answers. | Apache-2.0 |
| Cloudscape data visualisation | https://cloudscape.design/patterns/general/data-vis/ | Chart choice by objective, plus writing and accessibility rules for operational charts. | Never let a scale mislead (a y-axis not starting at zero exaggerates change); split a crowded chart into several small ones. | Apache-2.0 |
| PatternFly charts | https://www.patternfly.org/components/charts/overview/design-guidelines/ | Exact rules for axes, legends and chart choice. | Prefer bars over pies; 12 px axis text; legends only when needed. | MIT |
| Spectrum colour system | https://spectrum.adobe.com/page/color-system/ | Clear rules on when a chart needs a categorical palette. | Use the categorical palette only when labels cannot carry the meaning; never put two series colours of near-equal lightness side by side. | Docs |
| Primer data visualisation | https://primer.style/product/ui-patterns/data-visualization/ | Charts in a dev tool, with concrete accessibility rules. | Offer the chart's data as a table; never separate series by colour alone (vary stroke and marker, solid line first); axis labels that make sense on their own. | MIT |
| Material 2 data visualisation | https://m2.material.io/design/communication/data-visualization.html | Older but still one of the clearest chart-anatomy guides. | Chart anatomy, selection and in-chart labelling. | Docs (archived M2 site) |
| Apple HIG Charts | https://developer.apple.com/design/human-interface-guidelines/charts | Charts sized for phones and read aloud by screen readers. | One message per chart on a phone; give each chart a text summary for assistive tech. | Docs |

## Cross-system research

Indexes and galleries of design systems (Component Gallery, Design Systems Repo, Adele) are in `galleries-awards.md`.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Open UI | https://open-ui.org/ | W3C community group that compared components across many systems; its research led to native popover and customisable select. | Use the platform's names and anatomy for a component; check whether HTML already does it before building it. | W3C |
