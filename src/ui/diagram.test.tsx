// @vitest-environment happy-dom
// Diagrams in a conversation: the mermaid flowcharts agents write and plain « A → B → C » flows are drawn; the rest stays text.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { diagramSteps, flowLines, flowParagraph, mermaidFlow, ranks } from './diagram'
import { Prose } from './bits'
import { setLang } from '../i18n'

const REPORTED = `flowchart LR
  A[Tu choisis un parcours + des machines] --> B[Le VPS orchestre]
  B --> C[Linux neufs : Ubuntu, Fedora, Arch]
  B --> D[VPS neuf Hetzner, détruit après]
  B --> E[kusaila : machine virtuelle Windows]
  B --> F[Mac loué à l'heure, seulement si besoin]
  C & D & E & F --> G[Rapport : vidéo, étape qui casse, erreur]`

describe('reading a diagram', () => {
  it('a mermaid flowchart: nodes, shapes, labelled and dashed arrows, chains', () => {
    const d = mermaidFlow('flowchart TD\n  A[Phone] -->|brief| B(weevboss)\n  B --> C{Long?}\n  C -- yes --> D[One line] -.-> E((Agent))\n  %% a comment\n  style A fill:#f00')!
    expect(d.dir).toBe('down')
    expect(d.nodes.map((n) => [n.id, n.label, n.shape])).toEqual([['A', 'Phone', 'box'], ['B', 'weevboss', 'round'], ['C', 'Long?', 'decision'], ['D', 'One line', 'box'], ['E', 'Agent', 'round']])
    expect(d.edges).toEqual([{ from: 'A', to: 'B', label: 'brief' }, { from: 'B', to: 'C' }, { from: 'C', to: 'D', label: 'yes' }, { from: 'D', to: 'E', dashed: true }])
    expect(ranks(d)).toEqual([['A'], ['B'], ['C'], ['D'], ['E']])
  })
  it('left to right, branches share a rank, a loop back does not break the order', () => {
    const d = mermaidFlow('graph LR; A-->B; A-->C; B-->D; C-->D; D-->A')!
    expect(d.dir).toBe('right')
    expect(ranks(d)).toEqual([['A'], ['B', 'C'], ['D']])
  })
  it('« A & B --> C » chains, a name and its details, quoted labels, words on arrows', () => {
    const d = mermaidFlow(REPORTED)!
    expect(d.dir).toBe('right')
    expect(d.nodes.map((n) => [n.id, n.label, n.sub])).toEqual([
      ['A', 'Tu choisis un parcours + des machines', undefined], ['B', 'Le VPS orchestre', undefined], ['C', 'Linux neufs', 'Ubuntu, Fedora, Arch'],
      ['D', 'VPS neuf Hetzner, détruit après', undefined], ['E', 'kusaila', 'machine virtuelle Windows'], ['F', 'Mac loué à l\'heure, seulement si besoin', undefined],
      ['G', 'Rapport', 'vidéo, étape qui casse, erreur'],
    ])
    expect(d.edges.filter((e) => e.to === 'G').map((e) => e.from)).toEqual(['C', 'D', 'E', 'F'])
    expect(ranks(d)).toEqual([['A'], ['B'], ['C', 'D', 'E', 'F'], ['G']])
    const q = mermaidFlow('graph TD\n  A["Plan (draft)"] -- yes --> B & C\n  B ==> D{{Ship?}}\n  C -.->|later| D\n  A ~~~ D')!
    expect(q.nodes.map((n) => [n.label, n.shape])).toEqual([['Plan (draft)', 'box'], ['B', 'box'], ['C', 'box'], ['Ship?', 'decision']])
    expect(q.edges).toEqual([{ from: 'A', to: 'B', label: 'yes' }, { from: 'A', to: 'C', label: 'yes' }, { from: 'B', to: 'D', thick: true }, { from: 'C', to: 'D', label: 'later', dashed: true }])
  })
  it('one line it can\'t read among many is left out; more than that, and it is not drawn', () => {
    expect(mermaidFlow('graph TD\n A --> B\n B --> C\n C --> D\n D ?? E\n D --> F')!.nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D', 'F'])
    expect(mermaidFlow('graph TD\n A --> B\n B ?? C')).toBeNull()
  })
  it('what can\'t be drawn is read as its steps', () => {
    expect(diagramSteps('sequenceDiagram\n participant P as Phone\n P->>W: brief\n W-->>P: done').steps).toEqual([{ label: 'brief', sub: 'Phone → W' }, { label: 'done', sub: 'W → Phone' }])
    expect(diagramSteps('flowchart TD\n A[One] --> B[Two] ???\n B --> C{Three}').steps.map((s) => s.label)).toEqual(['One', 'Two', 'Three'])
    expect(diagramSteps('mindmap\n  root((weevils))\n    Phone\n    Agents').steps.map((s) => s.label)).toEqual(['weevils', 'Phone', 'Agents'])
  })
  it('anything else stays code', () => {
    expect(mermaidFlow('sequenceDiagram\n A->>B: hi')).toBeNull()
    expect(mermaidFlow('graph TD\n this is not a graph line ???')).toBeNull()
  })
  it('a flow line, and a paragraph that is only a flow', () => {
    expect(flowLines('Phone → weevils → agent')).toMatchObject({ dir: 'right', edges: [{ from: 'Phone', to: 'weevils' }, { from: 'weevils', to: 'agent' }] })
    expect(flowParagraph('Brief -> short line -> thread')).not.toBeNull()
    expect(flowParagraph('I moved it → done')).toBeNull()
    expect(flowParagraph('See **this** → that → there')).toBeNull()
    expect(flowParagraph('This sentence is far too long to be a step in any flow, really it is → b → c')).toBeNull()
  })
})

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
beforeEach(() => { setLang('en'); MotionGlobalConfig.skipAnimations = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null) })

