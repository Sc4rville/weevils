# Motion audit · 2026-12-17

The shared conversation layer from D-32 / D-40 is retained, including square bubbles, sending flight,
streamed words, queued messages, rolling activity and completion. No animation delays real content.

| Surface | Source | Finding / treatment |
| --- | --- | --- |
| Page and inline loading | `src/ui/loading.tsx`, `src/styles.css` | Rigid PNG hopping, rectangular shadow, rotating diamond. Replace with articulated solid SVG, grounded gait, plain status and square content scaffolding. |
| For you, requests, memory, keys, repositories, pages, conversations | `src/ui/{foryou,requests,memory,agent-keys,repos,pages,convs}.tsx`, `next/src/chat.tsx` | Share loading component; all inherit replacement. For you empty gets resting character, no invented feed content. |
| Sign-in / away / reconnect | `next/src/calm-screens.tsx` | Static logo, turning diamond. Resting character for full screens, quiet opacity cue for reconnect. |
| Empty chat / first launch | `next/src/chat.tsx`, `src/ui/setup.tsx` | First launch is the actual conversation. Empty chat gets grounded idle character; welcome and typing keep conversation timing. |
| Tour | `next/src/tour.tsx`, `next/src/next.css` | Short spring reveal retained; replace repeatedly painted outline-offset halo with opacity breathing. |
| Sending / thinking / queued / done | `src/ui/convo/{thread,presence,live}.tsx`, `{life,presence,composer}.css` | Already follows real state, pauses hidden, reduced motion. Preserve, including original logo in compact working marks. |
| Navigation / band expansion | `src/ui/{shell,bands}.tsx`, `next/src/main.tsx` | Existing short Motion transitions retained; no mascot on every tap. |
| Voice / For you waves | `src/ui/foryou.css`, `src/ui/foryou-top.css` | Real voice amplitude and opacity/transform loops retained. |
| Night ghosts / stars | `src/ui/night.tsx`, `src/ui/night.css` | Deliberate sleep world, reduced-motion already covered. Retain its identity. |
| Feedback / win / automation hello | `src/styles.css`, `next/src/next.css` | Existing brief state-driven feedback retained; never add a wait to success. |
| Theme busy hue / lab feedback | `next/src/{next,lab}.css`, `src/ui/worlds.css` | Keep theme identity; new character keeps violet branding, gently mixed with theme ink for three solid faces, with no animated filters or canvas. |

## Shared language

Small anticipation, alternating planted tripods, a weighted body, head follow-through and a quiet breathing rest.
The character lives on a shallow stage, above the content it is waiting for. No percentage or fake completion.
The same 220 ms ease-out entry as the conversation family, with a much slower idle. Only transforms and opacity
animate in the new states. Pause when off screen or hidden; reduced motion is a fully still composition.

## Verification

- 113 targeted tests pass (loading, thread never blank, conversation suite, For you peek, rare screens, tour stops and the loading contract).
- Chromium and WebKit: 390 × 844 and 1440 × 1000, 14 palettes each, no horizontal overflow.
- Both engines: reduced motion leaves no running animation in the loading composition.
- Before/after video uses the actual old and new shared loading components in an isolated phone-sized
  preview with the app styles; it is not a recording of a live network fetch or a physical iPhone.
- Physical Safari PWA, sustained device frame rate and the complete first-launch sign-in remain unverified (T-18).

The initial full `npm run check` completed: 5,768 passed, 28 failed, two unhandled API-mock errors.
Two loading failures (old catalog copy and the old shadow/hop contract) were corrected and pass in focused reruns.
The remaining failures involve automation/sidebar expectations, weevbook fixtures/runtime and talk timing;
the full suite has not been rerun after those loading corrections. Final lint and both app builds pass.
