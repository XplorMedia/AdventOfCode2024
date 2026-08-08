/**
 * Typo tolerance for the item search.
 *
 * The budget is deliberately tight and scales with query length: a stray letter
 * in "drill" should still find the drill, but one edit on a two-letter query
 * matches half the alphabet. Fuzzy hits are also scored well below exact and
 * prefix hits, so a well-typed query is never polluted by near-misses.
 */

/** Edits allowed for a query token of this length. */
export function allowedEdits(token: string): number {
  if (token.length <= 2) return 0
  if (token.length <= 5) return 1
  return 2
}

/**
 * Levenshtein distance, abandoned as soon as it provably exceeds `max`.
 * Returns null when the strings are further apart than that - callers only ever
 * care whether it's within budget, so there's no point finishing the matrix.
 */
export function boundedEditDistance(a: string, b: string, max: number): number | null {
  if (a === b) return 0
  if (max < 0) return null
  // Any alignment must pay at least one edit per length difference.
  if (Math.abs(a.length - b.length) > max) return null
  if (a.length === 0) return b.length <= max ? b.length : null
  if (b.length === 0) return a.length <= max ? a.length : null

  let previous = new Array<number>(b.length + 1)
  let current = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j += 1) previous[j] = j

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i
    let rowMin = current[0]

    for (let j = 1; j <= b.length; j += 1) {
      const substitution = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(
        previous[j] + 1, // delete
        current[j - 1] + 1, // insert
        previous[j - 1] + substitution,
      )
      if (current[j] < rowMin) rowMin = current[j]
    }

    // Every later row is >= this row's minimum, so we can stop here.
    if (rowMin > max) return null

    const swap = previous
    previous = current
    current = swap
  }

  const distance = previous[b.length]
  return distance <= max ? distance : null
}

/** True when `token` is plausibly a mistyping of `candidate`. */
export function isTypoOf(token: string, candidate: string): boolean {
  const budget = allowedEdits(token)
  if (budget === 0) return false
  return boundedEditDistance(token, candidate, budget) !== null
}

/**
 * Best fuzzy match of `token` against a field: tried against the whole field and
 * against each of its words. Returns the edit distance, or null for no match.
 *
 * Matching the whole field is what lets a dropped space work - "dinnerplates"
 * is one edit from "dinner plates", though it's nowhere near either word alone.
 */
export function fuzzyFieldDistance(token: string, field: string, words: string[]): number | null {
  const budget = allowedEdits(token)
  if (budget === 0) return null

  let best: number | null = boundedEditDistance(token, field, budget)
  for (const word of words) {
    const distance = boundedEditDistance(token, word, budget)
    if (distance !== null && (best === null || distance < best)) best = distance
  }
  return best
}
