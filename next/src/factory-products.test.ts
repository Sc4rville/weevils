// Your factory's Projects (factory.tsx productGroups): one row per product, its other repos folded inside it, never
// weevils' own storage, the most recently active first.
import { expect, it } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import { productGroups, splitProducts } from './factory.tsx'

const NOW = 1_800_000_000_000
const H = 3600_000
const self = { id: 'app', name: 'app', kind: 'repo', repos: ['app'], where: {}, lastActivityAt: NOW, installation: true }
const snap = { projects: [self, { id: 'notes', name: 'notes', kind: 'repo', repos: ['notes'], where: {}, lastActivityAt: NOW - 50 * H }] } as unknown as Snapshot
const gh = (name: string, hours: number, description = '') => ({ name, pushedAt: NOW - hours * H, description })

it('folds a product\'s other repos inside its mother, under the app\'s own block too', () => {
  const g = productGroups(snap, [{ id: 'notes', name: 'notes', repos: ['notes'], project: snap.projects[1] }],
    [gh('app-private', 1), gh('app-stats', 2), gh('shop-site', 3), gh('shop', 30), gh('notes', 40), gh('blog', 5)])
  expect(g.map((x) => [x.name, x.parts.join(',')])).toEqual([['app', 'private,stats'], ['shop', 'site'], ['blog', ''], ['notes', '']])
  expect(g.find((x) => x.name === 'shop')!.repos[0]).toBe('shop')
  expect(g[0].self).toBe(true)
})

it('never lists weevils\' own storage repos', () => {
  const g = productGroups(snap, [], [gh('weevbook-vault', 0, 'Encrypted copy kept by weevils'), gh('weevbook-raw-001', 0), gh('blog', 5)])
  expect(g.flatMap((x) => x.repos)).not.toContain('weevbook-vault')
  expect(g.map((x) => x.name)).toEqual(['app', 'blog'])
})

it('a product with no mother repo of its name still reads as one row', () => {
  const g = productGroups({ projects: [] } as unknown as Snapshot, [], [gh('game-web', 1), gh('game-api', 2)])
  expect(g.map((x) => [x.name, x.repos.join(','), x.parts.join(',')])).toEqual([['game', 'game-web,game-api', 'web,api']])
})

it('a product of one repo reads as that repo, never cut into a name and a part', () => {
  const g = productGroups({ projects: [] } as unknown as Snapshot, [], [gh('cash-tempo', 1), gh('site.com', 2)])
  expect(g.map((x) => [x.name, x.parts.length])).toEqual([['cash-tempo', 0], ['site.com', 0]])
})

it('an unpinned repo stays listed, never behind « + », however old its last push', () => {
  const many = Array.from({ length: 14 }, (_, i) => gh(`repo${i}`, i + 1))
  const off = { ...snap, pinnedRepos: [], hiddenProjects: ['old'] } as unknown as Snapshot
  const g = productGroups(off, [{ id: 'notes', name: 'notes', repos: ['notes'], project: snap.projects[1] }, { id: 'old', name: 'old', repos: ['old'], project: null }], [...many, gh('old', 900)])
  const [listed, rest] = splitProducts(off, g)
  expect(listed.map((x) => x.name)).toContain('old')
  expect(listed.map((x) => x.name)).toContain('notes')
  expect(listed).toHaveLength(12)
  expect(rest.map((x) => x.name)).not.toContain('old')
  expect(listed.length + rest.length).toBe(g.length)
})

it('includes inactive sibling folders once after a pin, leaving unrelated products behind Add', () => {
  const local = [
    { id: 'notes', name: 'notes', repos: ['notes', 'notes-web', 'notes-api'] },
    { id: 'other', name: 'other', repos: ['other'] },
    { id: 'app', name: 'app', repos: ['app', 'scratch'] },
  ]
  const rows = [{ id: 'notes', name: 'notes', repos: ['notes'], project: snap.projects[1] }]
  const groups = productGroups(snap, rows, [gh('notes-web', 4)], local)
  expect(groups.map((g) => g.repos)).toEqual([['app'], ['notes', 'notes-web', 'notes-api']])
  expect(productGroups(snap, rows, [], local)[1].parts).toEqual(['web', 'api'])
  expect(snap.projects[1].repos).toEqual(['notes'])
})
