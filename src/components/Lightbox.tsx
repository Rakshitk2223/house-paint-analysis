import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { BRUSH_SIZES, type Tool } from '../lib/brush'
import type { Photo, Scheme } from '../lib/types'
import { useLabelFix, type LabelFix } from '../state/useLabelFix'
import { FixStage } from './FixStage'
import type { Baked } from '../lib/baked'
import { shareMode } from '../lib/share'
import { PaintedPhoto } from './PaintedPhoto'
import './Lightbox.css'

// Full-size working resolution: prep already caps photos at 1800px.
const FULL_SIDE = 1800

interface Props {
  photos: Photo[]            // in board order, for previous / next
  openId: string
  baked?: Baked
  scheme: Scheme | null
  showOriginal: boolean
  onOpen: (id: string) => void
  onClose: () => void
}

/**
 * One photo, large. Compare: a draggable split between as photographed (left) and painted (right).
 * Fix: brush areas the detector got wrong, kept as photographed or painted, saved to the region map.
 */
export function Lightbox({ photos, openId, baked, scheme, showOriginal, onOpen, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [split, setSplit] = useState(50)
  const [fixing, setFixing] = useState(false)
  const [tool, setTool] = useState<Tool>('keep')
  const [size, setSize] = useState(1)
  const [pending, setPending] = useState<(() => void) | null>(null)
  const [miss, setMiss] = useState(false)
  const index = photos.findIndex((p) => p.id === openId)
  const photo = photos[index] ?? photos[0]
  const fix = useLabelFix(photo, fixing && scheme !== null)

  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
  }, [])

  // Leaving the page with unsaved fixes asks first.
  useEffect(() => {
    if (!fix.dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [fix.dirty])

  if (!photo) return null

  /** Runs `then` now, or after asking what to do with unsaved fixes. */
  const guard = (then: () => void) => (fix.dirty ? setPending(() => then) : then())
  const go = (step: number) => guard(() => onOpen(photos[(index + step + photos.length) % photos.length].id))
  const close = () => guard(() => dialog.current?.close())
  const canFix = scheme !== null
  const comparing = scheme !== null && !fixing

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return   // arrows belong to the split slider
    if (fixing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault()
      fix.undo()
      return
    }
    if (fixing && (e.key === '[' || e.key === ']')) {
      e.preventDefault()   // also tells the look switcher not to step
      setSize((s) => Math.min(BRUSH_SIZES.length - 1, Math.max(0, s + (e.key === ']' ? 1 : -1))))
      return
    }
    if (e.key === 'ArrowRight') go(1)
    if (e.key === 'ArrowLeft') go(-1)
  }

  return (
    <dialog
      ref={dialog}
      className="lightbox"
      data-mode={fixing ? 'fix' : 'compare'}
      aria-label={`${photo.title}${scheme ? `, ${scheme.name}` : ''}`}
      onClose={onClose}
      onCancel={(e) => { if (fix.dirty) { e.preventDefault(); close() } }}
      onKeyDown={onKey}
    >
      <header className="lightbox-bar">
        <div className="lightbox-title">
          <h2>{photo.title}</h2>
          <p>{[photo.room.trim(), scheme ? scheme.name : 'Original'].filter(Boolean).join(', ')}</p>
        </div>
        {photos.length > 1 && (
          <div className="lightbox-nav">
            <button type="button" className="btn" onClick={() => go(-1)}>Previous</button>
            <span className="lightbox-count">{index + 1} of {photos.length}</span>
            <button type="button" className="btn" onClick={() => go(1)}>Next</button>
          </div>
        )}
        {!shareMode() && <button
          type="button"
          className="btn"
          aria-pressed={fixing}
          disabled={!canFix}
          title={canFix ? 'Brush over areas that were painted by mistake, or missed' : 'Choose a look first, so you can see what gets painted'}
          onClick={() => (fixing ? guard(() => setFixing(false)) : setFixing(true))}
        >
          Fix areas
        </button>}
        <button type="button" className="btn" onClick={close}>Close</button>
      </header>

      {fixing && canFix && (
        <FixBar
          fix={fix}
          tool={tool}
          onTool={(t) => { setTool(t); setMiss(false) }}
          size={size}
          onSize={setSize}
          miss={miss}
        />
      )}

      {pending && (
        <div className="lightbox-confirm" role="alertdialog" aria-label="Unsaved fixes">
          <p>This photo has fixes that aren't saved.</p>
          <button
            type="button"
            className="btn"
            onClick={() => void fix.save().then((ok) => { setPending(null); if (ok) pending() })}
          >
            Save fixes
          </button>
          <button type="button" className="btn" onClick={() => { fix.discard(); setPending(null); pending() }}>
            Discard them
          </button>
          <button type="button" className="btn" onClick={() => setPending(null)}>Keep fixing</button>
        </div>
      )}

      <div className="lightbox-main">
        <div className="lightbox-stage" style={{ '--ar': photo.width / photo.height } as CSSProperties}>
          {fixing && scheme ? (
            <FixStage
              key={photo.id}
              photo={photo}
              scheme={scheme}
              fix={fix}
              tool={tool}
              radius={BRUSH_SIZES[size].radius}
              onMiss={setMiss}
            />
          ) : (
            <PaintedPhoto
              key={photo.id}
              photo={photo}
              scheme={scheme}
              maxSide={FULL_SIDE}
              baked={baked}
              sharpen
              showOriginal={showOriginal}
              split={comparing ? split : 0}
              eager
            />
          )}
          {comparing && (
            <>
              <span className="lightbox-tag lightbox-tag-before">As photographed</span>
              <span className="lightbox-tag lightbox-tag-after">{scheme.name}</span>
              <input
                type="range"
                className="split"
                min={0}
                max={100}
                step={0.5}
                value={split}
                aria-label="Split between as photographed and painted"
                aria-valuetext={`${Math.round(split)}% as photographed`}
                onChange={(e) => setSplit(Number(e.target.value))}
              />
              <span className="split-line" style={{ left: `${split}%` }} aria-hidden="true">
                <span className="split-grip" />
              </span>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}

const TOOLS: [Tool, string, string][] = [
  ['keep', 'Keep as photographed', 'Brush over posters, frames or doors that got painted'],
  ['paint', 'Paint', 'Brush over wall the paint missed; extends the wall you start on'],
]

function FixBar({ fix, tool, onTool, size, onSize, miss }: {
  fix: LabelFix
  tool: Tool
  onTool: (t: Tool) => void
  size: number
  onSize: (s: number) => void
  miss: boolean
}) {
  const { status } = fix
  const hint = miss && tool === 'paint'
    ? 'Start a Paint stroke on the wall or ceiling you want to extend.'
    : TOOLS.find(([t]) => t === tool)?.[2]
  return (
    <div className="fix-bar" role="toolbar" aria-label="Fix brush">
      <div className="fix-group" role="group" aria-label="Brush">
        {TOOLS.map(([t, label]) => (
          <button key={t} type="button" className="btn" aria-pressed={tool === t} onClick={() => onTool(t)}>{label}</button>
        ))}
      </div>
      <div className="fix-group" role="group" aria-label="Brush size">
        {BRUSH_SIZES.map((b, i) => (
          <button key={b.key} type="button" className="btn fix-size" aria-pressed={size === i} title={`${b.key} brush ( [ and ] change it )`} onClick={() => onSize(i)}>
            {b.key}
          </button>
        ))}
      </div>
      <button type="button" className="btn" disabled={!fix.dirty} onClick={fix.undo} title="Undo the last stroke (Cmd/Ctrl+Z)">Undo</button>
      <p className="fix-hint" role={miss ? 'status' : undefined}>{hint}</p>
      <div className="fix-save">
        {status.kind === 'error' ? (
          <span className="fix-status fix-status-error" role="alert">{status.message}</span>
        ) : (
          <span className="fix-status" role="status" aria-live="polite">
            {status.kind === 'saving' ? 'Saving…'
              : fix.dirty ? `Unsaved fixes (${fix.strokes.length})`
              : status.kind === 'saved' ? 'Fixes saved'
              : ''}
          </span>
        )}
        <button
          type="button"
          className="btn"
          disabled={!fix.dirty || status.kind === 'saving' || (status.kind === 'error' && !status.canRetry)}
          onClick={() => void fix.save()}
        >
          Save fixes
        </button>
      </div>
    </div>
  )
}
