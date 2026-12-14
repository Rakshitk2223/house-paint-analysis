import { describe, expect, it } from 'vitest'
import { applyStroke, decodeLabels, encodeLabels, forDisc, pickPaintId, replay, type LabelMap, type Stroke } from './brush'
import type { Photo } from './types'

const W = 40, H = 20
const blank = (fill = 0): LabelMap => ({ ids: new Uint8Array(W * H).fill(fill), width: W, height: H })
const at = (m: LabelMap, x: number, y: number) => m.ids[y * m.width + x]

const photo: Photo = {
  id: 't', title: 't', room: '', width: W, height: H,
  regions: [
    { id: 1, kind: 'wall', area: 0, surface: '' },
    { id: 2, kind: 'cabinet', area: 0, surface: '' },
    { id: 3, kind: 'ceiling', area: 0, surface: '' },
  ],
}

describe('strokes', () => {
  it('a disc covers its radius and clips at the edges', () => {
    const hit: number[] = []
    forDisc(W, H, 0, 0, 2, (i) => hit.push(i))
    // Quarter disc of radius 2 at the corner: (0,0),(1,0),(2,0),(0,1),(1,1),(0,2)
    expect(hit.sort((a, b) => a - b)).toEqual([0, 1, 2, W, W + 1, 2 * W])
  })

  it('keep writes 0 and paint writes the region id', () => {
    const m = blank(1)
    applyStroke(m, { tool: 'keep', id: 0, radius: 1, points: [5, 5] })
    expect(at(m, 5, 5)).toBe(0)
    expect(at(m, 7, 5)).toBe(1)
    applyStroke(m, { tool: 'paint', id: 3, radius: 1, points: [5, 5] })
    expect(at(m, 5, 5)).toBe(3)
  })

  it('a fast drag leaves no gaps between its points', () => {
    const m = blank()
    applyStroke(m, { tool: 'paint', id: 1, radius: 1, points: [2, 10, 37, 10] })
    for (let x = 2; x <= 37; x++) expect(at(m, x, 10)).toBe(1)
    expect(at(m, 20, 12)).toBe(0)
  })

  it('replay applies strokes in order and leaves the base alone; dropping the last one is undo', () => {
    const base = blank(1)
    const strokes: Stroke[] = [
      { tool: 'keep', id: 0, radius: 2, points: [10, 10] },
      { tool: 'paint', id: 3, radius: 1, points: [10, 10] },
    ]
    const both = replay(base, strokes)
    expect(at(both, 10, 10)).toBe(3)
    expect(at(both, 11, 11)).toBe(0)
    expect(at(base, 10, 10)).toBe(1)
    const undone = replay(base, strokes.slice(0, -1))
    expect(at(undone, 10, 10)).toBe(0)
  })
})

describe('pickPaintId', () => {
  it('extends the region under the start', () => {
    const m = blank(2)
    expect(pickPaintId(m, photo, 5, 5, 3)).toBe(2)
  })

  it('on an unpainted start, borrows the nearest wall or ceiling inside the brush', () => {
    const m = blank()
    m.ids[5 * W + 9] = 1    // wall, 4 px away
    m.ids[5 * W + 7] = 2    // cabinet, nearer, but not borrowable
    m.ids[5 * W + 3] = 3    // ceiling, 2 px away: nearest borrowable
    expect(pickPaintId(m, photo, 5, 5, 5)).toBe(3)
  })

  it('ignores the stroke when nothing borrowable is in reach, or the start is off the photo', () => {
    const m = blank()
    m.ids[5 * W + 30] = 1
    expect(pickPaintId(m, photo, 5, 5, 4)).toBeNull()
    expect(pickPaintId(m, photo, -1, 5, 4)).toBeNull()
  })

  it('never extends an id the project does not list', () => {
    const m = blank(9)
    m.ids[5 * W + 6] = 1
    expect(pickPaintId(m, photo, 5, 5, 2)).toBe(1)
    expect(pickPaintId(blank(9), photo, 5, 5, 2)).toBeNull()
  })
})

describe('label PNG', () => {
  it('round-trips ids as RGB with red = green = blue = id', () => {
    const m = blank()
    m.ids[0] = 250; m.ids[W * H - 1] = 7
    const png = encodeLabels(m)
    const back = decodeLabels(png)
    expect(back.width).toBe(W)
    expect(back.height).toBe(H)
    expect(Array.from(back.ids)).toEqual(Array.from(m.ids))
  })
})
