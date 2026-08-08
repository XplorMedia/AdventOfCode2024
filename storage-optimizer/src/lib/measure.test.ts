import { describe, expect, it } from 'vitest'
import { formatDimensions, formatInches, parseLength } from './measure'

describe('parseLength', () => {
  it('reads bare numbers as inches', () => {
    expect(parseLength('30')).toBe(30)
    expect(parseLength(' 18.5 ')).toBe(18.5)
  })

  it('reads explicit inch units', () => {
    expect(parseLength('30in')).toBe(30)
    expect(parseLength('30"')).toBe(30)
    expect(parseLength('30 inches')).toBe(30)
  })

  it('reads feet', () => {
    expect(parseLength("10'")).toBe(120)
    expect(parseLength('10ft')).toBe(120)
    expect(parseLength('2.5 feet')).toBe(30)
  })

  it('reads combined feet and inches', () => {
    expect(parseLength(`2'6"`)).toBe(30)
    expect(parseLength(`2' 6"`)).toBe(30)
    expect(parseLength('2ft 6in')).toBe(30)
    expect(parseLength(`2'6`)).toBe(30)
  })

  it('reads fractions', () => {
    expect(parseLength('1/2')).toBe(0.5)
    expect(parseLength('18 1/2')).toBe(18.5)
    expect(parseLength(`1' 6 1/2"`)).toBe(18.5)
    expect(parseLength(`2' 6 1/2"`)).toBe(30.5)
  })

  it('rejects junk rather than guessing', () => {
    expect(parseLength('big')).toBeNull()
    expect(parseLength('30 potatoes')).toBeNull()
    expect(parseLength('')).toBeNull()
  })
})

describe('formatInches', () => {
  it('shows plain inches under a foot', () => {
    expect(formatInches(6)).toBe('6"')
    expect(formatInches(11.5)).toBe('11½"')
  })

  it('shows whole feet without an inch part', () => {
    expect(formatInches(120)).toBe("10'")
  })

  it('combines feet and inches', () => {
    expect(formatInches(30)).toBe(`2' 6"`)
    expect(formatInches(30.5)).toBe(`2' 6½"`)
  })

  it('renders a bare half inch', () => {
    expect(formatInches(0.5)).toBe('½"')
  })

  it('shows zero explicitly', () => {
    expect(formatInches(0)).toBe('0"')
  })

  it('rounds to the nearest half inch', () => {
    expect(formatInches(6.24)).toBe('6"')
    expect(formatInches(6.26)).toBe('6½"')
  })

  it('round-trips through parseLength', () => {
    for (const value of [0, 0.5, 6, 11.5, 30, 30.5, 96, 120, 247.5]) {
      expect(parseLength(formatInches(value).replace('½', ' 1/2'))).toBe(value)
    }
  })
})

describe('formatDimensions', () => {
  it('joins three lengths', () => {
    expect(formatDimensions(120, 120, 96)).toBe("10' × 10' × 8'")
  })
})
