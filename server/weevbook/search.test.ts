import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { foldWord, saidWords, searchSaid, wordPattern } from './search.ts'

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weevbook-search-'))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const A = '01M7HSBBM02XDK5FKDXG64FE62'
const B = '01M7HSBBM12XDK5FKDXG64FE62'
const C = '01M7HSBBM22XDK5FKDXG64FE62'
function thread(id: string, project: string, md: string, handoff?: string) {
  const d = path.join(dir, 'projects', project, '2026-12', `${id}-some-title`)
  fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(d, 'thread.md'), md)
  if (handoff) fs.writeFileSync(path.join(d, 'handoff.md'), handoff)
}
const rg = (() => {
  try {
    execFileSync('rg', ['--version'])
    return true
  } catch {
    return false
  }
})()

describe('searching what was said', () => {
  beforeEach(() => {
    thread(A, 'shop', '# Prices\n\n**You:** Show prices with the currency\n\n**Agent:** Done, the cart shows « 12,00 € ».\n')
    thread(B, '_unsorted', '# Voice\n\n**You:** La Dictée ne marche plus depuis la mise à jour\n', 'The microphone key')
    thread(C, 'shop', '# Other\n\n**You:** Nothing to see here\n')
  })

  for (const engine of (rg ? ['js', 'rg'] : ['js']) as ('js' | 'rg')[]) {
    it(`finds the threads whose messages hold a word, whatever its case and accents (${engine})`, async () => {
      const r = await searchSaid(dir, 'currency', { engine })
      expect(r.engine).toBe(engine)
      expect([...r.hits.keys()]).toEqual([A])
      expect(r.hits.get(A)!.snippet).toContain('prices with the currency')
      expect(r.hits.get(A)!.snippet.length).toBeLessThan(120)
      // Without its accent, or in capitals: the same thread.
      expect([...(await searchSaid(dir, 'dictee', { engine })).hits.keys()]).toEqual([B])
      expect([...(await searchSaid(dir, 'DICTÉE', { engine })).hits.keys()]).toEqual([B])
      // Several words: each thread says which it has.
      const two = await searchSaid(dir, 'currency marche', { engine })
      expect(Object.fromEntries([...two.hits].map(([id, h]) => [id, h.words]))).toEqual({ [A]: ['currency'], [B]: ['marche'] })
      // Only thread.md, unless asked: the handoff's words are the caller's own signal.
      expect((await searchSaid(dir, 'microphone', { engine })).hits.size).toBe(0)
      expect([...(await searchSaid(dir, 'microphone', { engine, files: ['thread.md', 'handoff.md'] })).hits.keys()]).toEqual([B])
      expect((await searchSaid(dir, 'nowhere', { engine })).hits.size).toBe(0)
      expect(r.partial).toBe(false)
    })
  }

  it('stops at its budget and says the answer is partial (no ripgrep)', async () => {
    const r = await searchSaid(dir, 'currency', { engine: 'js', budgetMs: -1 })
    expect(r.partial).toBe(true)
    expect(r.hits.size).toBe(0)
  })

  it('searches nothing for words too short, and a weevbook without threads', async () => {
    expect(await searchSaid(dir, 'a')).toMatchObject({ engine: 'none', partial: false })
    expect((await searchSaid(path.join(dir, 'empty'), 'currency', { engine: 'js' })).hits.size).toBe(0)
  })

  it('folds words the way the list does, and matches accented letters', () => {
    expect(foldWord('Dictée')).toBe('dictee')
    expect(saidWords('Dictée  dictee a l’été', 6)).toEqual(['dictee', 'ete'])
    expect(new RegExp(wordPattern('dictee'), 'iu').test('La DICTÉE')).toBe(true)
    expect(new RegExp(wordPattern('c++'), 'iu').source).toContain('\\+')
  })
})
