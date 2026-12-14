import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadLabels, saveLabels, SaveConflict } from '../lib/api'
import { decodeLabels, encodeLabels, labelsAsRgba, replay, type LabelMap, type Stroke } from '../lib/brush'
import { labelsChanged, photoPixels } from '../lib/pixels'
import { prepare, type Prepared } from '../lib/recolour'
import type { Photo } from '../lib/types'

export type FixStatus =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'error'; message: string; canRetry: boolean }

interface Base { map: LabelMap; etag: string | null }

async function fetchBase(photo: Photo): Promise<Base> {
  const { bytes, etag } = await loadLabels(photo.id)
  const map = decodeLabels(bytes)
  if (map.width !== photo.width || map.height !== photo.height) {
    throw new Error(`The region map is ${map.width}×${map.height} but the photo is ${photo.width}×${photo.height}; re-run prep for ${photo.id}.`)
  }
  return { map, etag }
}

/**
 * Fix-brush state for one photo: the label map as saved, the strokes on top of it, and the photo
 * prepared with those strokes. Strokes are kept as a list, so undo and a 412 retry are a replay.
 */
export function useLabelFix(photo: Photo, active: boolean) {
  const [base, setBase] = useState<Base | null>(null)
  const [pixels, setPixels] = useState<Uint8ClampedArray | null>(null)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [status, setStatus] = useState<FixStatus>({ kind: 'loading' })
  // Next/Prev reuses the lightbox, so a new photo starts over (the lightbox has already asked
  // about unsaved strokes by then). Resetting during render is React's pattern for derived resets.
  const [owner, setOwner] = useState(photo.id)
  if (owner !== photo.id) {
    setOwner(photo.id)
    setBase(null)
    setPixels(null)
    setStrokes([])
    setStatus({ kind: 'loading' })
  }
  const latest = useRef({ base, strokes })
  useEffect(() => { latest.current = { base, strokes } })

  // Load on entering fix mode.
  useEffect(() => {
    if (!active || base) return
    let live = true
    Promise.all([fetchBase(photo), photoPixels(photo)]).then(
      ([b, px]) => { if (live) { setBase(b); setPixels(px); setStatus({ kind: 'ready' }) } },
      (err: Error) => { if (live) setStatus({ kind: 'error', message: err.message, canRetry: false }) },
    )
    return () => { live = false }
  }, [active, base, photo])

  const current = useMemo(() => (base ? replay(base.map, strokes) : null), [base, strokes])
  // shortcut: every finished stroke re-prepares the whole photo on the main thread (~140 ms at 1350×1800);
  // re-prepare only the stroke's bounding box if prep's MAX_SIDE goes past ~2500px or strokes start to lag.
  const prepared: Prepared | null = useMemo(
    () => (current && pixels ? prepare(pixels, labelsAsRgba(current), current.width, current.height) : null),
    [current, pixels],
  )

  const addStroke = useCallback((s: Stroke) => {
    setStrokes((list) => [...list, s])
    setStatus({ kind: 'ready' })
  }, [])
  const undo = useCallback(() => setStrokes((list) => list.slice(0, -1)), [])
  const discard = useCallback(() => { setStrokes([]); setStatus({ kind: 'ready' }) }, [])

  /** Save the strokes. On 412, reload the map, replay the strokes on it and try once more. */
  const save = useCallback(async (): Promise<boolean> => {
    const { base: b, strokes: list } = latest.current
    if (!b || list.length === 0) return true
    setStatus({ kind: 'saving' })
    const attempt = async (from: Base) => {
      const next = replay(from.map, list)
      const etag = await saveLabels(photo.id, encodeLabels(next), from.etag)
      return { map: next, etag }
    }
    try {
      let saved: Base
      try {
        saved = await attempt(b)
      } catch (err) {
        if (!(err instanceof SaveConflict)) throw err
        saved = await attempt(await fetchBase(photo))   // someone else saved: put our strokes on theirs
      }
      setBase(saved)
      // Only drop the strokes that were saved; any drawn during the save stay as unsaved.
      setStrokes((now) => now.slice(list.length))
      setStatus({ kind: 'saved' })
      labelsChanged(photo.id)
      return true
    } catch (err) {
      const message = err instanceof SaveConflict
        ? 'The region map changed on disk twice while saving. Your fixes are still here; save again.'
        : (err as Error).message
      setStatus({ kind: 'error', message, canRetry: true })
      return false
    }
  }, [photo])

  return { status, current, prepared, strokes, dirty: strokes.length > 0, addStroke, undo, discard, save }
}

export type LabelFix = ReturnType<typeof useLabelFix>
