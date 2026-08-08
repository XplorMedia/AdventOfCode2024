/**
 * Feet-and-inches parsing and formatting. The app stores inches; this module is
 * the only place that knows humans measure storage units in feet.
 */

const FEET = /(-?\d+(?:\.\d+)?)\s*(?:'|ft\b|feet\b|foot\b)/
const INCHES = /(-?\d+(?:\.\d+)?)\s*(?:"|''|in\b|inch\b|inches\b)/
const BARE = /^\s*(-?\d+(?:\.\d+)?)\s*$/

/** Rewrite `6 1/2` and `1/2` as decimals so the unit regexes see plain numbers. */
function expandFractions(input: string): string {
  return input
    .replace(/(\d+)\s+(\d+)\/(\d+)/g, (_m, whole, num, den) =>
      String(Number(whole) + Number(num) / Number(den)),
    )
    .replace(/(?<![\d.])(\d+)\/(\d+)/g, (_m, num, den) => String(Number(num) / Number(den)))
}

/**
 * Parse a length into inches. Accepts `30`, `30in`, `30"`, `2'6`, `2' 6"`,
 * `2ft 6in`, `2.5'`, `6 1/2"`. Returns null on anything it can't fully consume,
 * so a typo never silently becomes a zero-inch box.
 */
export function parseLength(input: string): number | null {
  let rest = expandFractions(input.trim().toLowerCase())
  if (!rest) return null

  let total = 0
  let matched = false

  const feet = rest.match(FEET)
  if (feet) {
    total += Number(feet[1]) * 12
    matched = true
    rest = rest.replace(feet[0], ' ')
  }

  const inches = rest.match(INCHES)
  if (inches) {
    total += Number(inches[1])
    matched = true
    rest = rest.replace(inches[0], ' ')
  }

  const bare = rest.match(BARE)
  if (bare) {
    total += Number(bare[1])
    matched = true
    rest = ''
  }

  if (rest.trim() !== '') return null
  if (!matched || !Number.isFinite(total)) return null
  return total
}

const HALF = '½'

/** Render inches the way a tape measure reads: `4' 6½"`, `18"`, `3'`. */
export function formatInches(value: number): string {
  const rounded = Math.round(value * 2) / 2
  const negative = rounded < 0
  const abs = Math.abs(rounded)

  const feet = Math.floor(abs / 12)
  const inches = abs - feet * 12
  const whole = Math.floor(inches)
  const half = inches - whole >= 0.5

  const inchText = `${whole === 0 && half ? '' : whole}${half ? HALF : ''}"`
  const parts: string[] = []
  if (feet > 0) parts.push(`${feet}'`)
  if (whole > 0 || half) parts.push(inchText)
  if (parts.length === 0) parts.push('0"')

  return (negative ? '-' : '') + parts.join(' ')
}

/** `8' × 10' × 8'` for a unit or box summary. */
export function formatDimensions(width: number, depth: number, height: number): string {
  return `${formatInches(width)} × ${formatInches(depth)} × ${formatInches(height)}`
}

export function formatCubicFeet(value: number): string {
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ft³`
}
