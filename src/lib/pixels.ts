// Browser side of the recolour: fetch a photo + its label map, decode to pixels, prepare once, cache.

import { useSyncExternalStore } from 'react'
import { labelUrl, photoUrl } from './api'
import { prepare, type Prepared } from './recolour'
import type { Photo } from './types'

async function fetchBlob(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status} ${res.statusText}`)
  return res.blob()
}

function toPixels(bmp: ImageBitmap) {
  const canvas = new OffscreenCanvas(bmp.width, bmp.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser has no 2D canvas.')
  ctx.drawImage(bmp, 0, 0)
  bmp.close()
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data
}

/** Size to work at: the photo's own size, shrunk so the long side is at most maxSide. */
export function workingSize(photo: Photo, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(photo.width, photo.height))
  return { width: Math.round(photo.width * scale), height: Math.round(photo.height * scale) }
}

/** The photo's RGBA bytes at its own full size (the label map's size). */
export async function photoPixels(photo: Photo) {
  const bmp = await createImageBitmap(await fetchBlob(photoUrl(photo.id)))
  if (bmp.width !== photo.width || bmp.height !== photo.height) {
    bmp.close()
    throw new Error(`${photo.id}.jpg is not ${photo.width}×${photo.height} as project.json says; re-run prep for it.`)
  }
  return toPixels(bmp)
}

async function load(photo: Photo, maxSide: number): Promise<Prepared> {
  const { width, height } = workingSize(photo, maxSide)
  const [photoBlob, labelBlob] = await Promise.all([fetchBlob(photoUrl(photo.id)), fetchBlob(labelUrl(photo.id))])
  const [photoBmp, labelBmp] = await Promise.all([
    createImageBitmap(photoBlob, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' }),
    // Labels are ids, not colours: no colour management, no smoothing between ids.
    createImageBitmap(labelBlob, {
      resizeWidth: width, resizeHeight: height, resizeQuality: 'pixelated',
      colorSpaceConversion: 'none', premultiplyAlpha: 'none',
    }),
  ])
  return prepare(toPixels(photoBmp), toPixels(labelBmp), width, height)
}

// shortcut: prepared photos are cached for the whole session and run on the main thread;
// move prepare() into a Worker and add LRU eviction if the house passes ~40 photos.
const cache = new Map<string, Promise<Prepared>>()

/** Prepared pixels for a photo at a working size. `version` busts the cache after a label edit. */
export function getPrepared(photo: Photo, maxSide: number, version = 0): Promise<Prepared> {
  const key = `${photo.id}@${maxSide}#${version}`
  let p = cache.get(key)
  if (!p) {
    p = load(photo, maxSide)
    p.catch(() => cache.delete(key))   // a failed load can be retried
    cache.set(key, p)
  }
  return p
}

// Label versions: the fix brush bumps a photo's version after saving its labels, which drops the
// cached preparation and makes every painter of that photo (board and lightbox) prepare it again.
const versions = new Map<string, number>()
const listeners = new Set<() => void>()

export function labelsChanged(photoId: string) {
  for (const key of [...cache.keys()]) if (key.startsWith(`${photoId}@`)) cache.delete(key)
  versions.set(photoId, (versions.get(photoId) ?? 0) + 1)
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Re-renders when the photo's labels are saved; pass the result to getPrepared as `version`. */
export function useLabelVersion(photoId: string) {
  return useSyncExternalStore(subscribe, () => versions.get(photoId) ?? 0)
}
