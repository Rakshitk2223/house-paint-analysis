import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { shareMode } from '../lib/share'
import { OTHER_FAMILY, bookThemes, favThemes, paintCodes, favouritesText, stepTheme, stepVariant, stripOf, themeIndex, themesOf, variantLabel, type Theme } from '../lib/looks'
import type { DoorColour, Scheme } from '../lib/types'
import { doorLabel } from '../lib/doors'
import type { SaveState } from '../state/useProject'
import { LookPicker, PICKER_ID } from './LookPicker'
import './TopBar.css'

/** Favourites live in App (localStorage); the bar shows the heart, the filter and the counts. */
export interface Favourites {
  ids: ReadonlySet<string>
  only: boolean                    // the filter is on: steppers and picker show favourites only
  onOnly: (on: boolean) => void
  onToggle: (id: string) => void
}

/** Shade cards: picking one shows only the themes built from it. Off whenever favourites are on, and the reverse. */
export interface Books {
  list: string[]
  current: string | null
  onBook: (book: string | null) => void
}

/** Door colours: one picked here paints the doors in every look (and on Original). */
export interface Doors {
  list: DoorColour[]
  current: DoorColour | null
  scheme: Scheme | null   // the look on screen: matched doors take their colour from it
  onDoor: (key: string | null) => void
}

interface Props {
  schemes: Scheme[]
  books: Books
  doors: Doors
  lookId: string | null
  onLook: (id: string | null) => void
  favs: Favourites
  holding: boolean
  onHold: (on: boolean) => void
  save: SaveState
  onRetry: () => void
  details: boolean
  onDetails: (on: boolean) => void
}

