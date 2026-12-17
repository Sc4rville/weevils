# Component libraries and repos

Open this when a page needs a real component (tabs, a dialog, a bottom sheet, a data table, a media player, a
command menu) or a quick base stylesheet, and you want to know what you can load from a CDN in a single HTML file
and what is only worth reading for its pattern. The column "CDN in a plain page" is the one that matters: **Yes**
means a `<link>` or `<script>` from jsDelivr/unpkg/esm.sh works without a build; **esm.sh** means it loads as ES
modules through esm.sh or jsDelivr's `+esm` (React libraries also need React from esm.sh, which is heavy for one
page); **No** means copy the idea, not the code. Tufte CSS, shadcn blocks and other page templates are in `templates.md`. Remember the frame has no origin: anything that saves state in
`localStorage` (theme toggles, "remember me" in many examples) must be wrapped or removed. Pin versions in CDN URLs.
Licences and maintenance status checked on GitHub in December 2026.

## Drop-in stylesheets (no or few classes)

Good for a plain, readable document in one line; then restyle with your own tokens so it does not look stock.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Pico CSS | https://picocss.com/ ([repo](https://github.com/picocss/pico)) | The best-known classless framework: styles semantic HTML, light and dark. | Native elements (`<dialog>`, `<details>`, forms) styled well with no classes. CDN: **Yes** (`@picocss/pico@2`). | MIT. **Archived Oct 2026**: v2.1.1 is final, CDN stays up |
| Water.css | https://watercss.kognise.dev/ ([repo](https://github.com/kognise/water.css)) | Tiny classless sheet that follows the system light/dark setting. | Automatic dark mode with `prefers-color-scheme`. CDN: **Yes**. | MIT; stable, last change 2024 |
| Simple.css | https://simplecss.org/ ([repo](https://github.com/kevquirk/simple.css)) | Classless sheet tuned for articles and small sites. | A centred reading column with good type defaults for long reports. CDN: **Yes** (`simpledotcss`). | MIT |
| MVP.css | https://andybrewer.github.io/mvp/ ([repo](https://github.com/andybrewer/mvp)) | Classless, but semantic sections become cards and feature rows. | `<section>` + `<aside>` turning into a row of cards; a few CSS variables to theme. CDN: **Yes** (`mvp.css`). | MIT |
| new.css | https://newcss.net/ ([repo](https://github.com/xz/new.css)) | Very small classless sheet with a modern look. | A good-looking default in one line for an internal note. CDN: **Yes** (`@exampledev/new.css`). | MIT |
| Sakura | https://oxal.org/projects/sakura/ ([repo](https://github.com/oxalorg/sakura)) | Classless with several drop-in theme files. | Swapping a whole theme by swapping one file. CDN: **Yes** (`sakura.css`). | MIT |
| missing.css | https://missing.style/ ([repo](https://github.com/bigskysoftware/missing)) | Classless base plus components driven by ARIA roles (from the htmx authors). | Style by role (`role="tablist"`) so accessibility and look come together. CDN: **Yes**. | BSD-2-Clause |
| LaTeX.css | https://latex.vercel.app/ ([repo](https://github.com/vincentdoerig/latex-css)) | Makes HTML look like a LaTeX paper. | Abstract, numbered sections, theorem blocks for a technical write-up. CDN: **Yes** (`latex.css`). | MIT |
| Open Props | https://open-props.style/ ([repo](https://github.com/argyleink/open-props)) | Design tokens only, as CSS variables: sizes, easings, shadows, gradients. | Ready easings (`--ease-spring-3`…) and shadow scales; take the few you need. CDN: **Yes** (`open-props`). | MIT |
| 98.css | https://jdan.github.io/98.css/ ([repo](https://github.com/jdan/98.css)) | Windows 98 UI with semantic, accessible markup. | A look taken from the subject (a retro or nostalgia page). CDN: **Yes**. | MIT |
| NES.css | https://nostalgic-css.github.io/NES.css/ ([repo](https://github.com/nostalgic-css/NES.css)) | 8-bit pixel UI kit. | Pixel style when the subject is a game. CDN: **Yes**. | MIT; stable, last change 2024 |
| WebTUI | https://webtui.ironclad.sh/ ([repo](https://github.com/webtui/webtui)) | Terminal-style UI in CSS layers. | A terminal look for CLI or log subjects, kept readable. CDN: **Yes** (`@webtui/css`, pre-1.0). | MIT |

