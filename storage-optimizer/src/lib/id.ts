let counter = 0

/** Stable-enough ids without pulling in a uuid dependency. */
export function newId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  counter += 1
  return `${prefix}_${random}${counter.toString(36)}`
}
