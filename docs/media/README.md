# README pictures

The pictures on the repository's front page and its social preview. They are the real app (weevils next, built from
this checkout) running on made-up data: a small online shop, `shop-app`, `newsletter`, `blog` and `budget-app`, on
three machines called `laptop`, `vps` and `studio`. No real install, person or project appears in them.

- `hero-*`: a laptop on For you, a phone on weevboss's thread.
- `say-*`, `team-*`, `foryou-*`: two phones each, for the three « What it feels like » blocks.
- `*-light` / `*-dark`: the app's light and dark themes, picked by the reader's GitHub theme (`<picture>`).
- `logo-dark.webp`: the official cutout, unfiltered, for the README header on a dark page (the light page uses
  `public/branding/weevboss.svg`).
- `social-preview.png`: 1280x640, uploaded by hand in the repository's Settings > Social preview (GitHub has no API
  for it).

Remake them all with `scripts/readme-media/make.sh` (the data is in `scripts/readme-media/demo.mjs`). Keep every
picture under 500 KB, and the data made-up: no real names, sessions, machines or projects.