## CSS frameworks with components

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Bootstrap 5 | https://getbootstrap.com/ ([repo](https://github.com/twbs/bootstrap)) | The most battle-tested component JS (modal, collapse, offcanvas, tooltip). | Colour modes with `data-bs-theme`; offcanvas as a phone side panel. Restyle its variables or it looks generic. CDN: **Yes** (CSS + bundle JS). | MIT |
| Bulma | https://bulma.io/ ([repo](https://github.com/jgthms/bulma)) | CSS-only components; v1 themes through CSS variables. | Components without JS, themed by a few variables. CDN: **Yes**. | MIT |
| Pure.css | https://pure-css.github.io/ ([repo](https://github.com/pure-css/pure)) | Very small modules: grid, forms, buttons, tables. | A responsive grid and form styles in a few KB. CDN: **Yes** (`purecss`). | BSD |
| Yeti (Foundation) | https://foundationcss.com/ ([repo](https://github.com/foundation/yeti)) | Successor to Foundation for Sites, built on native features: `dialog`, popover, container queries, cascade layers, `light-dark()`. | Its native-first approach: let HTML do dialogs and popovers, CSS do theming. CDN: one stylesheet. | FSL-1.1-MIT (becomes MIT later); **alpha**, class names may change |
| Beer CSS | https://www.beercss.com/ ([repo](https://github.com/beercss/beercss)) | Material Design 3 in plain HTML classes. | Material 3 look and dynamic colour without a framework. CDN: **Yes** (`beercss`). | MIT |
| Franken UI | https://franken-ui.dev/ ([repo](https://github.com/franken-ui/ui)) | shadcn/ui-inspired look built on UIkit, HTML-first. | shadcn-style components in plain HTML. CDN: **Yes** (`franken-ui`). | MIT |
| GOV.UK Frontend | https://frontend.design-system.service.gov.uk/ ([repo](https://github.com/alphagov/govuk-frontend)) | The code behind the GOV.UK Design System. | The markup of its error summary, radios and step lists as an accessibility reference. CDN: precompiled files; jsDelivr mirrors npm (`govuk-frontend`). | MIT; GOV.UK fonts and crown only for government services |
| USWDS | https://designsystem.digital.gov/documentation/developers/ ([repo](https://github.com/uswds/uswds)) | Federal components with utility classes and tokens. | Token-based utilities; banner and alert patterns. CDN: jsDelivr (`@uswds/uswds`). | Public domain, with OFL/Apache parts |
| Primer CSS | https://primer.style/css/ ([repo](https://github.com/primer/css)) | GitHub's UI in CSS, with functional colour variables. | A GitHub-like look for a dev-facing page in one link. CDN: **Yes** (`@primer/css`). | MIT |

