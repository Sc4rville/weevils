// The covers weevils draws for a post that came without a picture (server/cover-scenes.mjs): every spec draws, whatever
// it is; parameters are clamped; a count or a word is drawn only when the post states it; the fallback shows the
// subject alone. No browser here: a cover is an SVG string until server/cover.mjs photographs it.
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS, no types
import { SCENES, SCENE_NAMES, cleanSpec, coverSVG, fallbackSpec, groundSpec, hasTwin, palette, statesNumber } from './cover-scenes.mjs'

const post = (over: Record<string, unknown> = {}) => ({ id: 's:1', kind: 'session', tone: 'result', title: '', text: '', ...over })

describe('the catalogue', () => {
  it('holds the scenes a feed of agent work needs, each one described for the model', () => {
    expect(SCENE_NAMES.length).toBeGreaterThanOrEqual(24)
    for (const name of SCENE_NAMES) {
      expect(SCENES[name].about.length, name).toBeGreaterThan(20)
      expect(typeof SCENES[name].params, name).toBe('object')
    }
    for (const name of ['screen-detail', 'checks', 'mail-in', 'inbox-empty', 'question-door', 'files-in', 'link-jump', 'rename', 'build-once', 'machine', 'playing', 'light-dark', 'idea', 'audit', 'route', 'lock', 'clock', 'bars', 'document', 'magnifier', 'merge', 'parcel', 'speech', 'pause', 'sync', 'data-stack']) expect(SCENE_NAMES).toContain(name)
  })

  it('draws every scene, in both compositions, plain or not, by day and by night', () => {
    for (const name of SCENE_NAMES) for (const v of [0, 1]) for (const plain of [false, true]) for (const dark of [false, true]) {
      const svg = coverSVG({ scene: name, params: { plain }, hue: 50, v }, { dark })
      expect(svg.startsWith('<svg'), `${name} ${v}`).toBe(true)
      expect(svg, `${name} ${v} ${plain}`).not.toMatch(/NaN|undefined|Infinity/)
    }
  })

  it('gives a scene a second composition, so the same scene twice in a row is not the same card', () => {
    for (const name of SCENE_NAMES) expect(coverSVG({ scene: name, v: 0, hue: 50 }), name).not.toBe(coverSVG({ scene: name, v: 1, hue: 50 }))
  })

  it('stays in the weevils line: flat fills, square ends, no gradient, no shadow, no glow, no emoji', () => {
    for (const name of SCENE_NAMES) for (const v of [0, 1]) {
      const svg = coverSVG({ scene: name, v, hue: 230, params: { words: 'Night lens', total: 6, passed: 5, values: [1, 2, 3] } })
      expect(svg, name).not.toMatch(/Gradient|filter|shadow|blur|stroke-linecap="round"|rx=|\p{Extended_Pictographic}/u)
      expect(svg).toContain('stroke-linecap="square"')
    }
  })

  it('has a night twin for every scene but the one that holds day and night itself', () => {
    expect(hasTwin('checks')).toBe(true)
    expect(hasTwin('light-dark')).toBe(false)
    expect(coverSVG({ scene: 'light-dark', hue: 50 }, { dark: true })).toBe(coverSVG({ scene: 'light-dark', hue: 50 }))
    expect(coverSVG({ scene: 'checks', hue: 50 }, { dark: true })).not.toBe(coverSVG({ scene: 'checks', hue: 50 }))
  })

  it('paints in the post\'s hue, on paper or on the hue\'s own tint, the accent a step aside at most', () => {
    expect(palette(50).G).not.toBe(palette(50, { print: 'tint' }).G)
    expect(palette(50, { shift: 26 }).A).toContain(' 76)')
    expect(palette(50, { shift: 999 }).A).toContain(' 50)')
    expect(palette('agent').T).toContain(' 293)')
    expect(palette('nonsense').T).toContain(' 293)')
  })
})

