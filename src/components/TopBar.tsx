import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { OTHER_FAMILY, familyOf, lookOrder, shortName, stepLook, stripOf, usableFilter, type ToneFilter } from '../lib/looks'
import type { Scheme } from '../lib/types'
import type { SaveState } from '../state/useProject'
import { LookPicker, PICKER_ID } from './LookPicker'
import './TopBar.css'

interface Props {
  schemes: Scheme[]
  lookId: string | null
  onLook: (id: string | null) => void
  filter: ToneFilter
  onFilter: (f: ToneFilter) => void
  holding: boolean
  onHold: (on: boolean) => void
  save: SaveState
  onRetry: () => void
  details: boolean
  onDetails: (on: boolean) => void
}

export function TopBar({ schemes, lookId, onLook, filter, onFilter, holding, onHold, save, onRetry, details, onDetails }: Props) {
  return (
    <header className="topbar">
      <h1 className="topbar-name">House paint</h1>
      <LookBar schemes={schemes} lookId={lookId} onLook={onLook} filter={filter} onFilter={onFilter} />
      <div className="topbar-end">
        <BeforeButton holding={holding} onHold={onHold} disabled={lookId === null} />
        <button
          type="button"
          className="btn"
          aria-pressed={details}
          title="The look's shade names, codes and where each colour goes"
          onClick={() => onDetails(!details)}
        >
          Details
        </button>
        <SaveStatus save={save} onRetry={onRetry} />
      </div>
    </header>
  )
}

function LookBar({ schemes, lookId, onLook, filter: saved, onFilter }: Pick<Props, 'schemes' | 'lookId' | 'onLook' | 'filter' | 'onFilter'>) {
  const filter = usableFilter(schemes, saved)
  const popRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const scheme = schemes.find((s) => s.id === lookId) ?? null
  const hasLooks = schemes.length > 0
  const step = useCallback((by: number) => onLook(stepLook(schemes, filter, lookId, by)), [schemes, filter, lookId, onLook])

  // [ and ] flip through the looks from anywhere, unless a field (or the fix brush) claimed the key first.
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.closest('input, textarea, select, [contenteditable]')
    const key = (e: globalThis.KeyboardEvent) => {
      if ((e.key !== '[' && e.key !== ']') || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
      e.preventDefault()
      step(e.key === ']' ? 1 : -1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [step])

  // The popover opens and closes itself (button, Escape, click outside); mirror that for aria-expanded,
  // and put focus on the current look so the arrows flip from there.
  useEffect(() => {
    const pop = popRef.current
    if (!pop) return
    const toggle = (e: Event) => {
      const isOpen = (e as ToggleEvent).newState === 'open'
      setOpen(isOpen)
      if (isOpen) pop.querySelector<HTMLElement>('.pick[tabindex="0"]')?.focus()
    }
    pop.addEventListener('toggle', toggle)
    return () => pop.removeEventListener('toggle', toggle)
  }, [hasLooks])   // the picker only mounts once looks exist

  if (!hasLooks) return <span className="looks-empty">No looks written yet</span>

  const order = lookOrder(schemes, filter).slice(1)   // the looks, without Original
  const at = order.indexOf(lookId)

  // display: contents: each piece below is its own cell in the top bar's grid, so none can push another.
  return (
    <div className="lookbar">
      <button type="button" className="look look-original" aria-pressed={lookId === null} onClick={() => onLook(null)}>
        Original
      </button>
      <button type="button" className="btn look-step look-prev" aria-label="Previous look" title="Previous look ( [ )" onClick={() => step(-1)}>
        <span aria-hidden="true">‹</span>
      </button>
      <button
        type="button"
        className="look look-current"
        popoverTarget={PICKER_ID}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={scheme !== null}
        title={scheme ? `${scheme.name}\nClick to see every look` : 'Click to see every look'}
      >
        <span className="look-chip" aria-hidden="true">
          {scheme && stripOf(scheme).map((hex) => <span key={hex} style={{ background: hex }} />)}
        </span>
        <span className="look-family">{scheme ? (familyOf(scheme) === OTHER_FAMILY ? 'Look' : familyOf(scheme)) : `${schemes.length} looks`}</span>
        <span className="look-name">{scheme ? shortName(scheme) : 'Choose a look'}</span>
      </button>
      <button type="button" className="btn look-step look-next" aria-label="Next look" title="Next look ( ] )" onClick={() => step(1)}>
        <span aria-hidden="true">›</span>
      </button>
      <span className="look-count" aria-label={at === -1 ? `${order.length} looks` : `Look ${at + 1} of ${order.length}`}>
        {at === -1 ? '–' : at + 1} / {order.length}
      </span>
      <LookPicker schemes={schemes} lookId={lookId} onLook={onLook} filter={filter} onFilter={onFilter} popRef={popRef} />
    </div>
  )
}

/** Hold (mouse, touch, Space/Enter, or the B key anywhere) to see the photos as taken. */
function BeforeButton({ holding, onHold, disabled }: { holding: boolean; onHold: (on: boolean) => void; disabled: boolean }) {
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.closest('input, textarea, select, [contenteditable]')
    const down = (e: globalThis.KeyboardEvent) => {
      if ((e.key === 'b' || e.key === 'B') && !e.repeat && !e.metaKey && !e.ctrlKey && !typing(e.target)) onHold(true)
    }
    const up = (e: globalThis.KeyboardEvent) => { if (e.key === 'b' || e.key === 'B') onHold(false) }
    const off = () => onHold(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', off)
    }
  }, [onHold])

  const keyHold = (on: boolean) => (e: KeyboardEvent) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (!e.repeat) onHold(on)
  }

  return (
    <button
      type="button"
      className="btn before"
      aria-pressed={holding}
      disabled={disabled}
      title="Hold to see the photos as taken (or hold B)"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onHold(true) }}
      onPointerUp={() => onHold(false)}
      onPointerCancel={() => onHold(false)}
      onKeyDown={keyHold(true)}
      onKeyUp={keyHold(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      Hold for before
    </button>
  )
}

function SaveStatus({ save, onRetry }: { save: SaveState; onRetry: () => void }) {
  if (save.kind === 'error') {
    return (
      <div className="save save-error" role="alert">
        <span className="save-label">Not saved</span>
        <span className="save-detail">{save.message}</span>
        <button type="button" className="btn" onClick={onRetry}>Retry save</button>
      </div>
    )
  }
  const label = { saved: 'Saved', pending: 'Unsaved changes', saving: 'Saving…' }[save.kind]
  return <div className="save" role="status" aria-live="polite">{label}</div>
}
