import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('every place that paints a session uses that rule', () => {
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  it('the Sessions list in Your factory', () => {
    const src = read('next/src/factory.tsx')
    const row = src.split('\n').find((l: string) => l.includes('className="nx-fx-session"')) ?? ''
    expect(row).toContain('sessionColor(x.projectId, snap.projects, colors)')
    expect(row).not.toContain('slotOf')
  })
  it('the session screen and the dispatch trail', () => {
    expect(read('next/src/main.tsx')).toContain('projectColor(sProject, colors)')
    expect(read('next/src/dispatch.ts')).toContain("from '../../src/ui/project-color.ts'")
  })
})