describe('cleanSpec', () => {
  it('never throws and always gives a spec that draws, whatever comes in', () => {
    const junk: unknown[] = [null, undefined, 0, 'x', [], {}, { scene: 42 }, { scene: 'nope', params: 'x' }, { scene: 'checks', params: null }, { scene: 'bars', params: { values: 'many' } },
      { scene: 'rename', params: { words: { a: 1 } } }, { scene: 'checks', params: { total: Infinity, passed: NaN } }, { scene: '__proto__' }, { scene: 'constructor', params: { toString: 1 } }, { scene: 'files-in', params: { files: [1, null, 'zip'] } }]
    for (const j of junk) {
      const spec = cleanSpec(j)
      expect(SCENE_NAMES).toContain(spec.scene)
      expect(coverSVG(j)).toContain('</svg>')
    }
    expect(cleanSpec({ scene: 'nope' }).scene).toBe('subject')
  })

  it('clamps every parameter to what its scene can draw', () => {
    expect(cleanSpec({ scene: 'checks', params: { total: 99, passed: 500 } }).params).toMatchObject({ total: 8, passed: 8 })
    expect(cleanSpec({ scene: 'checks', params: { total: 6, passed: -3 } }).params).toMatchObject({ total: 6, passed: 0 })
    // How a run went, when the post gives no number: a result, never beside a count.
    expect(cleanSpec({ scene: 'checks', params: { result: 'passed' } }).params).toEqual({ result: 'passed', on: 'machines' })
    expect(cleanSpec({ scene: 'checks', params: { result: 'exploded' } }).params).toEqual({ on: 'machines' })
    expect(cleanSpec({ scene: 'checks', params: { total: 3, result: 'failed' } }).params).toEqual({ total: 3, on: 'machines' })
    // A total alone ticks nothing: no outcome is assumed.
    expect(coverSVG({ scene: 'checks', params: { total: 3 } })).not.toContain('M4 12.5l5 5L20 6.5')
    expect(coverSVG({ scene: 'checks', params: { total: 3, passed: 3 } })).toContain('M4 12.5l5 5L20 6.5')
    expect(coverSVG({ scene: 'checks', params: { result: 'passed' } })).not.toBe(coverSVG({ scene: 'checks', params: { result: 'failed' } }))
    expect(cleanSpec({ scene: 'mail-in', params: { count: 40 } }).params.count).toBe(3)
    expect(cleanSpec({ scene: 'route', params: { to: 12, from: 'moon' } }).params).toEqual({ to: 3, from: 'computer' })
    expect(cleanSpec({ scene: 'bars', params: { values: [1, 2, 3, 4, 5, 6, 7, 8, -4, 'x'], highlight: 40 } }).params).toEqual({ values: [1, 2, 3, 4, 5, 6], highlight: 5 })
    expect(cleanSpec({ scene: 'playing', params: { progress: 7 } }).params.progress).toBe(0.85)
    expect(cleanSpec({ scene: 'machine', params: { state: 'exploding' } }).params.state).toBe('waiting')
    // The one scene with words: three at most, no quotes of its own.
    expect(cleanSpec({ scene: 'rename', params: { words: '« one two three four five »' } }).params.words).toBe('one two three')
    expect(cleanSpec({ hue: 725, print: 'gold', shift: 3, v: 7 })).toMatchObject({ hue: 5, print: 'paper', shift: 0, v: 0 })
    expect(cleanSpec({ alt: `  a\n  b  ${'x'.repeat(400)}` }).alt.length).toBeLessThanOrEqual(200)
  })
})

describe('honesty: what the post does not say is not drawn', () => {
  it('knows when a post states a number, in digits or in words, in English or in French', () => {
    expect(statesNumber('five of six checks passed', 5)).toBe(true)
    expect(statesNumber('five of six checks passed', 6)).toBe(true)
    expect(statesNumber('five of six checks passed', 4)).toBe(false)
    expect(statesNumber('3 new inconsistencies', 3)).toBe(true)
    expect(statesNumber('13 new inconsistencies', 3)).toBe(false)
    expect(statesNumber('version 2.3 is out', 3)).toBe(false)
    expect(statesNumber('lancée deux fois', 2)).toBe(true)
    expect(statesNumber('it ran twice', 2)).toBe(true)
    expect(statesNumber('nothing is counted here', 1)).toBe(false)
    expect(statesNumber('', 0)).toBe(false)
  })

  it('keeps a count the post states and drops one it does not', () => {
    const said = 'I finished the hardening run: five of six checks passed, one failed.'
    expect(groundSpec({ scene: 'checks', params: { total: 6, passed: 5 } }, said).params).toMatchObject({ total: 6, passed: 5 })
    // An invented total: the scene draws itself without a count.
    expect(groundSpec({ scene: 'checks', params: { total: 8, passed: 7 } }, said).params.total).toBeUndefined()
    expect(groundSpec({ scene: 'mail-in', params: { count: 3 } }, '1 new lead worth a reply').params.count).toBe(1)
    expect(groundSpec({ scene: 'audit', params: { marks: 3, fixed: 2 } }, 'UX check: 3 new inconsistencies').params).toMatchObject({ marks: 3, fixed: 0 })
  })

  it('draws words only when the post holds them, letter for letter, in the post\'s own capitals', () => {
    const said = 'I renamed the little devil to « Obliterated » everywhere it appears.'
    expect(groundSpec({ scene: 'rename', params: { words: 'obliterated' } }, said).params.words).toBe('Obliterated')
    expect(groundSpec({ scene: 'rename', params: { words: 'Annihilated' } }, said)).toBeNull()
    expect(groundSpec({ scene: 'rename', params: {} }, said)).toBeNull()
  })

  it('refuses bars without the post\'s own figures, and an unknown scene', () => {
    expect(groundSpec({ scene: 'bars', params: { values: [16, 111] } }, 'All 16 mails were handled; 111 opportunities wait.').params.values).toEqual([16, 111])
    expect(groundSpec({ scene: 'bars', params: { values: [16, 90] } }, 'All 16 mails were handled.')).toBeNull()
    expect(groundSpec({ scene: 'hologram', params: {} }, 'x')).toBeNull()
    expect(groundSpec(null, 'x')).toBeNull()
  })
})

