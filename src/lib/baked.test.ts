import { describe, expect, it } from 'vitest'
import { bakedImage, bakedKey } from './baked'
import type { RegionColours } from './recolour'
import type { Photo } from './types'

const photo: Photo = {
  id: 'hall-1', title: 'Hall', room: 'Hall', width: 1350, height: 1800,
  regions: [{ id: 1, kind: 'wall', area: 0.5, surface: '' }, { id: 7, kind: 'ceiling', area: 0.2, surface: '' }],
}
const colours = (c: Record<number, string>): RegionColours => Array.from({ length: 256 }, (_, i) => c[i] ?? null)

describe('baked images', () => {
  it('one key per visible result: other colours differ, regions the photo lacks do not matter', () => {
    const a = bakedKey(photo, colours({ 1: '#cfc0ae', 7: '#ffffff' }))
    expect(bakedKey(photo, colours({ 1: '#cfc0ae', 7: '#ffffff', 9: '#000000' }))).toBe(a)
    expect(bakedKey(photo, colours({ 7: '#cfc0ae', 1: '#ffffff' }))).not.toBe(a)
    expect(bakedKey({ ...photo, id: 'hall-2' }, colours({ 1: '#cfc0ae', 7: '#ffffff' }))).not.toBe(a)
  })

  it('gives real pixel widths for a portrait photo, and null when there is no finished image', () => {
    const c = colours({ 1: '#cfc0ae' })
    expect(bakedImage({ [bakedKey(photo, c)]: 'hall-1-abc' }, photo, c)).toEqual({
      src: '/data/baked/hall-1-abc-1400.webp',
      srcSet: '/data/baked/hall-1-abc-800.webp 600w, /data/baked/hall-1-abc-1400.webp 1050w',
    })
    expect(bakedImage({}, photo, c)).toBe(null)
    expect(bakedImage(undefined, photo, c)).toBe(null)
  })
})
