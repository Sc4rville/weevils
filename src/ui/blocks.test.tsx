// @vitest-environment happy-dom
// Pictures inside weevboss's words (src/ui/blocks.tsx): a ```status, ```meter, ```timeline, ```compare or ```cards block
// is drawn by the app, in tone and weight; a block it cannot read stays the code it was.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
await import('./blocks')
const { Prose } = await import('./bits')
const { setLang } = await import('../i18n')

let root: Root, box: HTMLDivElement
beforeEach(() => {
  setLang('en')
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
})
afterEach(() => {
  act(() => root.unmount())
  box.remove()
})
const draw = (text: string) => act(() => root.render(<Prose text={text} />))

it('a status block: one row per thing, its mark and where it stands', () => {
  draw('Mac: **almost**.\n\n```status\n✓ Apple Silicon | passes | tonight\n! Intel | ~1 h\n· Real Mac | not tried\n```')
  const rows = [...box.querySelectorAll('.vb-status .vb-row')]
  expect(rows.map((r) => r.className.trim())).toEqual(['vb-row ok', 'vb-row warn', 'vb-row todo'])
  expect(rows[0].querySelector('.vb-label')?.textContent).toBe('Apple Silicon')
  expect(rows[0].querySelector('.vb-note')?.textContent).toBe('tonight')
  expect(box.querySelector('pre')).toBeNull()
})

it('a meter fills from its value; a timeline opens on the step happening now; a compare says before and after', () => {
  draw('```meter\nWeekly quota | 79 %\nReset | Fri 17:00\n```')
  const gauges = [...box.querySelectorAll<HTMLElement>('.vb-gauge')]
  expect(gauges[0].style.getPropertyValue('--v')).toBe('0.79')
  expect(gauges[1].querySelector('.vb-bar')).toBeNull()
  draw('```timeline\n7 Dec | shipped\n▸ today | broken\n· next | fixed\n```')
  expect([...box.querySelectorAll('.vb-step')].map((s) => s.className)).toEqual(['vb-step ok', 'vb-step now', 'vb-step todo'])
  draw('```compare\nmessages | 2 | 1\nwords | 75 | 30\n```')
  expect([...box.querySelectorAll('.vb-side')].map((s) => s.textContent)).toEqual(['Before', 'After'])
  expect([...box.querySelectorAll('.vb-diff .after')].map((s) => s.textContent)).toEqual(['1', '30'])
})

it('cards are links drawn as the thing; lines it cannot read stay code', () => {
  draw('```cards\n[The weevboss research](/#s=1a2b3c4d) | running\n```')
  const card = box.querySelector('.vb-card')!
  expect(card.querySelector('a')?.getAttribute('href')).toBe('/#s=1a2b3c4d')
  expect(card.textContent).toContain('running')
  draw('```cards\njust words\n```')
  expect(box.querySelector('.vb-card')).toBeNull()
  expect(box.querySelector('pre')?.textContent).toBe('just words')
})
