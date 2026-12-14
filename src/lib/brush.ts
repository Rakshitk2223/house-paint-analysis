// Fix brush maths: strokes over a label map (one region id per pixel, 0 = never paint). Pure, no DOM.
// A stroke is replayable, so undo and a 412 retry are both "start from a base map, replay the strokes".

import { decode, encode } from 'fast-png'
import type { Photo, RegionKind } from './types'

export type Tool = 'keep' | 'paint'

/** Brush radii in label pixels (prep caps photos at 1800px on the long side). */
export const BRUSH_SIZES = [
  { key: 'S', radius: 8 },
  { key: 'M', radius: 20 },
  { key: 'L', radius: 45 },
] as const

export interface Stroke {
  tool: Tool
  id: number          // region id written by a paint stroke; 0 for keep
  radius: number      // label pixels
  points: number[]    // x0, y0, x1, y1, … in label pixels
}

export interface LabelMap {
  ids: Uint8Array     // width × height region ids
  width: number
  height: number
}

/** Calls `each(i)` for every pixel index inside the disc at (cx, cy). */
export function forDisc(w: number, h: number, cx: number, cy: number, radius: number, each: (i: number) => void) {
  const r2 = radius * radius
  const y0 = Math.max(0, Math.ceil(cy - radius)), y1 = Math.min(h - 1, Math.floor(cy + radius))
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy
    const half = Math.sqrt(Math.max(0, r2 - dy * dy))
    const x0 = Math.max(0, Math.ceil(cx - half)), x1 = Math.min(w - 1, Math.floor(cx + half))
    for (let x = x0; x <= x1; x++) each(y * w + x)
  }
}

/**
 * Stamps the segment from (ax, ay) to (bx, by) with discs no more than a quarter radius apart,
 * so a fast drag leaves no gaps. Returns nothing; `each` sees every covered pixel (repeats allowed).
 */
export function forSegment(w: number, h: number, ax: number, ay: number, bx: number, by: number, radius: number, each: (i: number) => void) {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(0.5, radius / 4)))
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    forDisc(w, h, ax + (bx - ax) * t, ay + (by - ay) * t, radius, each)
  }
}

/** Visits every pixel a stroke covers. A single point is one disc. */
export function forStroke(w: number, h: number, stroke: Stroke, each: (i: number) => void) {
  const p = stroke.points
  if (p.length < 2) return
  if (p.length === 2) return forDisc(w, h, p[0], p[1], stroke.radius, each)
  for (let k = 2; k + 1 < p.length; k += 2) forSegment(w, h, p[k - 2], p[k - 1], p[k], p[k + 1], stroke.radius, each)
}

/** Writes one stroke into `ids` in place. */
export function applyStroke(map: LabelMap, stroke: Stroke) {
  const value = stroke.tool === 'keep' ? 0 : stroke.id
  forStroke(map.width, map.height, stroke, (i) => { map.ids[i] = value })
}

/** The base map with every stroke applied in order. The base is not changed. */
export function replay(base: LabelMap, strokes: Stroke[]): LabelMap {
  const map = { ...base, ids: base.ids.slice() }
  for (const s of strokes) applyStroke(map, s)
  return map
}

/** Region kinds a Paint stroke may borrow when it starts on an unpainted pixel. */
const BORROWABLE: RegionKind[] = ['wall', 'ceiling']

/**
 * The region a Paint stroke starting at (x, y) extends: the region under the start, or, on an
 * unpainted pixel, the nearest wall/ceiling region inside the brush. null = nothing to extend,
 * so the stroke is ignored. Only ids the project already lists count: a stroke never invents a region.
 */
export function pickPaintId(map: LabelMap, photo: Photo, x: number, y: number, radius: number): number | null {
  const known = new Map(photo.regions.map((r) => [r.id, r.kind]))
  const xi = Math.round(x), yi = Math.round(y)
  if (xi < 0 || yi < 0 || xi >= map.width || yi >= map.height) return null
  const here = map.ids[yi * map.width + xi]
  if (here && known.has(here)) return here
  let best: number | null = null
  let bestD = Infinity
  forDisc(map.width, map.height, x, y, radius, (i) => {
    const id = map.ids[i]
    const kind = known.get(id)
    if (!id || !kind || !BORROWABLE.includes(kind)) return
    const d = (i % map.width - x) ** 2 + (Math.floor(i / map.width) - y) ** 2
    if (d < bestD) { bestD = d; best = id }
  })
  return best
}

/** Reads a label PNG: the red channel is the region id. */
export function decodeLabels(bytes: ArrayBuffer | Uint8Array): LabelMap {
  const png = decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))
  if (png.depth !== 8 || png.palette) throw new Error('The label file is not an 8-bit RGB image.')
  const { width, height, channels, data } = png
  const ids = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < ids.length; i++, p += channels) ids[i] = data[p]
  return { ids, width, height }
}

/** Writes a label PNG the way prep does: RGB with red = green = blue = region id. */
export function encodeLabels(map: LabelMap): Uint8Array {
  const data = new Uint8Array(map.ids.length * 3)
  for (let i = 0, p = 0; i < map.ids.length; i++, p += 3) data[p] = data[p + 1] = data[p + 2] = map.ids[i]
  return encode({ width: map.width, height: map.height, data, channels: 3, depth: 8 })
}

/** RGBA bytes (red = id) for recolour's prepare(), which reads labels the way the browser decodes the PNG. */
export function labelsAsRgba(map: LabelMap): Uint8ClampedArray {
  const out = new Uint8ClampedArray(map.ids.length * 4)
  for (let i = 0, p = 0; i < map.ids.length; i++, p += 4) { out[p] = out[p + 1] = out[p + 2] = map.ids[i]; out[p + 3] = 255 }
  return out
}
