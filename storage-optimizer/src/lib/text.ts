/**
 * Rough width of one character as a fraction of font size, measured against the
 * bold system sans. Wider than the usual 0.55 rule of thumb.
 */
const CHAR_RATIO = 0.62

/**
 * Shrink, then truncate, a label so it stays inside the space it's given. Used
 * for box labels on both maps, where a 12" box is only ~12 SVG units across and
 * a long name would otherwise spill over its neighbours.
 */
export function fitText(text: string, available: number, base: number, min: number) {
  const room = available * 0.9
  const naturalWidth = text.length * base * CHAR_RATIO
  const size = naturalWidth > room ? Math.max(min, room / (text.length * CHAR_RATIO)) : base
  const maxChars = Math.max(1, Math.floor(room / (size * CHAR_RATIO)))
  return {
    text: text.length > maxChars ? `${text.slice(0, Math.max(1, maxChars - 1))}…` : text,
    size,
  }
}
