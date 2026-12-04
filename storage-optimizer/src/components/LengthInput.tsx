import { useEffect, useState } from 'react'
import { formatInches, parseLength } from '../lib/measure'
import { snap } from '../lib/geometry'

interface Props {
  label: string
  value: number
  onChange: (inches: number) => void
  min?: number
  /** Show the snapped result under the field while typing. */
  hint?: boolean
}

/**
 * Text field that accepts anything a tape measure says - `30`, `2'6"`,
 * `2ft 6in`, `18 1/2` - and reports back snapped inches. Invalid text is kept
 * on screen and flagged rather than silently discarded.
 */
export function LengthInput({ label, value, onChange, min = 0, hint = true }: Props) {
  const [text, setText] = useState(() => formatInches(value))
  const [focused, setFocused] = useState(false)

  // Follow external changes (dragging a box, switching selection) unless the
  // user is mid-edit in this very field.
  useEffect(() => {
    if (!focused) setText(formatInches(value))
  }, [value, focused])

  const parsed = parseLength(text)
  const invalid = text.trim() !== '' && parsed === null

  const commit = () => {
    const next = parseLength(text)
    if (next === null) {
      setText(formatInches(value))
      return
    }
    const snapped = Math.max(min, snap(next))
    onChange(snapped)
    setText(formatInches(snapped))
  }

  return (
    <label className={`field length-field ${invalid ? 'is-invalid' : ''}`}>
      <span className="field-label">{label}</span>
      <input
        type="text"
        inputMode="text"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          commit()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
        aria-invalid={invalid}
      />
      {hint && (
        <span className="field-hint">
          {invalid ? "Try 30, 2'6\", or 2ft 6in" : parsed !== null ? `${snap(parsed)} in` : ''}
        </span>
      )}
    </label>
  )
}
