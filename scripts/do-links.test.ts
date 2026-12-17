// A link weevils writes in weevboss's thread works only when the app knows it (src/ui/living-link.tsx DO_ACTIONS): the
// step that keeps the conversations once wrote « pick conversations » and « not now » as words that did nothing
// (2026-12-04). Every /#do= link of weevils' own words and of weevboss's prompts is one the app opens.
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { appLink } from '../src/ui/living-link.tsx'

const root = path.resolve(import.meta.dirname, '..')
// weevboss's prompts: its core instructions and its guides (server/orchestrator.<lang>[.<topic>].md).
const files = ['server/i18n/onboarding.ts', 'server/i18n/weevbook-move.ts', ...fs.readdirSync(path.join(root, 'server')).filter((f) => /^orchestrator\.(en|fr)(\.[a-z-]+)?\.md$/.test(f)).map((f) => `server/${f}`)]

it('every /#do= link in what weevils and weevboss write is one the app knows', () => {
  const actions = new Set(files.flatMap((f) => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/\(\/#do=([\w.-]+)\)/g)].map((m) => m[1])))
  for (const a of ['convs.all', 'convs.since', 'convs.pick', 'convs.skip', 'skip.claude', 'skip.phone', 'skip.github', 'sync', 'github']) expect(actions).toContain(a)
  for (const a of actions) expect(appLink(`/#do=${a}`)?.kind, a).toBe('do')
})
