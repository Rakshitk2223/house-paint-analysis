// The shared copy ships every photo already painted (scripts/build-share.mjs), so nothing is computed on load.
// The dev server ships none of these: there the canvas paints live, as before.
import type { RegionColours } from './recolour'
import type { Photo } from './types'

/** Long sides the build writes, small to large. */
export const BAKED_SIDES = [800, 1400] as const

/** Paint combination -> file stem (a content hash), as listed in the shared project.json. */
export type Baked = Record<string, string>

/** Which finished image a photo in these colours is: only regions the photo has, so equal-looking looks share one file. */
export function bakedKey(photo: Photo, colours: RegionColours): string {
  const text = photo.regions.map((r) => `${r.id}=${colours[r.id] ?? ''}`).sort().join(';')
  let h = 0x811c9dc5   // FNV-1a, 32 bit; the build fails on a clash
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return `${photo.id}:${(h >>> 0).toString(16)}`
}

export interface BakedImage { src: string; srcSet: string }

export function bakedImage(baked: Baked | undefined, photo: Photo, colours: RegionColours): BakedImage | null {
  const stem = baked?.[bakedKey(photo, colours)]
  if (!stem) return null
  const url = (side: number) => `/data/baked/${stem}-${side}.webp`
  const width = (side: number) => Math.round((photo.width * side) / Math.max(photo.width, photo.height))
  return { src: url(BAKED_SIDES[1]), srcSet: BAKED_SIDES.map((s) => `${url(s)} ${width(s)}w`).join(', ') }
}
