import { useRef, type KeyboardEvent, type RefObject } from 'react'
import { OTHER_FAMILY, familyOf, lookFamilies, stripOf, toneCount, type ToneFilter } from '../lib/looks'
import type { Scheme } from '../lib/types'
import './LookPicker.css'

export const PICKER_ID = 'look-picker'

const FILTERS: [ToneFilter, string][] = [['all', 'All'], ['single', 'Single'], ['dual', 'Dual']]

interface Props {
  schemes: Scheme[]
  lookId: string | null
  onLook: (id: string | null) => void
  filter: ToneFilter
  onFilter: (f: ToneFilter) => void
  popRef: RefObject<HTMLDivElement | null>
}

/** "Terracotta & Sand – Single A" under the Terracotta & Sand heading reads as "Single A". */
function shortName(s: Scheme, family: string) {
  if (!s.name.startsWith(family)) return s.name
  return s.name.slice(family.length).replace(/^[\s–—:,-]+/, '') || s.name
}

/** Every look, grouped by colour family, as paint-strip chips. Non-modal, so the board stays live behind it. */
export function LookPicker({ schemes, lookId, onLook, filter, onFilter, popRef }: Props) {
  const families = lookFamilies(schemes, filter)
  const flat = families.flatMap(([, looks]) => looks)
  const current = flat.findIndex((s) => s.id === lookId)
  const chips = useRef<(HTMLButtonElement | null)[]>([])

  const onKey = (ev: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
    let next: number
    if (flat.length === 0) return
    if (ev.key in keys) {
      const step = keys[ev.key]
      next = current === -1 ? (step > 0 ? 0 : flat.length - 1) : (current + step + flat.length) % flat.length
    }
    else if (ev.key === 'Home') next = 0
    else if (ev.key === 'End') next = flat.length - 1
    else return
    ev.preventDefault()
    onLook(flat[next].id)
    chips.current[next]?.focus()
  }

  return (
    <div id={PICKER_ID} ref={popRef} popover="auto" className="picker" role="dialog" aria-label="Choose a look">
      <div className="picker-head">
        <h2 className="picker-title">Looks</h2>
        <div className="picker-filter" role="group" aria-label="Tone">
          {FILTERS.map(([f, label]) => (
            <button key={f} type="button" className="btn" aria-pressed={filter === f} onClick={() => onFilter(f)}>
              {label} <span className="picker-count">{toneCount(schemes, f)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn picker-close" popoverTarget={PICKER_ID} popoverTargetAction="hide">
          Close
        </button>
      </div>
      <div className="picker-body" role="radiogroup" aria-label="Look" onKeyDown={onKey}>
        {flat.length === 0 && <p className="picker-empty">No looks of this tone yet. Show All to see every look.</p>}
        {families.map(([family, looks]) => (
          <section key={family} className="picker-family" aria-label={family}>
            <h3 className="picker-family-name">{family}</h3>
            <div className="picker-chips">
              {looks.map((s) => {
                const i = flat.indexOf(s)
                const label = shortName(s, familyOf(s))
                return (
                  <button
                    key={s.id}
                    ref={(el) => { chips.current[i] = el }}
                    type="button"
                    role="radio"
                    aria-checked={s.id === lookId}
                    aria-label={family === OTHER_FAMILY ? s.name : `${family}, ${label}`}
                    tabIndex={i === Math.max(0, current) ? 0 : -1}
                    className="pick"
                    title={s.mood || undefined}
                    onClick={() => onLook(s.id)}
                  >
                    <span className="pick-strip" aria-hidden="true">
                      {stripOf(s).map((hex) => <span key={hex} style={{ background: hex }} />)}
                    </span>
                    <span className="pick-name">{label}</span>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
