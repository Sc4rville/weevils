// Someone else's bubble is the mirror of yours in next (next.css): square corners, its left side fading into the page.
import fs from 'node:fs'
import { expect, it } from 'vitest'

const css = fs.readFileSync(new URL('../next/src/next.css', import.meta.url), 'utf8')
const PEER = ':is(.nx-thread, .nx-stage .session-page .session-thread) .msg.band.orch.peer'

it('paints an agent\'s bubble on the same fading layer as yours, mirrored, in its own tint', () => {
  const layer = [...css.matchAll(/([^{}]+)::before\s*\{([^{}]*)\}/g)].find((m) => m[1].includes('.nx-me') && m[1].includes(PEER))
  expect(layer?.[2]).toContain('linear-gradient(var(--fade-dir, to right)')
  expect(css).toMatch(new RegExp(`${PEER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{ --mine-bg: var\\(--orch-bg\\); --fade-dir: to left; \\}`))
  // The words start after the fade, as yours stop before it.
  expect(css).toContain(`${PEER} > .in { padding: 10px 16px 10px calc(var(--fade) + 6px); }`)
})