## Tailwind and kits built on it

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Tailwind CSS | https://tailwindcss.com/ ([repo](https://github.com/tailwindlabs/tailwindcss)) | The dominant utility CSS; its scales and palette are a shared vocabulary. | Its spacing and type scales and colour palette as tokens. CDN: [Play CDN](https://tailwindcss.com/docs/installation/play-cdn) `@tailwindcss/browser@4` compiles in the browser; Tailwind calls it development-only (weight, flash of unstyled content). | MIT |
| UnoCSS runtime | https://unocss.dev/integrations/runtime ([repo](https://github.com/unocss/unocss)) | On-demand utility engine that also runs in the browser. | Tailwind-like classes from a small runtime script. CDN: **Yes** (`@unocss/runtime`). | MIT |
| daisyUI 5 | https://daisyui.com/ ([repo](https://github.com/saadeghi/daisyui)) | Semantic class names (`btn`, `card`, `tabs`) on top of Tailwind, many themes as CSS variables. | Readable markup and theme switching by one attribute. CDN: **Yes**, [documented](https://daisyui.com/docs/cdn/): `daisyui@5` CSS + `@tailwindcss/browser@4`. | MIT |
| Flowbite | https://flowbite.com/ ([repo](https://github.com/themesberg/flowbite)) | Large Tailwind component set with data-attribute JS. | Behaviour wired by attributes (`data-modal-toggle`), no framework. CDN: **Yes** (`flowbite`). | MIT core; Pro blocks paid |
| Preline UI | https://preline.co/ ([repo](https://github.com/htmlstreamofficial/preline)) | Big Tailwind catalogue with plain-JS plugins. | App and marketing sections with ready behaviour. CDN: **Yes** (`preline`). | Dual MIT + Preline Fair Use License |
| Basecoat | https://basecoatui.com/ ([repo](https://github.com/hunvreus/basecoat)) | shadcn/ui's design in vanilla HTML, CSS and small JS: the best no-build route to that look. | shadcn tokens and components without React. CDN: **Yes**, [documented](https://basecoatui.com/installation): `basecoat.cdn.min.css` + `all.min.js`; icons and charts are separate. | MIT |
| HyperUI | https://www.hyperui.dev/ ([repo](https://github.com/markmead/hyperui)) | Free Tailwind HTML sections, checked for keyboard, RTL and dark mode. | Copy a section's structure, then restyle. CDN: copy HTML + Play CDN. | MIT |
| Pines UI | https://devdojo.com/pines ([repo](https://github.com/thedevdojo/pines)) | Interactive pieces in Alpine.js + Tailwind. | Tabs, modals, toasts, sliders with no build, behaviour inline. CDN: copy HTML + Alpine + Tailwind. | MIT |
| Penguin UI | https://www.penguinui.com/ | Tailwind + Alpine components, copy and paste. | Same idea as Pines: Alpine for state, Tailwind for style. CDN: copy HTML. | MIT |
| Tailwind Plus | https://tailwindcss.com/plus | Tailwind Labs' paid UI blocks and the `@tailwindplus/elements` custom elements. | Nothing to load: even the Elements package on jsDelivr needs a paid licence. | Proprietary: do not load or copy |

## Web components (load with a script tag)

