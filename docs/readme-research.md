# What the best README pages do (research, December 2026)

Read from the raw README.md of 14 projects on 2026-12-06: Ghostty, Zed, Bun, uv, Astro, tldraw, Excalidraw, ollama, shadcn/ui, Biome, Open WebUI, OpenCode, Aider, Cline. Lengths: 17 to 449 lines, median about 150.

1. **One sentence says what it is, right under the name.** uv: "An extremely fast Python package and project manager, written in Rust." OpenCode: "The open source AI coding agent." No paragraph before it.

2. **The hero image is proof or the product, not decoration.** uv shows a benchmark bar chart with a caption ("Installing Trio's dependencies with a warm cache"). OpenCode shows a screenshot of its terminal UI; Open WebUI a demo GIF; Aider an animated screencast SVG.

3. **Logo and hero follow the reader's theme with `<picture>`.** uv, tldraw, Excalidraw, Biome and OpenCode all use `<source media="(prefers-color-scheme: dark)">` with a light fallback `<img>`. None of the 14 uses `#gh-dark-mode-only`.

4. **Few badges, or none.** Ghostty, shadcn/ui, ollama and Cline have zero; Zed 2; uv, Bun, Astro and OpenCode 3. Open WebUI's 9 (stars, forks, watchers, repo size) is the outlier. Aider turns badges into proof: "Installs 6.8M", "Tokens/week 15B".

5. **A short centered link row under the tagline.** Ghostty: "About · Download · Documentation · Contributing · Developing". tldraw: "Docs · Examples · Starter kits".

6. **Install is one copy-paste line, near the top.** Astro: `npm create astro@latest`. uv and Bun: one `curl ... | sh` line, then the update command (`uv self update`, `bun upgrade`). OpenCode labels its curl line "# YOLO".

7. **Show the first minute after install.** uv prints a real terminal session with its output (`uv init`, `uv add ruff`, timings). ollama's "Get started" is one command, `ollama`, and what it asks you next. tldraw gives a 10-line React snippet.

8. **The README is a hub; the docs live on the website.** shadcn/ui is 17 lines, Zed 48; Ghostty's Download and Documentation sections are one line each ("See the documentation on the Ghostty website"). No README has a table of contents or a config reference.

9. **The "why" is plain, specific and honest.** Ghostty: other terminals "force you to choose between speed, features, or native UIs. Ghostty provides all three", then a roadmap table with status ("We haven't done any of this yet"). Biome: "More about Biome" with a link to its philosophy.

10. **A calm footer of trust notes, one or two lines each.** Open WebUI: "Report vulnerabilities privately through GitHub security advisories." tldraw: "We are not accepting contributions at this time." Zed: sponsorship gives "no perks or entitlements". uv adds a short FAQ ("Is uv ready for production?").

## What we take for weevils

- Open with the name, one sentence of essence, and a real phone screenshot of weevils in `<picture>` dark/light variants.
- Zero to three badges; a link row (Install · Docs · Contributing · Security) instead.
- One install line high up, then what you see in the first minute (the link on your phone, weevboss saying hello).
- A short, honest "why" in plain words, with what is not done yet said out loud, like Ghostty's roadmap.
- Keep it under about 150 lines: details go to docs, and the footer carries license, security contact and contributing in one line each.
