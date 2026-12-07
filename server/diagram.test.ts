// weevils diagram (server/diagram.mjs): a backend result drawn as a weevils picture, and `weevils show <flow.mmd>`.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS, no types
import { KINDS, LEGEND, PALETTE, defaultOut, diagramPage, parseDiagram, rows, twoWay } from './diagram.mjs'
import { LINK_HUES } from '../shared/link-colors.ts'

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

const FLOW = `---
title: History now syncs
---
flowchart LR
  phone[Your phone] -->|asks| api[weevilsd<br>on the VPS]
  api ==>|checks first| allow[Allow list]:::lock:::new
  api --> hist[History]
  agent[Claude session] -.->|done| phone
  api --> agent
`

describe('weevils diagram', () => {
  it('reads the mermaid subset: labels, a second line, kinds given or guessed, what changed, new flows', () => {
    const d = parseDiagram(FLOW)
    expect(d.title).toBe('History now syncs')
    const by = Object.fromEntries(d.nodes.map((n: { id: string }) => [n.id, n]))
    expect(by.api).toMatchObject({ label: 'weevilsd', sub: 'on the VPS', kind: 'server' })
    expect(by.allow).toMatchObject({ kind: 'lock', state: 'new' })
    expect(by.phone.kind).toBe('phone')
    expect(by.agent.kind).toBe('agent')
    expect(by.hist.kind).toBe('data')
    expect(d.edges.find((e: { to: string }) => e.to === 'allow')).toMatchObject({ fresh: true, label: 'checks first' })
    expect(d.edges.find((e: { from: string }) => e.from === 'agent')).toMatchObject({ dashed: true, fresh: false })
  })

  it('lays parts out top to bottom, a part one row under what leads to it, loops ignored, 3 a row at most', () => {
    expect(rows(parseDiagram(FLOW)).map((r: string[]) => r.length)).toEqual([1, 1, 3])
    const wide = parseDiagram('flowchart TD\n a --> b\n a --> c\n a --> d\n a --> e\n')
    expect(rows(wide).map((r: string[]) => r.length)).toEqual([1, 3, 1])
  })

  it('orders each row so flows do not cross, and starts a loop where it was written first', () => {
    // a→x and b→y cross if x and y keep their written order under b, a.
    const d = parseDiagram('flowchart TD\n b[B] --> y[Y]\n a[A] --> x[X]\n a --> y\n b --> x2[Z]\n')
    const [top, under] = rows(d)
    const at = (row: string[], id: string) => row.indexOf(id)
    expect(Math.sign(at(top, 'a') - at(top, 'b'))).toBe(Math.sign(at(under, 'x') - at(under, 'x2')))
    const loop = parseDiagram('flowchart TD\n pc[Laptop] --> gh[Vault]\n gh --> bak[Backup]\n bak --> pc\n vps[VPS] --> gh\n')
    expect(rows(loop)[0]).toContain('pc')
  })

  it('draws a flow each way between two parts as one line, its labels stacked with their direction', () => {
    const d = parseDiagram('flowchart TD\n a[Check] -->|restarts it| b[App]\n b ==>|restarts the check| a\n')
    const flows = twoWay(d.edges, rows(d))
    expect(flows).toHaveLength(1)
    expect(flows[0]).toMatchObject({ both: true, fresh: true })
    expect(flows[0].html).toContain('↓</b>restarts it')
    expect(flows[0].html).toContain('↑</b>restarts the check')
  })

  it('refuses what would not read on a phone, in a plain sentence', () => {
    expect(() => parseDiagram('sequenceDiagram\n a->>b: hi')).toThrow(/flowchart TD/)
    expect(() => parseDiagram(`flowchart TD\n${Array.from({ length: 9 }, (_, i) => ` n${i} --> n${i + 1}`).join('\n')}`)).toThrow(/8 at most/)
    expect(() => parseDiagram('flowchart TD\n a[The weevilsd background daemon process] --> b')).toThrow(/too long/)
    expect(() => parseDiagram('flowchart TD\n a[session 3fa9c2e1] --> b')).toThrow(/plain words/)
  })

  it('draws thin cards with fine icons, what changed in one quiet accent and a key, never a sticker or a block', () => {
    const html = diagramPage(parseDiagram(FLOW), { lang: 'en' })
    expect(html).toContain('History now syncs')
    expect(html).toContain('data-node="allow"')
    expect(html).toContain('class="node n3 new"')
    expect(html).toContain(KINDS.lock.icon)
    expect(html).toContain(`<i class="sw fresh"></i>${LEGEND.en.new}`)
    expect(diagramPage(parseDiagram(FLOW), { lang: 'fr' })).toContain(LEGEND.fr.new)
    expect(html).not.toMatch(/NEW|CHANGED|clip-path|text-decoration|letter-spacing:\.0[5-9]em|radial-gradient/)
    expect(html).not.toMatch(/border:\s*[2-9]px/) // hairlines only
    expect(html).not.toMatch(/<script[^>]+src=/) // nothing loaded from the network
    // No key when nothing changed.
    expect(diagramPage(parseDiagram('flowchart TD\n a[A] --> b[B]\n'))).not.toContain('class="legend"')
  })

  it('keeps text readable on the panel and the accent clear of the four link colours', () => {
    for (const c of [PALETTE.ink, PALETTE.sub, PALETTE.label]) expect(contrast(c, PALETTE.panel)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(PALETTE.accent, PALETTE.panel)).toBeGreaterThanOrEqual(3)
    expect(contrast(PALETTE.line, PALETTE.panel)).toBeGreaterThanOrEqual(2)
    // The accent's hue (OKLCH ≈ 192°) sits outside every link category's hue span by 20° or more.
    const accentHue = 192
    for (const [a, b] of Object.values(LINK_HUES) as [number, number][]) {
      const lo = Math.min(a, b), hi = Math.max(a, b)
      expect(accentHue < lo - 20 || accentHue > hi + 20).toBe(true)
    }
  })

  it('names its picture next to the source', () => {
    expect(defaultOut('/x/sync.mmd')).toBe('/x/sync.diagram.png')
  })
})

describe('weevils show <flow.mmd>', () => {
  it('draws the diagram first and says why when it cannot', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-diagram-test-'))
    const bad = path.join(dir, 'bad.mmd')
    fs.writeFileSync(bad, 'pie\n "a": 1')
    const cli = path.join(import.meta.dirname, 'weevils-cli')
    const r = spawnSync('bash', [cli, 'show', bad, 'The sync'], { encoding: 'utf8', env: { ...process.env, WEEVILS_PORT: '1', WEEVILS_LANG: 'en', HOME: dir, WEEVILS_DIR: path.dirname(import.meta.dirname) } })
    fs.rmSync(dir, { recursive: true, force: true })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/weevils diagram: start with « flowchart TD »/)
  })
})