Custom elements work in any page. Theme them through their CSS variables and `::part()`.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Web Awesome | https://webawesome.com/ ([repo](https://github.com/shoelace-style/webawesome)) | Successor to Shoelace by the Font Awesome team; the most complete free web-component kit. | Dialog, drawer, tabs, tooltip, rating, carousel with themes. CDN: **Yes**, [documented](https://webawesome.com/docs/): theme CSS + `webawesome.loader.js`; if that host is blocked, use jsDelivr's `dist-cdn`. | MIT (free set); Pro components and themes paid |
| Shoelace | https://shoelace.style/ ([repo](https://github.com/shoelace-style/shoelace)) | The Lit-based kit that proved CDN web components work. | Prefer Web Awesome for new pages. CDN: **Yes**. | MIT. **Archived May 2026** |
| Material Web | https://material-web.dev/ ([repo](https://github.com/material-components/material-web)) | Google's Material 3 web components (Lit). | Material 3 buttons, fields, chips; buildless use with an import map from a CDN. | Apache-2.0. **Maintenance mode** pending new maintainers |
| Carbon Web Components | https://www.carbondesignsystem.com/getting-started/developing/carbon-core/web-components ([repo](https://github.com/carbon-design-system/carbon)) | IBM Carbon as custom elements. | Carbon data tables and UI shell on a plain page. CDN: **Yes**, official CDN builds. | Apache-2.0 |
| Spectrum Web Components | https://opensource.adobe.com/spectrum-web-components/ ([repo](https://github.com/adobe/spectrum-web-components)) | Adobe Spectrum as custom elements (Lit). | Pro-tool controls (sliders, colour pickers). CDN: **esm.sh**. | Apache-2.0 |
| Fluent UI Web Components | https://learn.microsoft.com/en-us/fluent-ui/web-components/ ([repo](https://github.com/microsoft/fluentui)) | Microsoft Fluent 2 as custom elements. | Office-like controls. CDN: **esm.sh**. | MIT |
| Ionic | https://ionicframework.com/docs/intro/cdn ([repo](https://github.com/ionic-team/ionic-framework)) | Mobile-native components with iOS and Material modes. | Sheet modals, segmented controls, pull to refresh: phone patterns. CDN: **Yes**, [documented](https://ionicframework.com/docs/intro/cdn). | MIT |
| UI5 Web Components | https://ui5.github.io/webcomponents/ ([repo](https://github.com/UI5/webcomponents)) | SAP Fiori controls as custom elements. | Enterprise inputs: date range, multi-combobox. CDN: **esm.sh**. | Apache-2.0 |
| Lion | https://lion.js.org/ ([repo](https://github.com/ing-bank/lion)) | ING's unstyled, accessible web components. | Form fields with validation you style yourself. CDN: **esm.sh**. | MIT |
| Red Hat Design System | https://ux.redhat.com/ ([repo](https://github.com/RedHat-UX/red-hat-design-system)) | Lit elements with strong docs. | Card, tabs and accordion anatomy. CDN: Red Hat's CDN serves only redhat.com; jsDelivr is for development only. | MIT |
| GC Design System components | https://design-system.canada.ca/ ([repo](https://github.com/cds-snc/gcds-components)) | Canada's bilingual web components. | Components that handle English and French copy. CDN: **Yes** (jsDelivr). | MIT |
| Media Chrome | https://www.media-chrome.org/ ([repo](https://github.com/muxinc/media-chrome)) | Video and audio player controls as HTML elements. | A custom, accessible player for a media library or demo clip. CDN: **Yes** (jsDelivr `+esm`). | MIT |

## Headless behaviour libraries

