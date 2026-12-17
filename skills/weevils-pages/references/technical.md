# Technical: where a page lives and what it may do

## The frame

A page is a folder (its `index.html` opens) or a single file, published where it is with `weevils page`. weevils
serves it at `/p/<kind>/<slug>` behind the person's login; inside the app it opens full width in a frame.

The page runs **sandboxed, without an origin of its own**. In practice:

- `localStorage`, `sessionStorage`, `indexedDB` and cookies throw or do nothing. Wrap them (the kit's `store` keeps
  state in memory when storage is refused). Never make the page depend on them.
- `navigator.clipboard` may be refused: fall back to a hidden textarea and `document.execCommand('copy')` (the
  kit's `copy()` does both).
- Links to other sites: `target="_blank" rel="noopener noreferrer"`. Popups, forms, downloads and modals are allowed;
  prefer in-page UI to `alert()`.
- No other weevils address answers the page: it cannot drive weevils. A page of the pages band may read
  `weevils.json` (below).
- Scripts, styles and fonts from public CDNs work (jsDelivr, unpkg, esm.sh, cdnjs, Google Fonts, Fontshare, Bunny
  Fonts). Anything the page loads from its own folder with CORS is served with `access-control-allow-origin: *`.

## Files and addresses

- Use relative paths for the page's own files (`style.css`, `media/shot.png`). An address from the root (`/x`) is
  mapped to the page's folder when that file exists there.
- A full path to a picture, video or sound on this machine (inside the projects or weevils' data) is signed and
  served as is: fine for media that lives elsewhere, but copying it into the page folder keeps the page whole.
- A Markdown file (`.md`) published or linked opens formatted. A single `.md` is a fine page for plain reading; for
  anything with interaction or a designed look, write HTML.
- Keep the folder lean: no `node_modules`, no build output you do not serve. Files over a few MB belong to media.

## The person's theme, and pages of the pages band

Every page gets `weevils.css` at its address: the colours of the person's current theme as CSS variables (`--ink`,
`--bg`, `--agent`, `--h24`, `--p0` … `--p15`, `--font`), light or dark like their app. Link it first
(`<link rel="stylesheet" href="weevils.css">`) and build on it: the page's ground, ink and type are theirs, its
accents and layout come from its subject. A Markdown page wears it by itself.

A page made from the pages band (its folder is `~/.local/share/weevils/made-pages/<slug>`, with its brief in
`CLAUDE.md` / `AGENTS.md`) reloads by itself when its files change, and also gets `weevils.json`: the person's
weevils data, read-only (`sessions`, `automations`, `requests`, `projects`, `theme`, `at`). Fetch it with a relative
address; for a live page, at most every 10 seconds.

## Publishing

```sh
weevils page <folder|file> "Title" --kind report|preview|opportunities|library|render [--parent <slug>]
weevils page list <items.json> "Title" [--kind opportunities]   # an actionable list built by weevils
weevils page library "Title" <folder>…                          # a media library that sorts itself
weevils page proposal <file.json|->                             # options to pick, drawn by the app as cards
weevils pages                                                   # what is published
weevils page <folder> "New title" --kind <kind> --slug <slug>   # rename, same address
```

`--parent <slug>` files the page under another (a sub-page); published again without it, it stays where it was.
A page links its sub-pages by their address (`/p/<kind>/<slug>`): they open in the same frame. A choice is a
`weevils page proposal`, never a form of yours, and never a gate: its recommended option goes ahead meanwhile.

Each prints a Markdown link: paste it as is. The same title and kind publish to the same address, so an update keeps
its link.

## Looking at it

- Before publishing: open `index.html` in a headless browser at 390 × 844 and 1440 × 900 (Playwright, or any
  screenshot tool available), fonts and CDN scripts load from `file://` too.
- After publishing: `weevils capture shot.png --open "#p=/p/<kind>/<slug>"` shows it as the person's phone does;
  add `--size 1440x900` for a wide screen.
- Look at the pictures yourself, then fix and look again. Two passes is normal; one is rarely enough.

## Performance budget

- HTML, CSS and JS together well under 300 KB; a library only when it does real work (a chart, a 3D view, a map).
- Images sized near their display size, lazy below the first screen; video with a poster and `preload="metadata"`.
- Two font families at most, two or three weights each.
