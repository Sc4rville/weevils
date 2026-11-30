import { describe, expect, it } from 'vitest'
import { findIn, fold } from './find.tsx'

describe('find in the thread', () => {
  it('folds case and accents, and knows where each char came from', () => {
    expect(fold('Été').text).toBe('ete')
    expect(fold('Été').at).toEqual([0, 1, 2])
  })
  it('finds every place, in each text, in the original strings', () => {
    expect(findIn(['Le thème Été', 'pas ici', 'ETE et été'], 'ete')).toEqual([[0, 9, 12], [2, 0, 3], [2, 7, 10]])
    expect(findIn(['abc'], '  ')).toEqual([])
    expect(findIn(['aaaa'], 'aa')).toEqual([[0, 0, 2], [0, 2, 4]])
  })
})