it('a reply draws its diagram in place of the code, and a tap opens it full screen', async () => {
  const text = '**Done:** briefs read as one line.\n\n```mermaid\nflowchart TD\n A[weevboss brief] --> B[Agent gets it all]\n A --> C[Thread shows one line]\n```\n\n```python\nprint(1)\n```'
  await act(async () => root.render(<Prose text={text} />))
  expect(host.querySelector('strong')?.textContent).toBe('Done:')
  expect([...host.querySelectorAll('.dg-node')].map((n) => n.textContent)).toEqual(['weevboss brief', 'Agent gets it all', 'Thread shows one line'])
  expect(host.textContent).not.toContain('flowchart')
  expect(host.querySelector('pre')?.textContent).toBe('print(1)')
  await act(async () => host.querySelector<HTMLButtonElement>('.dg-open')!.click())
  expect(document.querySelector('.dg-full [data-node="A"]')).not.toBeNull()
  await act(async () => document.querySelector<HTMLButtonElement>('.dg-close')!.click())
  expect(document.querySelector('.dg-full')).toBeNull()
})

it('the reported diagram is drawn, never shown as code; its source waits behind a toggle', async () => {
  await act(async () => root.render(<Prose text={'Plan:\n\n```mermaid\n' + REPORTED + '\n```'} />))
  expect([...host.querySelectorAll('.dg-node > b')].map((n) => n.textContent)).toEqual(['Tu choisis un parcours + des machines', 'Le VPS orchestre', 'Linux neufs', 'VPS neuf Hetzner, détruit après', 'kusaila', 'Mac loué à l\'heure, seulement si besoin', 'Rapport'])
  expect(host.textContent).not.toContain('-->')
  expect(host.querySelector('pre')).toBeNull()
  await act(async () => host.querySelector<HTMLButtonElement>('.dg-src')!.click())
  expect(host.querySelector('pre')?.textContent).toContain('C & D & E & F --> G')
})

it('a mermaid block it can\'t draw shows its steps, not its source', async () => {
  await act(async () => root.render(<Prose text={'```mermaid\nsequenceDiagram\n  Phone->>weevboss: brief\n  weevboss->>Agent: full brief\n```'} />))
  expect([...host.querySelectorAll('.dg-steps .dg-node > b')].map((n) => n.textContent)).toEqual(['brief', 'full brief'])
  expect(host.textContent).not.toContain('sequenceDiagram')
  expect(host.querySelector('.dg-src')).not.toBeNull()
})
