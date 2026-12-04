import { describe, expect, it } from 'vitest'
import { allowedEdits, boundedEditDistance, fuzzyFieldDistance, isTypoOf } from './fuzzy'

describe('allowedEdits', () => {
  it('allows nothing for very short queries', () => {
    // One edit on "tv" would reach "to", "ty", "av"... - most of the alphabet.
    expect(allowedEdits('a')).toBe(0)
    expect(allowedEdits('tv')).toBe(0)
  })

  it('allows one edit for short words', () => {
    expect(allowedEdits('saw')).toBe(1)
    expect(allowedEdits('drill')).toBe(1)
  })

  it('allows two edits once a word is long enough to afford them', () => {
    expect(allowedEdits('christmas')).toBe(2)
  })
})

describe('boundedEditDistance', () => {
  it('is zero for identical strings', () => {
    expect(boundedEditDistance('drill', 'drill', 2)).toBe(0)
  })

  it('counts a deletion, insertion and substitution alike', () => {
    expect(boundedEditDistance('drll', 'drill', 2)).toBe(1)
    expect(boundedEditDistance('driill', 'drill', 2)).toBe(1)
    expect(boundedEditDistance('drall', 'drill', 2)).toBe(1)
  })

  it('counts a transposition as two edits', () => {
    // Plain Levenshtein, not Damerau - a swap is a delete plus an insert.
    expect(boundedEditDistance('dirll', 'drill', 2)).toBe(2)
  })

  it('gives up rather than reporting a distance over budget', () => {
    expect(boundedEditDistance('hammer', 'drill', 2)).toBeNull()
    expect(boundedEditDistance('drill', 'drills', 0)).toBeNull()
  })

  it('rejects on length difference without doing the work', () => {
    expect(boundedEditDistance('a', 'abcdefghij', 2)).toBeNull()
  })

  it('handles empty strings', () => {
    expect(boundedEditDistance('', '', 1)).toBe(0)
    expect(boundedEditDistance('', 'ab', 2)).toBe(2)
    expect(boundedEditDistance('ab', '', 1)).toBeNull()
  })

  it('is symmetric', () => {
    expect(boundedEditDistance('skilet', 'skillet', 2)).toBe(
      boundedEditDistance('skillet', 'skilet', 2),
    )
  })
})

describe('isTypoOf', () => {
  it('forgives the typos people actually make', () => {
    expect(isTypoOf('drll', 'drill')).toBe(true)
    expect(isTypoOf('skilet', 'skillet')).toBe(true)
    expect(isTypoOf('chrismas', 'christmas')).toBe(true)
  })

  it('refuses to connect genuinely different words', () => {
    expect(isTypoOf('drill', 'hammer')).toBe(false)
    expect(isTypoOf('plates', 'blankets')).toBe(false)
  })

  it('never fuzzes a query too short to be distinctive', () => {
    expect(isTypoOf('tv', 'ty')).toBe(false)
  })

  it('does not treat an abbreviation as a typo', () => {
    // "xmas" is a synonym, not a misspelling - four edits from "christmas".
    expect(isTypoOf('xmas', 'christmas')).toBe(false)
  })
})

describe('fuzzyFieldDistance', () => {
  const field = 'dinner plates'
  const words = ['dinner', 'plates']

  it('matches a single word inside the field', () => {
    expect(fuzzyFieldDistance('plaates', field, words)).toBe(1)
  })

  it('matches the whole field, which is how a dropped space works', () => {
    expect(fuzzyFieldDistance('dinnerplates', field, words)).toBe(1)
  })

  it('returns the closest of the available matches', () => {
    expect(fuzzyFieldDistance('dinner', field, words)).toBe(0)
  })

  it('returns null when nothing is close', () => {
    expect(fuzzyFieldDistance('hammer', field, words)).toBeNull()
  })
})
