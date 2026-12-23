// Pins are the person's own (2026-12-23): the pins the former auto-pin rule wrote are named for removal, once; a fresh
// install still pins its most recent GitHub repos once.
import { expect, it } from 'vitest'
import { autoPinsToClear, firstGithubPins, GITHUB_RECENT } from './auto-pins.ts'

const NOW = 1_800_000_000_000

it('names the pins of the projects the former rule met, by repo or by project, never weevils itself', () => {
  const owner = (r: string) => ({ 'site-2499': 'site', 'shop-web': 'shop' })[r] ?? r
  expect(autoPinsToClear(['tool', 'site-2499', 'shop-web', 'weevils', 'notes'], ['weevils', 'tool', 'site', 'thesis'], owner, 'weevils')).toEqual(['tool', 'site-2499'])
  expect(autoPinsToClear(['notes'], [], owner)).toEqual([])
})

const gh = (name: string, days: number, description = '') => ({ name, pushedAt: NOW - days * 86_400_000, description })

it('a fresh install pins its three most recently pushed GitHub repos, one per product, never weevils nor its storage', () => {
  const repos = [gh('weevbook-vault', 0, 'Encrypted copy kept by weevils'), gh('weevils', 0), gh('weevils-extra', 0.1), gh('shop-api', 0.2), gh('shop-web', 0.3), gh('notes', 1), gh('blog', 2), gh('game', 3)]
  expect(firstGithubPins(repos, [], 'weevils', NOW)).toEqual(['shop-api', 'notes', 'blog'])
})

it('never one switched off, never one untouched for a month', () => {
  expect(firstGithubPins([gh('notes', 1), gh('blog', 2), gh('old', GITHUB_RECENT / 86_400_000 + 1)], ['notes'], undefined, NOW)).toEqual(['blog'])
})