Logic and accessibility without styles. Most are tied to a framework; read them for keyboard and focus behaviour.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| Radix Primitives | https://www.radix-ui.com/primitives ([repo](https://github.com/radix-ui/primitives)) | The reference anatomy for dialog, popover, tabs, slider, toast. | The parts and keyboard behaviour of each widget. CDN: **esm.sh** (+React). | MIT |
| React Aria | https://react-aria.adobe.com/ ([repo](https://github.com/adobe/react-spectrum)) | Adobe's hooks and components; best accessibility and internationalisation. | Press handling that works with touch, mouse and keyboard; locale-aware dates and numbers. CDN: **esm.sh** (+React). | Apache-2.0 |
| Ark UI | https://ark-ui.com/ ([repo](https://github.com/chakra-ui/ark)) | Headless components for React, Solid, Vue, Svelte, built on Zag. | Same widgets across frameworks. CDN: **esm.sh**. | MIT |
| Zag.js | https://zagjs.com/ ([repo](https://github.com/chakra-ui/zag)) | Widget logic as state machines, with a vanilla JS adapter. | The one headless library usable in a plain page (`@zag-js/vanilla`). CDN: **esm.sh**. | MIT |
| Headless UI | https://headlessui.com/ ([repo](https://github.com/tailwindlabs/headlessui)) | Tailwind Labs' unstyled React and Vue components. | Menu, listbox, combobox behaviour. CDN: **esm.sh** (+React/Vue). | MIT |
| Base UI | https://base-ui.com/ ([repo](https://github.com/mui/base-ui)) | Unstyled React components from the creators of Radix, Floating UI and MUI. | Modern anatomy for selects, menus, sliders. CDN: **esm.sh** (+React). | MIT |
| Ariakit | https://ariakit.com/ ([repo](https://github.com/ariakit/ariakit)) | Composite widgets done right (combobox, toolbar, roving focus). | Arrow-key navigation inside groups. CDN: **esm.sh** (+React). | MIT |
| Bits UI | https://bits-ui.com/ ([repo](https://github.com/huntabyte/bits-ui)) | Headless components for Svelte 5. | Same anatomy for Svelte. CDN: **No**. | MIT |
| Melt UI | https://melt-ui.com/ ([repo](https://github.com/melt-ui/melt-ui)) | Headless builders for Svelte. | Builder pattern: behaviour attached to any element. CDN: **No**. | MIT; quieter since 2025 |
| Reka UI | https://reka-ui.com/ ([repo](https://github.com/unovue/reka-ui)) | Vue headless components (formerly Radix Vue). | Radix anatomy for Vue. CDN: **esm.sh** (+Vue). | MIT |
| Kobalte | https://kobalte.dev/ ([repo](https://github.com/kobaltedev/kobalte)) | Headless components for Solid. | Same anatomy for Solid. CDN: **No**. | MIT |
| Floating UI | https://floating-ui.com/ ([repo](https://github.com/floating-ui/floating-ui)) | Positions tooltips and popovers so they flip and shift at screen edges. | Tooltips that stay on screen on a 390 px phone. CDN: **Yes** (`@floating-ui/dom`). | MIT |
| TanStack Table | https://tanstack.com/table ([repo](https://github.com/TanStack/table)) | Headless table logic: sort, filter, group, paginate. | A data model for sortable, filterable tables; `@tanstack/table-core` is framework-free. CDN: **esm.sh**. | MIT |

## Copy-paste React kits (borrow the pattern, not the code)

These ship source to copy into a React + Tailwind project. On a weevils page, rebuild the idea in HTML/CSS.

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| shadcn/ui | https://ui.shadcn.com/ ([repo](https://github.com/shadcn-ui/ui)) | The most copied component style of the 2020s; open code you own. | [Theming](https://ui.shadcn.com/docs/theming) with a handful of variables (background, foreground, primary, muted, accent, border, ring, radius); [blocks](https://ui.shadcn.com/blocks) for dashboard layouts. CDN: **No** (see Basecoat). | MIT |
| Park UI | https://github.com/chakra-ui/park-ui (site: park-ui.com) | Ark UI + Panda CSS + Radix Colors, styled. | Radix colour scales applied to real components. CDN: **No**. | MIT; pre-1.0 |
| coss ui (formerly Origin UI) | https://coss.com/ui ([repo](https://github.com/cosscom/ui)) | Cal.com's design system; includes the Origin UI collection. | Many input variants (with add-ons, OTP, steppers) as layout ideas. CDN: **No**. | MIT; Origin UI kept as a legacy snapshot |
| Magic UI | https://magicui.design/ ([repo](https://github.com/magicuidesign/magicui)) | Animated components (number ticker, marquee, bento grid). | One motion idea per page, such as a number that counts up to a real result. CDN: **No**. | MIT |
| Aceternity UI | https://ui.aceternity.com/ | Showy animated hero sections and cards. | Rarely: its effects are the generic "AI landing page" look weevils avoids. CDN: **No**. | Own licence: free tier allows commercial use, no redistribution; not MIT |
| Motion Primitives | https://motion-primitives.com/ ([repo](https://github.com/ibelick/motion-primitives)) | Small motion components: text effects, morphing dialog, animated tabs. | A card that morphs into its detail view. CDN: **No**. | MIT |
| Kokonut UI | https://kokonutui.com/ ([repo](https://github.com/kokonut-labs/kokonutui)) | Animated shadcn-style components. | Small motion details for buttons and cards. CDN: **No**. | MIT |
| Tailark | https://tailark.com/ ([repo](https://github.com/tailark/blocks)) | shadcn registry of marketing blocks. | Section structures for a release or proposal page. CDN: **No**. | Free blocks MIT; full access paid |
| Cult UI | https://www.cult-ui.com/ ([repo](https://github.com/nolly-studio/cult-ui)) | shadcn-compatible components and blocks with tactile, playful motion (kanban, folded card, globe). | One tactile detail, such as a card that folds open, rebuilt in CSS. CDN: **No**. | MIT |
| Animata | https://animata.design/ ([repo](https://github.com/codse/animata)) | Collection of interaction and animation snippets. | Micro-interactions to rebuild in CSS. CDN: **No**. | MIT |
| Untitled UI React | https://www.untitledui.com/react ([repo](https://github.com/untitleduico/react)) | Polished open-source app components from a popular Figma kit. | Calm neutral app UI: tables, metrics, settings. CDN: **No**. | MIT (components); Figma kit paid |
| Tremor | https://www.tremor.so/ ([repo](https://github.com/tremorlabs/tremor)) | Dashboard components: KPI cards, bar lists, trackers, charts. | KPI card with delta badge and sparkline; a tracker row of coloured bars for uptime or runs. CDN: **No**. | Apache-2.0 |
| cmdk | https://github.com/dip/cmdk | The command menu behind many ⌘K palettes. | Type-to-filter list for pages with many items. CDN: **No**. | MIT |
| Vaul | https://vaul.emilkowal.ski/ ([repo](https://github.com/emilkowalski/vaul)) | Drawer for React that feels like a native bottom sheet. | Bottom sheet with drag to dismiss for details on a phone. CDN: **No**. | MIT |
| Sonner | https://sonner.emilkowal.ski/ ([repo](https://github.com/emilkowalski/sonner)) | The most copied toast component. | Stacked toasts that expand on hover or tap; swipe to dismiss. CDN: **No**. | MIT |