export function TopBar({ schemes, books, doors, lookId, onLook, favs, holding, onHold, save, onRetry, details, onDetails }: Props) {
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
    <header className="topbar" ref={ref} data-share={shareMode() || undefined}>
      <h1 className="topbar-name">{shareMode() ? 'House paint: pick your favourite' : 'House paint'}</h1>
      <LookBar schemes={schemes} book={books.current} onBook={books.onBook} doors={doors} lookId={lookId} onLook={onLook} favs={favs} />
      <div className="topbar-end">
        {books.list.length > 0 && (
          <select
            className="btn book-filter"
            aria-label="Shade card"
            title="Show only the themes built from one shade card"
            value={books.current ?? ''}
            onChange={(e) => books.onBook(e.target.value || null)}
          >
            <option value="">All themes</option>
            {books.list.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        )}
        {doors.list.length > 0 && (
          <select
            className="btn door-filter"
            aria-label="Door colour"
            title={doors.current?.note ?? 'Paint the doors: matched to the look, or one fixed colour'}
            value={doors.current?.key ?? ''}
            onChange={(e) => doors.onDoor(e.target.value || null)}
          >
            <option value="">Doors: as now</option>
            {doors.list.map((d) => <option key={d.key} value={d.key}>{`Doors: ${doorLabel(d, doors.scheme)}`}</option>)}
          </select>
        )}
        <button
          type="button"
          className="btn fav-filter"
          aria-pressed={favs.only}
          disabled={!favs.only && favs.ids.size === 0}
          title={favs.only ? 'Show every theme again' : favs.ids.size ? 'Show only your favourites' : 'Heart a look (or press F) to add it to your favourites'}
          onClick={() => favs.onOnly(!favs.only)}
          aria-label={favs.only ? 'Show all' : `Favourites (${favs.ids.size})`}
        >
          {favs.only ? 'Show all' : (
            <>
              <span className="label-wide">Favourites <span className="fav-count">({favs.ids.size})</span></span>
              <span className="label-narrow" aria-hidden="true">♥ <span className="fav-count">{favs.ids.size}</span></span>
            </>
          )}
        </button>
        {favs.only && <CopyFavourites text={favouritesText(themesOf(schemes), favs.ids)} />}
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

function LookBar({ schemes, book, onBook, doors, lookId, onLook, favs }: Pick<Props, 'schemes' | 'lookId' | 'onLook' | 'favs' | 'doors'> & {
  book: string | null
  onBook: (book: string | null) => void
}) {
  const popRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const allThemes = useMemo(() => themesOf(schemes), [schemes])
  const themes = useMemo(
    () => (favs.only ? favThemes(allThemes, favs.ids) : book ? bookThemes(allThemes, book) : allThemes),
    [favs.only, favs.ids, book, allThemes],
  )
  const filtered = favs.only || book !== null   // a filter is on: ‹ › skip Original, like favourites always did
  const scheme = schemes.find((s) => s.id === lookId) ?? null
  const at = themeIndex(themes, lookId)
  const theme = themes[at] as Theme | undefined
  const hasLooks = schemes.length > 0
  const step = useCallback((by: number) => onLook(stepTheme(themes, lookId, by, !filtered)), [themes, lookId, onLook, filtered])
  const { onToggle } = favs
  const stepVar = useCallback((by: number) => onLook(stepVariant(themes, lookId, by)), [themes, lookId, onLook])

  // [ ] flip themes, , . flip variants and F hearts the look, from anywhere, unless a field (or the fix brush) claimed the key first.
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.closest('input, textarea, select, [contenteditable]')
    const heart = () => { if (lookId !== null) onToggle(lookId) }
    const keys: Record<string, () => void> = { '[': () => step(-1), ']': () => step(1), ',': () => stepVar(-1), '.': () => stepVar(1), f: heart, F: heart }
    const key = (e: globalThis.KeyboardEvent) => {
      if (!(e.key in keys) || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
      e.preventDefault()
      keys[e.key]()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [step, stepVar, lookId, onToggle])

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
        title={scheme ? `${scheme.name}\n${paintCodes(scheme)}\nClick to see every theme` : 'Click to see every theme'}
      >
        <span className="look-chip" aria-hidden="true">
          {scheme && stripOf(scheme).map((hex) => <span key={hex} style={{ background: hex }} />)}
        </span>
        <span className="look-family">{theme ? (theme.name === OTHER_FAMILY ? 'Look' : theme.name) : `${themes.length} themes`}</span>
        <span
          className="look-count"
          aria-label={`${favs.only ? 'Favourite theme' : 'Theme'} ${at === -1 ? '–' : at + 1} of ${themes.length}`}
        >
          {favs.only && 'Fav '}{at === -1 ? '–' : at + 1} / {themes.length}
        </span>
        <span className="look-name">{scheme ? variantLabel(scheme) : 'Choose a look'}</span>
      </button>
      <button type="button" className="btn look-step look-next" aria-label="Next theme" title="Next theme ( ] )" onClick={() => step(1)}>
        <span aria-hidden="true">›</span>
      </button>
      <Variants theme={theme} lookId={lookId} onLook={onLook} isFav={lookId !== null && favs.ids.has(lookId)} onFav={onToggle} />
      <LookPicker
        themes={themes}
        lookId={lookId}
        onLook={onLook}
        popRef={popRef}
        favourites={favs.only ? { text: favouritesText(allThemes, favs.ids), count: favs.ids.size, onShowAll: () => favs.onOnly(false) } : null}
        book={book && !favs.only ? { name: book, onShowAll: () => onBook(null) } : null}
        doors={doors}
      />
    </div>
  )
}

/** The current theme's variants as a second stepper: ‹ [Variant, name, 2 / 6] ›, wrapping at both ends like the themes. */
function Variants({ theme, lookId, onLook, isFav, onFav }: {
  theme: Theme | undefined
  lookId: string | null
  onLook: (id: string | null) => void
  isFav: boolean
  onFav: (id: string) => void
}) {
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
        {current && (
          <button
            type="button"
            className="fav-heart"
            aria-pressed={isFav}
            aria-label={`Favourite: ${theme!.name === OTHER_FAMILY ? current.name : `${theme!.name}, ${variantLabel(current)}`}`}
            title={isFav ? 'Remove from your favourites ( F )' : 'Add to your favourites ( F )'}
            onClick={() => onFav(current.id)}
          >
            <span aria-hidden="true">{isFav ? '♥' : '♡'}</span>
          </button>
        )}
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
      aria-label="Hold for before"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onHold(true) }}
      onPointerUp={() => onHold(false)}
      onPointerCancel={() => onHold(false)}
      onKeyDown={keyHold(true)}
      onKeyUp={keyHold(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="label-wide">Hold for before</span>
      <span className="label-narrow">Before</span>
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

/** Copies the favourites (theme, variant, shade names and codes) to paste into a chat. If the browser refuses, the theme
 *  picker opens: its head shows the same list in a box to copy by hand. */
function CopyFavourites({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(t)
  }, [copied])
  const copy = () => navigator.clipboard.writeText(text).then(
    () => setCopied(true),
    () => document.getElementById(PICKER_ID)?.showPopover(),
  )
  return (
    <button type="button" className="btn copy-favs" onClick={() => void copy()} title="Copy your favourites with their shade codes, to paste in a message">
      <span aria-live="polite">{copied ? 'Copied' : 'Copy list'}</span>
    </button>
  )
}
