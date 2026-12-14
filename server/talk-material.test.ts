// server/talk-material.ts: what a telling in depth may read beyond the facts, and nothing more.
import { expect, test } from 'vitest'
import { PATCH_MAX, askIds, commitIds, talkMaterial } from './talk-material.ts'

test('a commit id is hex with a letter and a digit; a number or a word is not one', () => {
  expect(commitIds('64 tests passed after commit 3a9b5f2b, see also 1234567 and facade00 deadbeef')).toEqual(['3a9b5f2b', 'facade00'])
  expect(commitIds('nothing here, 20261214 neither')).toEqual([])
  expect(askIds('your request r1040 and r7, not error12 or r12345678')).toEqual(['r1040', 'r7'])
})

test('the commit a fact names (its message and files) and the own words of the requests, short', async () => {
  const calls: string[][] = []
  const out = await talkMaterial({
    text: 'The tests pass again\n64 passed after commit 3a9b5f2b (request r1040)', asks: ['r7'], repoDir: '/repo',
    git: async (dir, args) => { calls.push([dir, ...args]); return '3a9b5f2 2026-12-14\nfix(shop): the cart keeps its items\n\n cart.ts | 12 ++--\n' },
    ask: (id) => (id === 'r1040' ? { text: 'Keep the cart', quote: 'my cart empties itself, fix it', status: 'done' } : undefined),
  })
  expect(calls).toHaveLength(1)
  expect(calls[0][0]).toBe('/repo')
  expect(calls[0].at(-1)).toBe('3a9b5f2b^{commit}')
  expect(out).toContain('fix(shop): the cart keeps its items')
  expect(out).toContain('Request r1040 [done]: Keep the cart — the person\'s own words: “my cart empties itself, fix it”')
  expect(out).not.toContain('r7')
  // No repository here, nothing known: nothing, and git is never asked.
  expect(await talkMaterial({ text: 'commit 3a9b5f2b', git: async () => { throw new Error('never') } })).toBe('')
  expect((await talkMaterial({ text: 'commit 3a9b5f2b', repoDir: '/repo', git: async () => 'x'.repeat(9000) })).length).toBeLessThan(1500)
})

test('told all the way down, the change itself is read: the start of the commit\'s patch, never lock files, never without bound', async () => {
  const calls: string[][] = []
  const git = async (_dir: string, args: string[]) => {
    calls.push(args)
    return args.includes('--format=') ? `diff --git a/cart.ts b/cart.ts\n-  total = sum(items.map(tax))\n+  total = tax(sum(items))\n${'+ filler\n'.repeat(2000)}` : '3a9b5f2 2026-12-14\nfix(shop): the tax is worked out on the whole receipt\n\n cart.ts | 2 +-\n'
  }
  const plain = await talkMaterial({ text: 'commit 3a9b5f2b', repoDir: '/repo', git })
  expect(calls).toHaveLength(1)
  expect(plain).not.toContain('total = tax(sum(items))')
  const deep = await talkMaterial({ text: 'commit 3a9b5f2b', repoDir: '/repo', deep: true, git })
  expect(deep).toContain('total = tax(sum(items))')
  expect(calls.at(-1)).toContain(':(exclude)package-lock.json')
  expect(calls.at(-1)).toContain('3a9b5f2b^{commit}')
  expect(deep.length).toBeLessThan(1400 + PATCH_MAX + 200)
})