## Full React kits (reference only)

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| MUI (Material UI) | https://mui.com/material-ui/ ([repo](https://github.com/mui/material-ui)) | The most used React kit. | Component API names and states as a checklist. CDN: **No**. | MIT |
| Mantine | https://mantine.dev/ ([repo](https://github.com/mantinedev/mantine)) | Very complete React kit with clear docs and hooks. | Its docs as a catalogue of what a component should handle. CDN: **No**. | MIT |
| Chakra UI | https://chakra-ui.com/ ([repo](https://github.com/chakra-ui/chakra-ui)) | Style-props React kit, now on Ark/Zag. | Semantic tokens in light and dark. CDN: **No**. | MIT |
| HeroUI (formerly NextUI) | https://heroui.com/ ([repo](https://github.com/heroui-inc/heroui)) | React kit on React Aria + Tailwind. | Soft, rounded component styling. CDN: **No**. | Apache-2.0 |
| Ant Design | https://ant.design/components/overview/ ([repo](https://github.com/ant-design/ant-design)) | Enterprise React kit with every data component. | Table, form and data-entry patterns. CDN: **No**. | MIT |

## Behaviour reference

| Name | Link | Why it is a reference | What to borrow for a weevils page | Licence / usage |
|---|---|---|---|---|
| WAI-ARIA Authoring Practices: patterns | https://www.w3.org/WAI/ARIA/apg/patterns/ | The W3C's keyboard and role spec for 30 widgets (accordion, tabs, dialog, listbox, slider, tree…). | Before building a widget by hand, follow its pattern's keyboard table. Prefer native HTML (`<details>`, `<dialog>`, `popover`) when it exists. | W3C document |
| Lit | https://lit.dev/ ([repo](https://github.com/lit/lit)) | The base of most kits above (Web Awesome, Material Web, Spectrum, Red Hat). | Write your own small custom element when a page needs one. CDN: **esm.sh**/jsDelivr. | BSD-3-Clause |
