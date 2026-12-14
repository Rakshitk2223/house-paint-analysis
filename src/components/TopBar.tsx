import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { shareMode } from '../lib/share'
import { OTHER_FAMILY, stepTheme, stepVariant, stripOf, themeIndex, themesOf, variantLabel, type Theme } from '../lib/looks'
import type { Scheme } from '../lib/types'
import type { SaveState } from '../state/useProject'
import { LookPicker, PICKER_ID } from './LookPicker'
import './TopBar.css'

interface Props {
  schemes: Scheme[]
  lookId: string | null
  onLook: (id: string | null) => void
  holding: boolean
  onHold: (on: boolean) => void
  save: SaveState
  onRetry: () => void
  details: boolean
  onDetails: (on: boolean) => void
}

export function TopBar({ schemes, lookId, onLook, holding, onHold, save, onRetry, details, onDetails }: Props) {
  const ref = useRef<HTMLElement>(null)

  // The bar is one, two or three rows depending on the width; publish where it really ends,
  // so the theme picker opens just under it instead of over its controls.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement.style
    const measure = () => root.setProperty('--topbar-bottom', `${el.getBoundingClientRect().bottom}px`)
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { ro.disconnect(); root.removeProperty('--topbar-bottom') }
  }, [])

  return (
    <header className="topbar" ref={ref}>
      <h1 className="topbar-name">{shareMode() ? 'House paint: pick your favourite' : 'House paint'}</h1>
      <LookBar schemes={schemes} lookId={lookId} onLook={onLook} />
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
        {!shareMode() && <SaveStatus save={save} onRetry={onRetry} />}
      </div>
    </header>
  )
}

function LookBar({ schemes, lookId, onLook }: Pick<Props, 'schemes' | 'lookId' | 'onLook'>) {
  const popRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const themes = useMemo(() => themesOf(schemes), [schemes])
  const scheme = schemes.find((s) => s.id === lookId) ?? null
  const at = themeIndex(themes, lookId)
  const theme = themes[at] as Theme | undefined
  const hasLooks = schemes.length > 0
  const step = useCallback((by: number) => onLook(stepTheme(themes, lookId, by)), [themes, lookId, onLook])
  const stepVar = useCallback((by: number) => onLook(stepVariant(themes, lookId, by)), [themes, lookId, onLook])

  // [ ] flip themes and , . flip variants from anywhere, unless a field (or the fix brush) claimed the key first.
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.closest('input, textarea, select, [contenteditable]')
    const keys: Record<string, () => void> = { '[': () => step(-1), ']': () => step(1), ',': () => stepVar(-1), '.': () => stepVar(1) }
    const key = (e: globalThis.KeyboardEvent) => {
      if (!(e.key in keys) || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
      e.preventDefault()
      keys[e.key]()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [step, stepVar])

  // The popover opens and closes itself (button, Escape, click outside); mirror that for aria-expanded,
  // and put focus on the current theme so the arrows flip from there.
  useEffect(() => {
    const pop = popRef.current
    if (!pop) return
    const toggle = (e: Event) => {
      const isOpen = (e as ToggleEvent).newState === 'open'
      setOpen(isOpen)
      if (isOpen) pop.querySelector<HTMLElement>('.theme-main[tabindex="0"]')?.focus()
    }
    pop.addEventListener('toggle', toggle)
    return () => pop.removeEventListener('toggle', toggle)
  }, [hasLooks])   // the picker only mounts once looks exist

  if (!hasLooks) return <span className="looks-empty">No looks written yet</span>

  // display: contents: each piece below is its own cell in the top bar's grid, so none can push another.
  return (
    <div className="lookbar">
      <button type="button" className="look look-original" aria-pressed={lookId === null} onClick={() => onLook(null)}>
        Original
      </button>
      <button type="button" className="btn look-step look-prev" aria-label="Previous theme" title="Previous theme ( [ )" onClick={() => step(-1)}>
        <span aria-hidden="true">‹</span>
      </button>
      <button
        type="button"
        className="look look-current"
        popoverTarget={PICKER_ID}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={scheme !== null}
        title={scheme ? `${scheme.name}\nClick to see every theme` : 'Click to see every theme'}
      >
        <span className="look-chip" aria-hidden="true">
          {scheme && stripOf(scheme).map((hex) => <span key={hex} style={{ background: hex }} />)}
        </span>
        <span className="look-family">{theme ? (theme.name === OTHER_FAMILY ? 'Look' : theme.name) : `${themes.length} themes`}</span>
        <span className="look-count" aria-label={at === -1 ? `${themes.length} themes` : `Theme ${at + 1} of ${themes.length}`}>
          {at === -1 ? '–' : at + 1} / {themes.length}
        </span>
        <span className="look-name">{scheme ? variantLabel(scheme) : 'Choose a look'}</span>
      </button>
      <button type="button" className="btn look-step look-next" aria-label="Next theme" title="Next theme ( ] )" onClick={() => step(1)}>
        <span aria-hidden="true">›</span>
      </button>
      <Variants theme={theme} lookId={lookId} onLook={onLook} />
      <LookPicker themes={themes} lookId={lookId} onLook={onLook} popRef={popRef} />
    </div>
  )
}

/** The current theme's variants as a second stepper: ‹ [Variant, name, 2 / 6] ›, wrapping at both ends like the themes. */
function Variants({ theme, lookId, onLook }: { theme: Theme | undefined; lookId: string | null; onLook: (id: string | null) => void }) {
  const variants = theme?.variants ?? []
  const at = variants.findIndex((s) => s.id === lookId)
  const current = variants[at]
  const many = variants.length > 1
  const step = (by: number) => onLook(variants[(at + by + variants.length) % variants.length].id)
  return (
    <div className="variants" role="group" aria-label="Variant">
      <button type="button" className="btn variant-step" aria-label="Previous variant" title="Previous variant ( , )" disabled={!many} onClick={() => step(-1)}>
        <span aria-hidden="true">‹</span>
      </button>
      <div className="variant-current" title={current ? `${variantLabel(current)}\nVariants of this theme ( , and . )` : undefined}>
        <span className="variant-label">Variant</span>
        <span className="variant-count" aria-label={current ? `${at + 1} of ${variants.length}` : undefined}>
          {current ? `${at + 1} / ${variants.length}` : '–'}
        </span>
        <span className="variant-name" aria-live="polite">{current ? variantLabel(current) : 'None on Original'}</span>
      </div>
      <button type="button" className="btn variant-step" aria-label="Next variant" title="Next variant ( . )" disabled={!many} onClick={() => step(1)}>
        <span aria-hidden="true">›</span>
      </button>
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
