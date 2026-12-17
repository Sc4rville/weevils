# Motion audit · 2026-12-17

## What moves and why

| Surface | Source | Findings and changes |
| --- | --- | --- |
| Full page and inline waits | `src/ui/loading.tsx`, `src/styles.css`, `src/i18n/loading.ts` | A jumping cutout, bar and spinner became a six-second scene. Only the screen reader names the request and announces a long wait. The byline, headline and excerpt settle in once. Compact waits omit the placeholders. |
| Mascot | `src/ui/weevil.tsx`, `src/ui/weevil.css` | 17 Dec: the invented beetle and its orchard scene are gone; the character is the official mark itself (the isometric weevil of `public/branding/weevboss-cutout.png`), rebuilt as flat faces from a voxel model fitted to that bitmap (about 4 % of its pixels differ, mostly foot widths), so its body, head, snout and legs can move. Walking: feet slide back while they carry, lift and swing forward, the body rides two bumps a stride, the head follows a beat late. Resting: a slow breath, now and then a look up, a double sniff, a foot tap. Nothing around it: no scene, no shadow, no caption. Logo tones on the light themes, the theme's `--logo-filter` elsewhere, as the header's mark. |
| For you | `src/ui/foryou.tsx`, `src/ui/foryou-older.ts`, `next/src/fy-side.test.tsx` | A late first batch previously expanded from zero height. It now takes its final space immediately with a short stagger. The page waits for visible history before showing the resting scene. |
| Requests, memory, keys, repositories and conversations | `src/ui/{requests,memory,agent-keys,repos,pages,convs,threads,project-screen,softwares}.tsx`, `next/src/{factory,chat}.tsx` | The shared wait covers these pages and the machine conversation. Compact activity stars retain the meaning of active work. |
| First connection, retry and empty chat | `src/App.tsx`, `src/ui/{login,bands,setup}.tsx`, `next/src/{main,calm-screens,chat}.tsx` | Both apps share the opening scene. The character rests during sign-in and walks during submission and the first welcome. Reconnection keeps the current screen visible. |
| Tour and lab | `next/src/{tour.tsx,next.css,lab.css}` | A separate edge breathes around a steady tour veil. The busy switch ring uses scale and opacity. |
| Tab transitions | `next/src/main.tsx` | A short directional move replaces full-screen travel between weevboss and For you. Side drawer, stack and drag gestures keep their direct manipulation. |
| Sending, writing, queue, done | `src/ui/convo/{thread,presence,live}.tsx`, `src/ui/convo/{life,presence,composer}.css`, `next/src/dispatch.ts` | Retain D-32 and D-40, including square bubbles, sending flight, rolling words and real dispatch. Large screens use the same arrival curve. |
| Voice, activity and feedback | `src/ui/{voice,bits}.tsx`, `src/styles.css`, `src/ui/{foryou,foryou-top}.css`, `next/src/next.css` | weevboss at work (presence line, peek row) is the same live mark, walking, resting while its reply is written; the bitmap's wobble is gone. Machine and request marks breathe. Voice state colours, playback waves, real levels and completion feedback keep their meanings. |
| Night mode | `src/ui/night.css` | The moving light under each ghost now translates in a clipped track. The trail rests with reduced motion. |

## Wordless states

- `src/ui/loading.tsx` supplies the walking, resting and miniature scenes. `src/ui/weevil.css` clips the
  accessible status without hiding it from assistive technology. A long request changes only that status.
- `src/ui/{foryou,foryou-top,foryou-localization,ask,away,bring,sync-pick,setup,calm-boundary,version}.tsx`
  and `next/src/{calm-screens,factory,own}.tsx` use the miniature on narrow rows, including first-copy
  progress and reconnection. A retry or a decision that needs a tap stays available.
- `src/ui/{auto-page,h24,think,codeview,infra}.tsx` and the page lists above use the resting pose for
  empty results. Form labels, content, failure explanations and recovery controls remain visible.

The character is the official mark in solid SVG faces. Each animation changes only transforms or opacity. No frame loop runs
in React. An offscreen or hidden character pauses, reduced motion leaves a still illustration, and a response can
replace it at any point in the phrase. The real status remains separate from the decorative SVG.

## Evidence

- Chromium and WebKit checked the loading component at 320, 390 and 1440 px across all 39 built-in palette variants.
  Both engines reported no running animation with reduced motion. Sign-in, away and empty scenes fit at 320 px.
- The full next app in both engines at 390 and 1400 px replaced the scene with a post when the intercepted request
  resolved. The six-second comparison uses the original and updated apps in matching 390 × 844 Chromium viewports
  with the feed request held open. The API responses were fixtures.
- Focused tests cover first launch, loading, feed, conversation and night states. The initial full suite had failures
  in automation, sidebar, composer, weevbook and timing checks. This pass also supplied the missing history mock
  in the For you side-pane tests. The full suite was not rerun on this revision.
- Physical iPhone Safari PWA frame rate and an actual first-launch account connection remain unverified (T-18).
