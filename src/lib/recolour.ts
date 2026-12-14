// Deterministic, mask-based recolour (CLAUDE.md "Recolour" spec). Pure maths, no DOM.
//
// Per photo, once:  linear luminance Y, region id per pixel, feathered alpha, median Y per region,
//                   and a compressed shade per pixel: s = clamp((Y / medianY)^gamma, min, max).
// Per look:         out_lin = target_lin * s, rolled off toward white above 1, blended by alpha, to sRGB.
// A pixel at the region's median brightness shows the exact swatch colour. The full ratio
// (gamma 1, the first spec) let phone-HDR light swing a wall from white to grey, so the paint
// read as washed out; compressing it keeps the paint dominant and the light a gentle modulation.

import { DECODE, encode, hexToLinear, luminance } from './colour'
import type { Photo, Region, Scheme } from './types'

export const MAX_REGIONS = 256  // uint8 label ids; prep caps real use at 250

export interface Prepared {
  width: number
  height: number
  orig: Uint8ClampedArray   // RGBA, the photo as taken
  y: Float32Array           // linear luminance per pixel
  shade: Float32Array       // compressed light per pixel: paint_lin = target_lin * shade
  region: Uint8Array        // region id per pixel; feathered rim pixels borrow a neighbour's id
  alpha: Uint8Array         // 0..255 paint coverage (feathered on the paintable/not edge only)
  median: Float32Array      // median Y per region id
}

const BINS = 1024

/** How much of the photo's light survives on the paint. */
export interface Shading {
  gamma: number   // 1 = full photo contrast, 0 = flat swatch
  min: number     // darkest a shadow may take the paint (x swatch)
  max: number     // brightest a highlight may take the paint (x swatch)
}
export const SHADING: Shading = { gamma: 0.5, min: 0.6, max: 1.15 }

/**
 * @param photo  RGBA bytes of the photo
 * @param labels RGBA bytes of data/labels/<id>.png at the same size (red channel = region id)
 */
export function prepare(
  photo: Uint8ClampedArray, labels: Uint8ClampedArray, width: number, height: number, shading: Shading = SHADING,
): Prepared {
  const n = width * height
  if (photo.length !== n * 4 || labels.length !== n * 4) {
    throw new Error(`photo and label sizes differ from ${width}×${height}`)
  }
  const y = new Float32Array(n)
  const region = new Uint8Array(n)
  const hist = new Uint32Array(MAX_REGIONS * BINS)
  const count = new Uint32Array(MAX_REGIONS)

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const lum = luminance(DECODE[photo[p]], DECODE[photo[p + 1]], DECODE[photo[p + 2]])
    y[i] = lum
    const id = labels[p]
    region[i] = id
    if (id) {
      hist[id * BINS + Math.min(BINS - 1, (lum * BINS) | 0)]++
      count[id]++
    }
  }

  const median = new Float32Array(MAX_REGIONS)
  for (let id = 1; id < MAX_REGIONS; id++) {
    if (!count[id]) continue
    const half = count[id] / 2
    let seen = 0
    let b = 0
    for (; b < BINS; b++) {
      seen += hist[id * BINS + b]
      if (seen >= half) break
    }
    median[id] = Math.max((b + 0.5) / BINS, 1e-4)
  }

  const feathered = feather(region, width, height)
  const shade = new Float32Array(n)
  const { gamma, min, max } = shading
  for (let i = 0; i < n; i++) {
    const id = feathered.region[i]
    if (!id || !median[id]) continue
    const s = (y[i] / median[id]) ** gamma
    shade[i] = s < min ? min : s > max ? max : s
  }
  return { width, height, orig: photo, y, shade, median, ...feathered }
}

/**
 * 3×3 box blur of the paintable mask (≈1px feather on each side of the paintable edge).
 * Seams between two regions stay hard, like a real paint line: only paintable-vs-not is softened.
 * Unpaintable rim pixels that get some coverage borrow the id of a paintable neighbour.
 */
