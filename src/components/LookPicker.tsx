import { useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { OTHER_FAMILY, paintsOf, stripOf, variantLabel, type Theme } from '../lib/looks'
import type { Doors } from './TopBar'
import { doorPaint } from '../lib/doors'
import './LookPicker.css'

export const PICKER_ID = 'look-picker'

interface Props {
  themes: Theme[]
  lookId: string | null
  onLook: (id: string | null) => void
  popRef: RefObject<HTMLDivElement | null>
  favourites: { text: string; count: number; onShowAll: () => void } | null   // set while the favourites filter is on
  book: { name: string; onShowAll: () => void } | null                        // set while one shade card is picked
  doors: Doors
}

/** One card per theme: its main variant's strip, then the variants as chips. Non-modal, so the board stays live behind it. */
export function LookPicker({ themes, lookId, onLook, popRef, favourites, book, doors }: Props) {
  const current = themes.findIndex((t) => t.variants.some((s) => s.id === lookId))
  const mains = useRef<(HTMLButtonElement | null)[]>([])

  // Arrows, Home and End move between themes (landing on each one's main variant), like ‹ ›.
  const onKey = (ev: KeyboardEvent) => {
    if (!(ev.target instanceof HTMLElement) || !ev.target.classList.contains('theme-main')) return
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
    let next: number
    if (ev.key in keys) {
      const step = keys[ev.key]
      next = current === -1 ? (step > 0 ? 0 : themes.length - 1) : (current + step + themes.length) % themes.length
    }
    else if (ev.key === 'Home') next = 0
    else if (ev.key === 'End') next = themes.length - 1
    else return
    ev.preventDefault()
    onLook(themes[next].main.id)
    mains.current[next]?.focus()
  }

  return (
    <div id={PICKER_ID} ref={popRef} popover="auto" className="picker" role="dialog" aria-label="Choose a theme">
      <div className={`picker-head${favourites ? ' picker-head-fav' : ''}`}>
        {favourites ? (
          <>
            <h2 className="picker-title">Favourites</h2>
            <p className="picker-hint">Only the looks you hearted. Copy the list to send it on.</p>
            <CopyList text={favourites.text} count={favourites.count} />
            <button type="button" className="btn" onClick={favourites.onShowAll}>Show all</button>
          </>
        ) : book ? (
          <>
            <h2 className="picker-title">{book.name}</h2>
            <p className="picker-hint">Only the themes built from your picks from this card.</p>
            <button type="button" className="btn" onClick={book.onShowAll}>Show all</button>
          </>
        ) : (
          <>
            <h2 className="picker-title">Themes</h2>
            <p className="picker-hint">A card opens its main variant; the chips under it pick another.</p>
          </>
        )}
        {doors.list.length > 0 && <DoorPicker doors={doors} />}
        <button type="button" className="btn picker-close" popoverTarget={PICKER_ID} popoverTargetAction="hide">
          Close
        </button>
      </div>
      <div className="picker-body" onKeyDown={onKey}>
        {themes.map((t, i) => {
          const isCurrent = i === current
          const name = t.name === OTHER_FAMILY ? t.main.name : t.name
          const many = t.variants.length > 1
          return (
            <section key={t.key} className="theme-card" aria-label={name} data-current={isCurrent || undefined}>
              <button
                ref={(el) => { mains.current[i] = el }}
                type="button"
                className="theme-main"
                aria-pressed={isCurrent}
                tabIndex={i === Math.max(0, current) ? 0 : -1}
                title={[t.main.name, t.main.mood].filter(Boolean).join('\n')}
                onClick={() => onLook(t.main.id)}
              >
                <span className="pick-strip" aria-hidden="true">
                  {stripOf(t.main).map((hex) => <span key={hex} style={{ background: hex }} />)}
                </span>
                <span className="theme-name">{name}</span>
                <span className="theme-meta">{many ? `${t.variants.length} variants` : variantLabel(t.main)}</span>
              </button>
              <ul className="theme-paints" aria-label={`Paints in ${name}`}>
                {paintsOf(t).map((c) => (
                  <li key={c.code ?? c.hex}>
                    <span className="theme-paint-chip" aria-hidden="true" style={{ background: c.hex }} />
                    <span className="theme-paint-name">{c.name}</span>
                    <span className="theme-paint-code">{c.code ?? 'no code'}</span>
                  </li>
                ))}
              </ul>
              {many && (
                <div className="theme-variants" role="group" aria-label={`Variants of ${name}`}>
                  {t.variants.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="pick"
                      aria-pressed={s.id === lookId}
                      tabIndex={isCurrent ? 0 : -1}
                      title={s.name}
                      onClick={() => onLook(s.id)}
                    >
                      <span className="pick-strip" aria-hidden="true">
                        {stripOf(s).map((hex) => <span key={hex} style={{ background: hex }} />)}
                      </span>
                      <span className="pick-name">{variantLabel(s)}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}

/** Copies the favourites as plain lines, ready to paste into a chat. If the browser refuses, the text is shown to copy by hand. */
function CopyList({ text, count }: { text: string; count: number }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const copy = () => navigator.clipboard.writeText(text).then(() => setState('copied'), () => setState('manual'))
  return (
    <>
      <button type="button" className="btn" onClick={() => void copy()}>Copy list</button>
      <span className="picker-copied" role="status">
        {state === 'copied' && `Copied ${count} ${count === 1 ? 'line' : 'lines'}. Paste it in a message.`}
      </span>
      {state === 'manual' && (
        <textarea
          className="picker-copy-text"
          readOnly
          aria-label="Your favourites, to copy"
          value={text}
          rows={Math.min(count, 6)}
          ref={(el) => el?.select()}
        />
      )}
    </>
  )
}

/** Door colour for every look: the chips are the colours, the code shows beside the name, the note says where it works. */
function DoorPicker({ doors }: { doors: Doors }) {
  const { list, current, onDoor } = doors
  return (
    <fieldset className="doors">
      <legend className="doors-legend">Doors</legend>
      <div className="doors-options">
        <button type="button" className="door-pick" aria-pressed={current === null} onClick={() => onDoor(null)}>
          <span className="door-chip door-chip-none" aria-hidden="true" />
          <span className="door-name">As now</span>
        </button>
        {list.map((d) => {
          const c = doorPaint(doors.scheme, d)   // a matched door shows the paint it takes in this look
          return (
            <button key={d.key} type="button" className="door-pick" aria-pressed={current?.key === d.key} title={d.note} onClick={() => onDoor(d.key)}>
              <span className={c ? 'door-chip' : 'door-chip door-chip-none'} aria-hidden="true" style={c ? { background: c.hex } : undefined} />
              <span className="door-name">{d.match ? d.name : d.name.replace(/ \(.*\)$/, '')}</span>
              <span className="door-code">{c?.code}</span>
            </button>
          )
        })}
      </div>
      {current?.note && <p className="doors-note">{current.note}</p>}
    </fieldset>
  )
}
