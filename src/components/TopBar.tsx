import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { Scheme } from '../lib/types'
import type { SaveState } from '../state/useProject'
import './TopBar.css'

interface Props {
  schemes: Scheme[]
  lookId: string | null
  onLook: (id: string | null) => void
  holding: boolean
  onHold: (on: boolean) => void
  save: SaveState
  onRetry: () => void
}

export function TopBar({ schemes, lookId, onLook, holding, onHold, save, onRetry }: Props) {
  return (
    <header className="topbar">
      <h1 className="topbar-name">House paint</h1>
      <LookSwitcher schemes={schemes} lookId={lookId} onLook={onLook} />
      <div className="topbar-end">
        <BeforeButton holding={holding} onHold={onHold} disabled={lookId === null} />
        <SaveStatus save={save} onRetry={onRetry} />
      </div>
    </header>
  )
}

function LookSwitcher({ schemes, lookId, onLook }: Pick<Props, 'schemes' | 'lookId' | 'onLook'>) {
  const looks: { id: string | null; name: string; hexes: string[] }[] = [
    { id: null, name: 'Original', hexes: [] },
    ...schemes.map((s) => ({ id: s.id, name: s.name, hexes: s.palette.map((c) => c.hex) })),
  ]
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const current = Math.max(0, looks.findIndex((l) => l.id === lookId))

  // Radio-group keyboard pattern: arrows move and select.
  const onKey = (ev: KeyboardEvent) => {
    const step = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    ev.preventDefault()
    const next = (current + step + looks.length) % looks.length
    onLook(looks[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div className="looks" role="radiogroup" aria-label="Look" onKeyDown={onKey}>
      {looks.map((l, i) => (
        <button
          key={l.id ?? 'original'}
          ref={(el) => { refs.current[i] = el }}
          type="button"
          role="radio"
          aria-checked={i === current}
          tabIndex={i === current ? 0 : -1}
          className="look"
          onClick={() => onLook(l.id)}
        >
          <span className="look-name">{l.name}</span>
          {l.hexes.length > 0 && (
            <span className="look-strip" aria-hidden="true">
              {l.hexes.slice(0, 6).map((hex, j) => <span key={j} style={{ background: hex }} />)}
            </span>
          )}
        </button>
      ))}
      {schemes.length === 0 && <span className="looks-empty">No looks written yet</span>}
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
