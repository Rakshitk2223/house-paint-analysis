import { useEffect, useMemo, useRef, useState } from 'react'
import { photoUrl } from '../lib/api'
import { bakedImage, type Baked } from '../lib/baked'
import { getPrepared, useLabelVersion } from '../lib/pixels'
import { regionColours, render, type Prepared } from '../lib/recolour'
import type { Photo, Scheme } from '../lib/types'
import './PaintedPhoto.css'

interface Props {
  photo: Photo
  scheme: Scheme | null   // null = as photographed
  maxSide: number         // working resolution (long side, px)
  showOriginal?: boolean  // hold-to-compare: hide the paint without repainting
  eager?: boolean         // load now instead of when scrolled near
  split?: number          // before/after: paint shows only right of this % (0 = all painted)
  baked?: Baked           // finished images (shared copy); missing = paint live
  sharpen?: boolean       // also paint live at maxSide over the finished image (the large view)
  sizes?: string          // CSS width the finished image is shown at
}

const NOTHING = regionColours(null, { regions: [] } as unknown as Photo)

/**
 * The photo as taken, with the painted version laid exactly on top: a finished image when the build shipped one,
 * else a canvas painted here. The original is never shown while the paint is still on its way.
 */
export function PaintedPhoto({
  photo, scheme, maxSide, showOriginal = false, eager = false, split = 0, baked, sharpen = false, sizes = '100vw',
}: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(eager)
  const [prep, setPrep] = useState<{ key: string; data: Prepared } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [bakedLoaded, setBakedLoaded] = useState(false)
  const version = useLabelVersion(photo.id)
  const prepKey = `${photo.id}@${maxSide}#${version}`

  const colours = useMemo(() => regionColours(scheme, photo), [scheme, photo])
  const painted = scheme !== null && colours.some(Boolean)
  const finished = painted ? bakedImage(baked, photo, colours) : null
  const live = painted && (finished === null || sharpen)   // is there anything for the canvas to do?

  // Prepare only once the photo is close to the screen.
  useEffect(() => {
    if (near || !wrap.current) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setNear(true)
    }, { rootMargin: '600px' })
    io.observe(wrap.current)
    return () => io.disconnect()
  }, [near])

  useEffect(() => {
    if (!near || !live) return
    let on = true
    getPrepared(photo, maxSide, version).then(
      (data) => { if (on) { setPrep({ key: prepKey, data }); setFailed(null) } },
      (err: Error) => { if (on) setFailed(err.message) },
    )
    return () => { on = false }
  }, [near, live, photo, maxSide, version, prepKey])

  const ready = prep?.key === prepKey ? prep.data : null

  useEffect(() => {
    const el = canvas.current
    if (!ready || !el || !live) return
    el.width = ready.width
    el.height = ready.height
    const ctx = el.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(ready.width, ready.height)
    try {
      render(ready, colours, img.data)
      ctx.putImageData(img, 0, 0)
    } catch (err) {
      // One photo failing to paint must not take the whole board down with it.
      // A paint failure is only known after painting, so it can't be derived during render.
      // oxlint-disable-next-line react/set-state-in-effect
      setFailed((err as Error).message)
    }
  }, [ready, colours, live])

  const canvasVisible = live && ready !== null && !showOriginal
  const paintUp = canvasVisible || (finished !== null && bakedLoaded)
  const problem = failed !== null && finished === null   // with a finished image on screen a failed sharpen doesn't matter
  // The original is fetched after the paint is up (ready for "Hold for before"), and only ever seen on purpose.
  const wantOriginal = !painted || showOriginal || split > 0 || paintUp || problem
  const originalVisible = !painted || showOriginal || problem || paintUp
  const original = sharpen ? null : bakedImage(baked, photo, NOTHING)
  const clip = split > 0 ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined
  const loading = eager ? 'eager' : 'lazy'

  return (
    <div ref={wrap} className="painted" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
      {wantOriginal && (
        <img
          {...(original ? { ...original, sizes } : { src: photoUrl(photo.id) })}
          alt={painted && !showOriginal ? '' : photo.title}
          width={photo.width} height={photo.height} loading={loading} decoding="async"
          style={originalVisible ? undefined : { visibility: 'hidden' }}
        />
      )}
      {finished && (
        <img
          {...finished} sizes={sizes} alt={photo.title} width={photo.width} height={photo.height}
          loading={loading} fetchPriority={eager ? 'high' : 'auto'}
          onLoad={() => setBakedLoaded(true)}
          hidden={showOriginal} style={clip}
        />
      )}
      <canvas ref={canvas} aria-hidden="true" hidden={!canvasVisible} style={clip} />
      {painted && !paintUp && !failed && near && <span className="painted-note">Painting…</span>}
      {problem && <span className="painted-note painted-note-error">Can't paint this photo. {failed}</span>}
    </div>
  )
}