function feather(labels: Uint8Array, w: number, h: number) {
  const n = w * h
  const rows = new Uint8Array(n)   // horizontal 3-tap count of paintable pixels
  for (let yy = 0; yy < h; yy++) {
    const o = yy * w
    for (let x = 0; x < w; x++) {
      rows[o + x] = (labels[o + x] ? 1 : 0)
        + (x > 0 && labels[o + x - 1] ? 1 : 0)
        + (x < w - 1 && labels[o + x + 1] ? 1 : 0)
    }
  }
  const alpha = new Uint8Array(n)
  const region = labels.slice()
  for (let yy = 0; yy < h; yy++) {
    for (let x = 0; x < w; x++) {
      const i = yy * w + x
      const sum = rows[i] + (yy > 0 ? rows[i - w] : 0) + (yy < h - 1 ? rows[i + w] : 0)
      if (!sum) continue
      alpha[i] = Math.round((sum / 9) * 255)
      if (labels[i]) continue
      // Rim pixel outside the mask: take the first paintable neighbour's id.
      for (let dy = -1; dy <= 1 && !region[i]; dy++) {
        const yn = yy + dy
        if (yn < 0 || yn >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const xn = x + dx
          if (xn >= 0 && xn < w && labels[yn * w + xn]) { region[i] = labels[yn * w + xn]; break }
        }
      }
    }
  }
  return { region, alpha }
}

/** Colour per region id ("#rrggbb" or null = leave as photographed). Index 0 is never painted. */
export type RegionColours = (string | null)[]

/** Paint `prep` with `colours` into `out` (RGBA, same size). ~one pass over the pixels. */
export function render(prep: Prepared, colours: RegionColours, out: Uint8ClampedArray) {
  // Per region: the swatch in linear light; per pixel it is scaled by the precomputed shade.
  const kr = new Float32Array(MAX_REGIONS)
  const kg = new Float32Array(MAX_REGIONS)
  const kb = new Float32Array(MAX_REGIONS)
  const kl = new Float32Array(MAX_REGIONS)   // swatch luminance
  const paint = new Uint8Array(MAX_REGIONS)
  for (let id = 1; id < MAX_REGIONS; id++) {
    const hex = colours[id]
    if (!hex || !prep.median[id]) continue
    const [r, g, b] = hexToLinear(hex)
    kr[id] = r; kg[id] = g; kb[id] = b; kl[id] = luminance(r, g, b)
    paint[id] = 1
  }

  const { orig, shade, region, alpha } = prep
  const n = prep.width * prep.height
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const id = region[i]
    if (!id || !paint[id] || !alpha[i]) {
      out[p] = orig[p]; out[p + 1] = orig[p + 1]; out[p + 2] = orig[p + 2]; out[p + 3] = 255
      continue
    }
    const s = shade[i]
    let r = s * kr[id], g = s * kg[id], b = s * kb[id]
    // Brighter than the screen can show: roll off toward white like a camera's highlights,
    // keeping the intended brightness. Clipping each channel alone turns a deep teal cyan.
    const top = r > g ? (r > b ? r : b) : (g > b ? g : b)
    if (top > 1) {
      r /= top; g /= top; b /= top
      const want = Math.min(1, s * kl[id])   // luminance the paint should have here
      const have = (s * kl[id]) / top          // luminance after scaling down (always < want)
      const w = have < 1 ? (want - have) / (1 - have) : 0
      r += w * (1 - r); g += w * (1 - g); b += w * (1 - b)
    }
    const a = alpha[i]
    if (a < 255) {
      const t = a / 255
      r = DECODE[orig[p]] * (1 - t) + r * t
      g = DECODE[orig[p + 1]] * (1 - t) + g * t
      b = DECODE[orig[p + 2]] * (1 - t) + b * t
    }
    out[p] = encode(r); out[p + 1] = encode(g); out[p + 2] = encode(b); out[p + 3] = 255
  }
}

/** The surface a region belongs to: its named surface, or itself ("<photoId>#<regionId>"). */
export const surfaceKey = (photo: Photo, region: Region) => region.surface || `${photo.id}#${region.id}`

/** Palette key for a region in a scheme: assign[surface], then defaults[kind]; null = original. */
export function paletteKeyFor(scheme: Scheme, photo: Photo, region: Region): string | null {
  const key = surfaceKey(photo, region)
  if (Object.hasOwn(scheme.assign, key)) return scheme.assign[key]
  return scheme.defaults[region.kind] ?? null
}

/** Region id -> hex for one photo in one look. A palette key with no palette entry leaves the region original. */
export function regionColours(scheme: Scheme | null, photo: Photo): RegionColours {
  const colours: RegionColours = new Array(MAX_REGIONS).fill(null)
  if (!scheme) return colours
  const hexByKey = new Map(scheme.palette.map((c) => [c.key, c.hex.toLowerCase()]))
  for (const r of photo.regions) {
    const key = paletteKeyFor(scheme, photo, r)
    colours[r.id] = key === null ? null : hexByKey.get(key) ?? null
  }
  return colours
}
