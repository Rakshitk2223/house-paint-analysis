import { useMemo, useState } from 'react'
import {
  customKey, kindName, onScheme, rowsByRoom, setAssign, setCustom, setPaletteHex, sourceFor, surfaceRows, usage,
  type SurfaceRow,
} from '../lib/surfaces'
import { shareMode } from '../lib/share'
import type { PaletteColour, Project, Scheme } from '../lib/types'
import type { Edit } from '../state/useProject'
import { HexField } from './HexField'
import './Inspector.css'

interface Props {
  project: Project
  scheme: Scheme | null
  edit: (e: Edit) => void
  onClose: () => void
}

/** The look's palette, where each colour goes, and the designer's note. Shown when Details is on. */
export function Inspector({ project, scheme, edit, onClose }: Props) {
  const rows = useMemo(() => surfaceRows(project), [project])

  return (
    <aside className="inspector" data-open="true" aria-label="Look details">
      {/* Phones: the sheet's top bar names the look and closes the sheet. */}
      <button type="button" className="inspector-handle" onClick={onClose}>
        <span className="inspector-handle-name">{scheme ? scheme.name : 'Original'}</span>
        {scheme && (
          <span className="look-strip" aria-hidden="true">
            {scheme.palette.slice(0, 8).map((c) => <span key={c.key} style={{ background: c.hex }} />)}
          </span>
        )}
        <span className="inspector-handle-hint">Close</span>
      </button>

      <div className="inspector-body">
        {scheme ? <SchemeDetail scheme={scheme} rows={rows} edit={edit} /> : (
          <header className="inspector-head">
            <h2 className="inspector-title">Original</h2>
            <p className="inspector-mood">
              The rooms as photographed. Pick a look above to see it painted on every photo.
            </p>
          </header>
        )}
      </div>
    </aside>
  )
}

function SchemeDetail({ scheme, rows, edit }: { scheme: Scheme; rows: SurfaceRow[]; edit: (e: Edit) => void }) {
  const counts = usage(scheme, rows)
  const shown = scheme.palette.filter((c) => !c.key.startsWith('custom-') || counts.has(c.key))

  return (
    <>
      <header className="inspector-head">
        <h2 className="inspector-title">{scheme.name}</h2>
        {scheme.mood && <p className="inspector-mood">{scheme.mood}</p>}
      </header>

      <section aria-labelledby="palette-h">
        <h3 id="palette-h" className="inspector-h">Palette</h3>
        <ol className="strip">
          {shown.map((c) => (
            <li key={c.key} className="strip-row">
              <span className="strip-chip" style={{ background: c.hex }} />
              <span className="strip-text">
                <span className="strip-name">{c.name}</span>
                <span className="strip-code">{c.code ?? 'No shade code yet'}</span>
                {shareMode() ? <span className="strip-hex">{c.hex.toUpperCase()}</span> : (
                  <HexField
                    value={c.hex}
                    label={`Colour code for ${c.name}`}
                    onCommit={(hex) => edit(onScheme(scheme.id, setPaletteHex(c.key, hex)))}
                  />
                )}
                <span className="strip-use">{usedOnLabel(counts.get(c.key) ?? 0)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="where-h">
        <h3 id="where-h" className="inspector-h">Where each colour goes</h3>
        {rows.length === 0 && <p className="inspector-mood">No paintable surfaces found in the photos yet.</p>}
        {rowsByRoom(rows).map(([room, list]) => {
          // Named surfaces lead; the many small unnamed areas prep found fold away.
          const named = list.filter((r) => r.named)
          const other = list.filter((r) => !r.named)
          const lines = (rs: SurfaceRow[]) => rs.map((row) => <SurfaceLine key={row.key} row={row} scheme={scheme} edit={edit} />)
          return (
            <div key={room} className="where-room">
              <h4 className="where-room-name">{room}</h4>
              {named.length > 0 && <ul className="where-list">{lines(named)}</ul>}
              {other.length > 0 && (named.length > 0 ? (
                <details className="where-more">
                  <summary>Other detected areas ({other.length})</summary>
                  <ul className="where-list">{lines(other)}</ul>
                </details>
              ) : <ul className="where-list">{lines(other)}</ul>)}
            </div>
          )
        })}
      </section>

      {scheme.notes && (
        <section aria-labelledby="notes-h">
          <h3 id="notes-h" className="inspector-h">Why it works</h3>
          <p className="inspector-notes">{scheme.notes}</p>
        </section>
      )}

      <p className="inspector-reminder">
        Before deciding, buy sample pots of the two or three finalists and paint a patch on the real wall.
        Screens and photos shift colour; daylight on your wall doesn't.
      </p>
    </>
  )
}

const usedOnLabel = (n: number) => (n === 0 ? 'Not used yet' : n === 1 ? 'On 1 surface' : `On ${n} surfaces`)

const DEFAULT = '__default'
const ORIGINAL = '__original'
const CUSTOM = '__custom'

function SurfaceLine({ row, scheme, edit }: { row: SurfaceRow; scheme: Scheme; edit: (e: Edit) => void }) {
  const source = sourceFor(scheme, row)
  const byKey = new Map(scheme.palette.map((c) => [c.key, c]))
  const colour: PaletteColour | undefined = source.key ? byKey.get(source.key) : undefined
  const custom = source.by === 'assign' && source.key === customKey(row.key)
  const defaultKey = scheme.defaults[row.kind] ?? null
  const defaultName = defaultKey ? byKey.get(defaultKey)?.name ?? defaultKey : 'original'
  const [picking, setPicking] = useState(false)

  const value = custom || picking ? CUSTOM
    : source.by === 'default' ? DEFAULT
    : source.key === null ? ORIGINAL
    : source.key
  const apply = (e: (s: Scheme) => Scheme) => edit(onScheme(scheme.id, e))

  if (shareMode()) {
    const said = colour ? colour.name || colour.hex.toUpperCase() : source.key === null ? 'Kept as photographed' : `${kindName(row.kind)} default (${defaultName})`
    return (
      <li className="where-row">
        <span className="where-chip" data-empty={!colour} style={colour ? { background: colour.hex } : undefined} />
        <span className="where-name" title={row.photos.length > 1 ? `Seen in ${row.photos.join(', ')}` : undefined}>
          {row.name}
        </span>
        <span className="where-value">{said}</span>
      </li>
    )
  }

  return (
    <li className="where-row">
      <span className="where-chip" data-empty={!colour} style={colour ? { background: colour.hex } : undefined} />
      <span className="where-name" title={row.photos.length > 1 ? `Seen in ${row.photos.join(', ')}` : undefined}>
        {row.name}
      </span>
      <select
        className="where-select"
        aria-label={`Colour for ${row.name}`}
        value={value}
        onChange={(e) => {
          const v = e.target.value
          setPicking(v === CUSTOM)
          if (v === CUSTOM) return
          apply(setAssign(row.key, v === DEFAULT ? undefined : v === ORIGINAL ? null : v))
        }}
      >
        <option value={DEFAULT}>{kindName(row.kind)} default ({defaultName})</option>
        {scheme.palette.filter((c) => !c.key.startsWith('custom-')).map((c) => (
          <option key={c.key} value={c.key}>{c.name}</option>
        ))}
        <option value={ORIGINAL}>Keep as photographed</option>
        <option value={CUSTOM}>Custom colour</option>
      </select>
      {(custom || picking) && (
        <HexField
          value={colour?.hex ?? '#ffffff'}
          label={`Custom colour code for ${row.name}`}
          onCommit={(hex) => { apply(setCustom(row.key, hex)); setPicking(false) }}
        />
      )}
    </li>
  )
}
