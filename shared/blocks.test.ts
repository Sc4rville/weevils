// The pictures weevboss writes as plain lines (r1426, shared/blocks.ts): what the app reads from them.
import { describe, expect, it } from 'vitest'
import { cardLink, drawable, meterValue, parseBlock } from './blocks.ts'

describe('a picture written as lines', () => {
  it('reads one item per line, its mark first, its cells split by « | »', () => {
    expect(parseBlock('✓ Mac Apple Silicon | install passes | tested tonight\n! Mac Intel | ~1 h install\n\n· Real Mac | not tried yet')).toEqual([
      { mark: 'ok', cells: ['Mac Apple Silicon', 'install passes', 'tested tonight'] },
      { mark: 'warn', cells: ['Mac Intel', '~1 h install'] },
      { mark: 'todo', cells: ['Real Mac', 'not tried yet'] },
    ])
    // A table's outer pipes and its rule are not items; « ⚠️ » is « ! ».
    expect(parseBlock('| a | b |\n|---|---|\n⚠️ c | d')).toEqual([{ cells: ['a', 'b'] }, { mark: 'warn', cells: ['c', 'd'] }])
    // A word that starts like a mark is not one.
    expect(parseBlock('!important | x')[0]).toEqual({ cells: ['!important', 'x'] })
  })

  it('fills a meter from a percentage, a fraction or a share', () => {
    expect(meterValue('79 %')).toBeCloseTo(0.79)
    expect(meterValue('3/5')).toBeCloseTo(0.6)
    expect(meterValue('0,4')).toBeCloseTo(0.4)
    expect(meterValue('120%')).toBe(1)
    expect(meterValue('Fri 17:00')).toBeUndefined()
  })

  it('a card is a link, and a block of cards is drawn only when every line holds one', () => {
    expect(cardLink({ cells: ['[Tempo](/#s=1a2b3c4d)', 'the reset date'] })).toEqual({ label: 'Tempo', href: '/#s=1a2b3c4d', note: 'the reset date' })
    expect(cardLink({ cells: ['https://next.example.com — the preview'] })).toEqual({ label: 'https://next.example.com', href: 'https://next.example.com', note: 'the preview' })
    expect(drawable('cards', parseBlock('[a](/#s=x)\njust words'))).toBe(false)
    expect(drawable('compare', parseBlock('words | 75 | 30'))).toBe(true)
    expect(drawable('status', parseBlock('\n'))).toBe(false)
  })
})
