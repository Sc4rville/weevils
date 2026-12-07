// The intelligence Codex gets when it stands in for Claude (server/codex-model.ts): its strongest model for this
// account, at a real effort, never the fast default.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { relayCodexArgs, relayEffort, strongestCodex } from './codex-model.ts'

const levels = (...e: string[]) => e.map((effort) => ({ effort, description: effort }))
function home(models: unknown[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-codex-models-'))
  fs.writeFileSync(path.join(dir, 'models_cache.json'), JSON.stringify({ fetched_at: '2026-12-07T05:00:00Z', models }))
  return dir
}
// The shape Codex writes (models_cache.json, Codex 0.167), names made up.
const CATALOG = [
  { slug: 'gpt-old-sol', display_name: 'GPT-Old-Sol', visibility: 'hide', priority: 0, upgrade: { model: 'gpt-new-sol' }, supported_reasoning_levels: levels('low', 'high') },
  { slug: 'gpt-mini', display_name: 'GPT-Mini', visibility: 'list', priority: 9, default_reasoning_level: 'medium', supported_reasoning_levels: levels('low', 'medium') },
  { slug: 'gpt-new-sol', display_name: 'GPT-New-Sol', visibility: 'list', priority: 1, default_reasoning_level: 'low', supported_reasoning_levels: levels('low', 'medium', 'high', 'xhigh', 'max', 'ultra') },
  { slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide', priority: -5, supported_reasoning_levels: levels('high') },
  { slug: 'bad slug; rm -rf', visibility: 'list', priority: -9, supported_reasoning_levels: levels('high') },
]

it('picks the best ranked listed model, never a hidden, retiring or malformed one', () => {
  expect(strongestCodex(home(CATALOG))).toEqual({ model: 'gpt-new-sol', label: 'GPT-New-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] })
})

it('runs it at high, or higher when Claude was running higher; never ultra; the nearest the model has', () => {
  const all = ['low', 'medium', 'high', 'xhigh', 'max']
  expect(relayEffort(all)).toBe('high')
  expect(relayEffort(all, 'medium')).toBe('high')
  expect(relayEffort(all, 'max')).toBe('max')
  expect(relayEffort(all, 'ultra')).toBe('high')
  expect(relayEffort(['low', 'medium'])).toBe('medium')
  expect(relayEffort(undefined)).toBe('high')
})

it('the flags of a relay launch: model and effort, or the effort alone without a catalog', () => {
  expect(relayCodexArgs(undefined, home(CATALOG))).toEqual(['-m', 'gpt-new-sol', '-c', 'model_reasoning_effort="high"'])
  expect(relayCodexArgs('xhigh', home(CATALOG))).toEqual(['-m', 'gpt-new-sol', '-c', 'model_reasoning_effort="xhigh"'])
  expect(relayCodexArgs(undefined, fs.mkdtempSync(path.join(os.tmpdir(), 'wv-codex-none-')))).toEqual(['-c', 'model_reasoning_effort="high"'])
})
