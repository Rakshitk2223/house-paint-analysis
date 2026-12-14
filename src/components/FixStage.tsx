import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { photoUrl } from '../lib/api'
import { forSegment, pickPaintId, type Stroke, type Tool } from '../lib/brush'
import { paintPixel, regionColours, render } from '../lib/recolour'
import type { Photo, Scheme } from '../lib/types'
import type { LabelFix } from '../state/useLabelFix'
import './FixStage.css'

interface Props {
  photo: Photo
  scheme: Scheme
  fix: LabelFix
  tool: Tool
  radius: number                 // label pixels
  onMiss: (missed: boolean) => void   // true: a Paint stroke started with no wall or ceiling in reach
}

/**
 * The photo painted at full size, drawn on with pointer events (mouse, pen, touch).
 * While a stroke is down, only the dabs are repainted; lifting it rebuilds the photo exactly.
 */
export function FixStage({ photo, scheme, fix, tool, radius, onMiss }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef<ImageData | null>(null)
  const stroke = useRef<Stroke | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number; d: number } | null>(null)
  const colours = useMemo(() => regionColours(scheme, photo), [scheme, photo])
  const { prepared, current } = fix

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx || !prepared) return
    if (el.width !== prepared.width || el.height !== prepared.height) {
      el.width = prepared.width
      el.height = prepared.height
    }
    const img = ctx.createImageData(prepared.width, prepared.height)
    render(prepared, colours, img.data)
    ctx.putImageData(img, 0, 0)
    frame.current = img
  }, [prepared, colours])

  /** Pointer position in label pixels, and how many screen pixels one label pixel is. */
  const toLabel = (e: PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    const scale = r.width / photo.width
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale, sx: e.clientX - r.left, sy: e.clientY - r.top, scale }
  }

  /** Repaints just the pixels a dab or segment covers, as the stroke will leave them. */
  const preview = (s: Stroke, from: [number, number], to: [number, number]) => {
    const ctx = canvas.current?.getContext('2d')
    const img = frame.current
    if (!ctx || !img || !prepared) return
    const hex = s.tool === 'paint' ? colours[s.id] : null
    const orig = prepared.orig
    forSegment(prepared.width, prepared.height, from[0], from[1], to[0], to[1], s.radius, (i) => {
      if (hex) paintPixel(prepared, i, s.id, hex, img.data)
      else { const p = i * 4; img.data[p] = orig[p]; img.data[p + 1] = orig[p + 1]; img.data[p + 2] = orig[p + 2] }
    })
    const x0 = Math.max(0, Math.floor(Math.min(from[0], to[0]) - s.radius - 1))
    const y0 = Math.max(0, Math.floor(Math.min(from[1], to[1]) - s.radius - 1))
    const x1 = Math.min(img.width, Math.ceil(Math.max(from[0], to[0]) + s.radius + 2))
    const y1 = Math.min(img.height, Math.ceil(Math.max(from[1], to[1]) + s.radius + 2))
    ctx.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0)
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!current || !prepared || e.button !== 0) return
    const p = toLabel(e)
    let id = 0
    if (tool === 'paint') {
      const picked = pickPaintId(current, photo, p.x, p.y, radius)
      if (picked === null) { onMiss(true); return }
      id = picked
    }
    onMiss(false)
    e.currentTarget.setPointerCapture(e.pointerId)
    stroke.current = { tool, id, radius, points: [p.x, p.y] }
    preview(stroke.current, [p.x, p.y], [p.x, p.y])
    setCursor({ x: p.sx, y: p.sy, d: 2 * radius * p.scale })
  }

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const p = toLabel(e)
    if (e.pointerType !== 'touch' || stroke.current) setCursor({ x: p.sx, y: p.sy, d: 2 * radius * p.scale })
    const s = stroke.current
    if (!s) return
    const n = s.points.length
    const last: [number, number] = [s.points[n - 2], s.points[n - 1]]
    if (Math.hypot(p.x - last[0], p.y - last[1]) < 1) return
    s.points.push(p.x, p.y)
    preview(s, last, [p.x, p.y])
  }

  const up = (e: PointerEvent<HTMLDivElement>) => {
    const s = stroke.current
    stroke.current = null
    if (e.pointerType === 'touch') setCursor(null)
    if (s) fix.addStroke(s)
  }

  const loading = fix.status.kind === 'loading' || (!prepared && fix.status.kind !== 'error')

  return (
    <div
      className="painted fix-stage"
      data-tool={tool}
      style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch' && !stroke.current) setCursor(null) }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <img src={photoUrl(photo.id)} alt={photo.title} width={photo.width} height={photo.height} draggable={false} />
      <canvas ref={canvas} aria-hidden="true" hidden={!prepared} />
      {cursor && (
        <span
          className="fix-cursor"
          aria-hidden="true"
          style={{ left: cursor.x, top: cursor.y, inlineSize: cursor.d, blockSize: cursor.d }}
        />
      )}
      {loading && <span className="painted-note">Loading the region map…</span>}
    </div>
  )
}
