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
    for (const name of ['blocked', 'online', 'cleanup', 'money', 'research', 'level', 'all-clear']) expect(SCENE_NAMES).toContain(name)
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
    // The planes lean with the accent (the posts of one project are not one picture ten times); the ground stays.
    expect(palette(50, { shift: 26 }).T).toContain(' 76)')
    expect(palette(50, { shift: -26 }).M).toContain(' 24)')
    expect(palette(50, { shift: 26, dark: true }).T).toContain(' 76)')
    expect(palette(50, { shift: 26 }).G).toContain(' 50)')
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
    // A machine with no state given is the machine alone: no sign beside it.
    expect(cleanSpec({ scene: 'machine', params: { state: 'exploding' } }).params.state).toBe('none')
    // The one scene with words: three at most, no quotes of its own, never a word cut in two.
    expect(cleanSpec({ scene: 'rename', params: { words: '« one two three four five »' } }).params.words).toBe('one two three')
    expect(cleanSpec({ scene: 'rename', params: { words: 'Interoperability Conversations overview' } }).params.words).toBe('Interoperability')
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

  it('refuses a scene that asserts what the post does not say', () => {
    // Real posts that got a picture saying something else.
    const waited = 'The build that was being waited on finished earlier and is the one now live, so nothing needs to be done.'
    expect(groundSpec({ scene: 'pause', params: { sign: 'stop' } }, waited)).toBeNull()
    expect(groundSpec({ scene: 'all-clear', params: {} }, waited)?.scene).toBe('all-clear')
    const notes = 'I checked the project and found nothing to add to its notes.'
    expect(groundSpec({ scene: 'inbox-empty', params: {} }, notes)).toBeNull()
    expect(groundSpec({ scene: 'inbox-empty', params: {} }, 'I checked the support inbox: no new messages.')?.scene).toBe('inbox-empty')
    expect(groundSpec({ scene: 'blocked', params: {} }, 'I rebuilt the checkout page.')).toBeNull()
    expect(groundSpec({ scene: 'blocked', params: { on: 'work' } }, 'The nightly run failed on its second step.')?.params.on).toBe('work')
    expect(groundSpec({ scene: 'online', params: {} }, 'I wrote the landing page copy.')).toBeNull()
    expect(groundSpec({ scene: 'online', params: {} }, 'The landing page is deployed.')?.scene).toBe('online')
    // Every scene but the neutral ones needs a word of the post.
    for (const name of ['screen-detail', 'idea', 'document', 'subject', 'bars', 'rename', 'machine', 'lock', 'parcel', 'data-stack']) expect(SCENES[name].says, name).toBeUndefined()
    for (const name of SCENE_NAMES) if (SCENES[name].says) expect(groundSpec({ scene: name, params: { values: [1, 2], words: 'zzz' } }, 'zzz qqq 1 2'), name).toBeNull()
  })

  it('drops a state the post does not speak of, and keeps one it does', () => {
    expect(groundSpec({ scene: 'machine', params: { state: 'ready' } }, 'I looked at the server\'s configuration.').params.state).toBe('none')
    expect(groundSpec({ scene: 'machine', params: { state: 'ready' } }, 'The server is up again and ready.').params.state).toBe('ready')
    expect(groundSpec({ scene: 'machine', params: { state: 'costing' } }, 'A GPU machine costs about 40 € a month.').params.state).toBe('costing')
    expect(groundSpec({ scene: 'magnifier', params: { found: true } }, 'I am looking into the slow page.').params.found).toBe(false)
    expect(groundSpec({ scene: 'magnifier', params: { found: true } }, 'I looked into the slow page and found the cause.').params.found).toBe(true)
    expect(groundSpec({ scene: 'clock', params: { ran: true } }, 'The nightly job is scheduled for every night.').params.ran).toBe(false)
    expect(groundSpec({ scene: 'checks', params: { result: 'passed' } }, 'I ran the test suite again.').params.result).toBeUndefined()
    expect(groundSpec({ scene: 'checks', params: { result: 'passed' } }, 'The test suite passed.').params.result).toBe('passed')
    expect(groundSpec({ scene: 'research', params: { pick: true } }, 'I compared the options side by side.').params.pick).toBe(false)
    expect(groundSpec({ scene: 'build-once', params: { into: 'frames' } }, 'One shared component now serves every screen.').params.into).toBe('screens')
    expect(groundSpec({ scene: 'level', params: { percent: 92 } }, 'The weekly usage is high.').params.percent).toBeUndefined()
    expect(groundSpec({ scene: 'level', params: { percent: 92 } }, 'The weekly usage is at 92 %.').params.percent).toBe(92)
    expect(groundSpec({ scene: 'level', params: { percent: 92 } }, 'The usage is high: 92 calls this week.').params.percent).toBeUndefined()
  })

  it('reads an hour said the way people say it', () => {
    expect(groundSpec({ scene: 'clock', params: { hour: 18 } }, 'It now runs every day at 6 pm.').params.hour).toBe(18)
    expect(groundSpec({ scene: 'clock', params: { hour: 20 } }, 'It now runs every day at 6 pm.').params.hour).toBeUndefined()
    expect(groundSpec({ scene: 'clock', params: { hour: 8 } }, 'It runs every morning at 8:00.').params.hour).toBe(8)
    expect(groundSpec({ scene: 'clock', params: { hour: 12 } }, 'The daily check runs at noon.').params.hour).toBe(12)
    expect(groundSpec({ scene: 'clock', params: { hour: 10 } }, 'The daily check runs every morning.').params.hour).toBeUndefined()
    // A number that is not an hour proves none.
    expect(groundSpec({ scene: 'clock', params: { hour: 3 } }, 'The weekly pass runs again; it touched 3 files.').params.hour).toBeUndefined()
    expect(groundSpec({ scene: 'clock', params: { hour: 3 } }, 'La passe tourne chaque nuit à 3 h.').params.hour).toBe(3)
    // An outcome must be in the words the post shows, not only in the long report behind it.
    const report = 'Nothing needs to be done.\nDetails: I stopped the leftover wait.'
    expect(groundSpec({ scene: 'pause', params: {} }, report, 'Nothing needs to be done.')).toBeNull()
    expect(groundSpec({ scene: 'checks', params: { total: 6, passed: 5 } }, 'The run ended.\n5 of 6 checks passed.', 'The run ended, see the checks.')?.params).toMatchObject({ total: 6, passed: 5 })
  })

  it('draws nothing that reads as a fact when the post gave no number', () => {
    const accentBoxes = (svg: string) => (svg.match(new RegExp(`fill="none" stroke="${palette(50).A.replace(/[()]/g, '\\$&')}"`, 'g')) ?? []).length
    // A review with no count frames no finding; with a count, that many.
    expect(accentBoxes(coverSVG({ scene: 'audit', params: {}, hue: 50 }))).toBe(0)
    expect(accentBoxes(coverSVG({ scene: 'audit', params: { marks: 3 }, hue: 50 }))).toBe(3)
    // A schedule with no hour is a calendar: a clock face always tells a time.
    const hands = (svg: string) => /<polyline points="600 [\d. ]+" fill="none" stroke="#17151d"/.test(svg)
    expect(hands(coverSVG({ scene: 'clock', params: {}, hue: 50, v: 0 }))).toBe(false)
    expect(hands(coverSVG({ scene: 'clock', params: { hour: 18 }, hue: 50, v: 0 }))).toBe(true)
    // One new mail is one envelope: no pile of older ones under it.
    expect((coverSVG({ scene: 'mail-in', params: { count: 1 }, hue: 50, v: 0 }).match(/<polyline/g) ?? []).length).toBe(1)
    expect((coverSVG({ scene: 'mail-in', params: { count: 3 }, hue: 50, v: 0 }).match(/<polyline/g) ?? []).length).toBe(3)
    // What a machine costs is one pile, never piles that rise.
    const piles = new Set([...coverSVG({ scene: 'machine', params: { state: 'costing' }, hue: 50, v: 0 }).matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="280" height="62"/g)].map((m) => m[1]))
    expect(piles.size).toBe(1)
  })

  it('marks a check that did not pass in ink, never in the accent (a green accent would read as a pass)', () => {
    for (const on of ['machines', 'list']) {
      const svg = coverSVG({ scene: 'checks', params: { total: 6, passed: 5, on }, hue: 'ok', v: 0 })
      const A = palette('ok').A
      expect(svg, on).not.toContain(`fill="${A}"`)
      expect(svg, on).toContain('M4 12h16')
    }
  })

  it('lays the checks out without one alone on the last row', () => {
    const xs = (total: number) => {
      const rows = new Map<string, number[]>()
      // A laptop's screen is the 270 (or 210) wide part.
      for (const m of coverSVG({ scene: 'checks', params: { total, passed: total }, hue: 50, v: 0 }).matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="(?:270|210)" /g)) rows.set(m[2], [...(rows.get(m[2]) ?? []), +m[1]])
      return [...rows.values()]
    }
    expect(xs(4).map((r) => r.length)).toEqual([2, 2])
    expect(xs(6).map((r) => r.length)).toEqual([3, 3])
    const five = xs(5)
    expect(five.map((r) => r.length)).toEqual([3, 2])
    // The shorter row sits in the middle of the longer one.
    expect((five[1][0] + five[1][1]) / 2).toBeCloseTo((five[0][0] + five[0][2]) / 2, 0)
    const seven = xs(7)
    expect(seven.map((r) => r.length)).toEqual([4, 3])
    // Two bases never touch: the gap between two screens is wider than both lips.
    expect(five[0][1] - five[0][0] - 270).toBeGreaterThan(2 * 270 * 0.09 + 40)
  })

  it('fits a name on its tag: the width it must hold in is written for the renderer, a long one takes two lines', () => {
    const one = coverSVG({ scene: 'rename', params: { words: 'obliterated' }, hue: 50, v: 0 })
    expect((one.match(/<text /g) ?? []).length).toBe(1)
    expect(one).toMatch(/data-fit="\d+/)
    for (const v of [0, 1]) {
      const two = coverSVG({ scene: 'rename', params: { words: 'Automations overview' }, hue: 50, v })
      expect((two.match(/<text /g) ?? []).length, `v${v}`).toBe(2)
      // Each line ends inside its tag, and the tag inside the picture, at the width the type was sized for.
      const tag = /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="[\d.]+" fill="#ffffff" stroke="#17151d"[^>]*\/><rect[^>]*width="24" height="24"/.exec(two)!
      expect(+tag[1] + +tag[2], `v${v}`).toBeLessThanOrEqual(1200 - 40)
      for (const m of two.matchAll(/<text x="([\d.]+)"[^>]*font-size="(\d+)"[^>]*data-fit="([\d.]+)"[^>]*>([^<]+)</g)) {
        expect(+m[1] + +m[3], m[4]).toBeLessThanOrEqual(+tag[1] + +tag[2] - 30)
        expect(m[4].length * +m[2] * 0.6, m[4]).toBeLessThanOrEqual(+m[3] + 1)
      }
    }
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
      ['The agent laid out the monthly cost of a GPU machine', 'money'],
      ['The server restarted after the update', 'machine'],
      ['I removed 14 unused files', 'cleanup'],
      ['The site is live at shop.example', 'online'],
      ['I compared three competitors', 'research'],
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
    expect(fallbackSpec(post({ title: 'I updated the notes of the project after the last commit' }), {}).scene).toBe('document')
    expect(fallbackSpec(post({ title: 'Mac and Linux hardening run: five of six checks passed' }), {}).scene).toBe('checks')
    const plain = fallbackSpec(post({ title: 'Zzz qqq', text: 'Www' }), {})
    expect(plain.scene).toBe('subject')
    expect(fallbackSpec(post({ kind: 'boss', title: 'Zzz qqq' }), {}).params.object).toBe('agent')
  })

  it('does not take an everyday word for a subject', () => {
    // None of these names what its old picture showed (a film, a pause sign, a theme, a bubble, a padlock, a clock).
    const cases: [string, string[]][] = [
      ['I shared the summary with the team', ['build-once']],
      ['Once the tests pass I will open the pull request', ['build-once', 'link-jump']],
      ['The app stopped crashing when you rotate the phone', ['pause', 'blocked']],
      ['I had a look at the failing deploy', ['light-dark']],
      ['I replaced the old parser', ['speech']],
      ['This run used 40k tokens', ['lock']],
      ['The key change is in the parser', ['lock']],
      ['I authored the release notes', ['lock', 'parcel']],
      ['I added a chart of weekly sales', ['clock']],
      ['I looked at why the page is slow this morning', ['clock']],
    ]
    for (const [title, never] of cases) expect(never, title).not.toContain(fallbackSpec(post({ title }), {}).scene)
    expect(fallbackSpec(post({ title: 'I authored the release notes' }), {}).scene).toBe('document')
  })

  it('skips a subject the post says is absent, and draws an outcome only when the post states it', () => {
    // « no new messages »: no envelope; nothing new in a mailbox is the empty mailbox.
    expect(fallbackSpec(post({ title: 'I checked the support inbox this morning, found no new messages' }), {}).scene).toBe('inbox-empty')
    expect(fallbackSpec(post({ title: 'I checked the project and found nothing to add to its notes' }), {}).scene).toBe('all-clear')
    expect(fallbackSpec(post({ title: 'The build finished without errors' }), {}).scene).not.toBe('blocked')
    expect(fallbackSpec(post({ title: 'I fixed the failing test of the checkout' }), {}).scene).toBe('checks')
    expect(fallbackSpec(post({ title: 'I could not finish: the API returns 500' }), {})).toMatchObject({ scene: 'blocked', params: { plain: true } })
    expect(fallbackSpec(post({ title: 'I did not touch the settings screen' }), {}).scene).not.toBe('screen-detail')
    // One check that failed among others is a run of checks, not a failure of the whole.
    expect(fallbackSpec(post({ title: 'I finished the hardening run: five of six checks passed, one failed' }), {}).scene).toBe('checks')
    expect(fallbackSpec(post({ title: 'I checked this morning\'s support mail and found nothing new to fix' }), {}).scene).toBe('inbox-empty')
  })

  it('reads French as well as English', () => {
    const cases: [string, string][] = [
      ['Le déploiement est terminé, le site est en ligne', 'online'],
      ['J\'ai supprimé les fichiers inutilisés', 'cleanup'],
      ['La sauvegarde de cette nuit est faite', 'sync'],
      ['J\'ai corrigé le bouton du panier', 'screen-detail'],
      ['Impossible de terminer : l\'API répond 500', 'blocked'],
      ['Rien de nouveau depuis hier', 'all-clear'],
      ['Trois vérifications sur quatre passent', 'checks'],
      ['La facture de décembre est prête', 'money'],
      ['J\'ai traduit le site en espagnol', 'document'],
      ['J\'ai ajouté la page des réglages', 'screen-detail'],
    ]
    for (const [title, scene] of cases) expect(fallbackSpec(post({ title }), {}).scene, title).toBe(scene)
  })

  it('draws one of weevils\' own warnings as what it is about, never as paused work', () => {
    const alert = (text: string) => fallbackSpec(post({ kind: 'alert', tone: 'alert', title: text, text }), {})
    expect(alert('Claude\'s weekly window is at 92 %')).toMatchObject({ scene: 'level', params: { plain: true, of: 'usage' } })
    expect(alert('The disk of the server is 94 % full')).toMatchObject({ scene: 'level', params: { of: 'disk' } })
    expect(alert('Le disque du serveur est plein à 94 %').scene).toBe('level')
    expect(alert('The machine « laptop » is offline').scene).toBe('machine')
    expect(alert('All machines are busy').scene).toBe('machine')
    expect(alert('The automation « Night check » failed').scene).toBe('blocked')
    // The fallback never fills a level it was not given.
    expect(alert('Claude\'s weekly window is at 92 %').params.percent).toBeUndefined()
    // A session cut mid-work keeps the pause sign, alone: how far the work went is not known.
    const cut = fallbackSpec(post({ tone: 'alert', title: 'Trimming texts' }), {})
    expect(cut).toMatchObject({ scene: 'pause', params: { plain: true } })
  })

  it('is the same picture for the same post, and carries the look it was given', () => {
    const a = fallbackSpec(post({ id: 's:9', title: 'A new report' }), { hue: 230, print: 'tint' })
    expect(fallbackSpec(post({ id: 's:9', title: 'A new report' }), { hue: 230, print: 'tint' })).toEqual(a)
    expect(a).toMatchObject({ hue: 230, print: 'tint' })
    expect(a.alt).toBe('A new report')
  })
})
