import { useId, useState } from 'react'
import { normaliseHex } from '../lib/colour'

interface Props {
  value: string
  label: string                      // accessible name, e.g. "Hex for Ivory linen"
  onCommit: (hex: string) => void    // only ever called with a valid "#rrggbb"
}

/**
 * A colour code field: type or paste any form (#FFAA00, ffaa00, fa0), commit on Enter or blur.
 * Invalid input is flagged inline and never committed. The swatch opens the system picker.
 */
export function HexField({ value, label, onCommit }: Props) {
  const [draft, setDraft] = useState<string | null>(null)   // null = showing the saved value
  const errorId = useId()
  const shown = draft ?? value
  const parsed = normaliseHex(shown)
  const invalid = draft !== null && parsed === null

  const commit = () => {
    if (draft === null) return
    if (parsed) {
      if (parsed !== value.toLowerCase()) onCommit(parsed)
      setDraft(null)
    }
  }

  return (
    <span className="hex">
      <input
        type="color"
        className="hex-swatch"
        value={parsed ?? value.toLowerCase()}
        aria-label={`${label}: pick a colour`}
        onChange={(e) => onCommit(e.target.value)}
      />
      <input
        type="text"
        className="hex-text"
        value={shown}
        spellCheck={false}
        autoComplete="off"
        aria-label={label}
        aria-invalid={invalid}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setDraft(null)
        }}
      />
      {invalid && <span id={errorId} className="hex-error">Use a colour code like #e9e3d8</span>}
    </span>
  )
}