describe('the fallback: the subject only, with no model', () => {
  it('never throws, whatever the post', () => {
    for (const p of [null, undefined, 3, 'x', {}, { id: 7, title: {}, text: [] }, post({ title: '\u0000'.repeat(50) }), post({ title: 'x'.repeat(100_000) })]) {
      const spec = fallbackSpec(p as never, { hue: 50, print: 'paper' })
      expect(SCENE_NAMES).toContain(spec.scene)
      expect(coverSVG(spec)).toContain('</svg>')
    }
  })

  it('reads first what the item is: it was cut, it asks, it is a mail', () => {
    expect(fallbackSpec(post({ tone: 'alert', title: 'Trimming texts' }), {}).scene).toBe('pause')
    expect(fallbackSpec(post({ tone: 'question', title: 'Ship it?' }), {}).scene).toBe('question-door')
    expect(fallbackSpec(post({ kind: 'boss', tone: 'neutral', asks: true, title: '"Polish pass" is waiting for your OK' }), {}).scene).toBe('question-door')
    expect(fallbackSpec(post({ kind: 'mail', tone: 'neutral', title: 'Hello' }), {})).toMatchObject({ scene: 'mail-in', params: { plain: true } })
  })

  it('then names the subject from the post\'s own words, drawn plain: never an outcome', () => {
    const cases: [string, string][] = [
      ['I finished the hardening run: five of six checks passed', 'checks'],
      ['1 new lead worth a reply', 'mail-in'],
      ['I fixed the dead-looking links: tapping one now jumps to the answer', 'link-jump'],
      ['Episode 2 now plays normally, in sync with the subtitles', 'playing'],
      ['Tonight\'s top idea: a pop-up gift-wrapping table', 'idea'],
      ['I switched shop-app to a theme that follows your device', 'light-dark'],
      ['UX check, 14 Dec: 3 new inconsistencies in today\'s app', 'audit'],
      ['The agent laid out the monthly cost of a GPU machine', 'machine'],
      ['I renamed the little devil everywhere it appears', 'rename'],
    ]
    for (const [title, scene] of cases) {
      const spec = fallbackSpec(post({ title }), { hue: 50, print: 'paper' })
      expect(spec.scene, title).toBe(scene)
      expect(spec.params.plain, title).toBe(true)
      // No count, no words: the post was not read by anything that could vouch for them.
      for (const k of ['total', 'passed', 'count', 'marks', 'words']) if (k !== 'count' || scene !== 'mail-in') expect(spec.params[k] ?? (k === 'words' ? '' : undefined), `${title} ${k}`).toBeFalsy()
    }
  })

  it('lets the subject named first in the line win, and falls back to one plain object', () => {
    expect(fallbackSpec(post({ title: 'I checked the project and found nothing to add to its notes, since the only commit is a server note' }), {}).scene).toBe('document')
    const plain = fallbackSpec(post({ title: 'Zzz qqq', text: 'Www' }), {})
    expect(plain.scene).toBe('subject')
    expect(fallbackSpec(post({ kind: 'boss', title: 'Zzz qqq' }), {}).params.object).toBe('agent')
  })

  it('is the same picture for the same post, and carries the look it was given', () => {
    const a = fallbackSpec(post({ id: 's:9', title: 'A new report' }), { hue: 230, print: 'tint' })
    expect(fallbackSpec(post({ id: 's:9', title: 'A new report' }), { hue: 230, print: 'tint' })).toEqual(a)
    expect(a).toMatchObject({ hue: 230, print: 'tint' })
    expect(a.alt).toBe('A new report')
  })
})
