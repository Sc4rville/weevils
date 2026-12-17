import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { QuoteLines, cleanLine } from './quote-lines.ts'

it('a note is one clean line: no quotes or marks, cut at a word', () => {
  expect(cleanLine('"Turn **Tempo** off, it isn’t smart"')).toBe('Turn Tempo off, it isn’t smart')
  expect(cleanLine('word '.repeat(40)).length).toBeLessThanOrEqual(90)
  expect(cleanLine(42)).toBe('')
})

it('written once per message and language, kept; nothing when the model gives nothing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-'))
  let calls = 0
  const q = new QuoteLines(path.join(dir, 'q.json'), async () => (calls++, '{"line":"Coupe Tempo, il n’est pas malin"}'))
  expect(await q.get('m1', 'vire tempo tempo est pas smart psk', 'fr')).toBe('Coupe Tempo, il n’est pas malin')
  expect(await q.get('m1', 'vire tempo tempo est pas smart psk', 'fr')).toBe('Coupe Tempo, il n’est pas malin')
  expect(calls).toBe(1)
  const none = new QuoteLines(path.join(dir, 'n.json'), async () => '{}')
  expect(await none.get('m2', 'hello', 'en')).toBeNull()
})
