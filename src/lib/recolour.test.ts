import { describe, expect, it } from 'vitest'
import { normaliseHex } from './colour'
import { paintPixel, prepare, regionColours, render, SHADING } from './recolour'
import { onScheme, setAssign, setCustom, sourceFor, surfaceRows } from './surfaces'
import type { Photo, Project, Scheme } from './types'

const rgba = (n: number) => new Uint8ClampedArray(n * 4)

const scheme = (over: Partial<Scheme> = {}): Scheme => ({
  id: 's', name: 'S', mood: '', notes: '',
  palette: [{ key: 'a', name: 'A', code: null, hex: '#9AA58A' }],
  defaults: { wall: 'a' }, assign: {},
  ...over,
})

const photo = (over: Partial<Photo> = {}): Photo => ({
  id: 'p', title: 'p', room: '', width: 10, height: 10,
  regions: [{ id: 1, kind: 'wall', area: 0.5, surface: '' }],
  ...over,
})

/** 10×10: left 5 columns are region 1 with a vertical brightness ramp, right half unpaintable. */
function ramp() {
  const W = 10, H = 10
  const px = rgba(W * H), lb = rgba(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (y * W + x) * 4, v = 60 + y * 15
    px.set([v, v * 0.8, v * 0.5, 255], p)
    lb.set([x < 5 ? 1 : 0, 0, 0, 255], p)
  }
  return { W, H, px, lb, prep: prepare(px, lb, W, H) }
}

describe('normaliseHex', () => {
  it('lower-cases', () => expect(normaliseHex('#FFAA00')).toBe('#ffaa00'))
  it('takes shorthand, spaces and a missing #', () => expect(normaliseHex(' fa0 ')).toBe('#ffaa00'))
  it('rejects junk', () => {
    expect(normaliseHex('#12345')).toBeNull()
    expect(normaliseHex('red')).toBeNull()
  })
})

describe('prepare (feather)', () => {
  const { W, prep } = ramp()
  it('fully covers interior paintable pixels', () => expect(prep.alpha[5 * W + 2]).toBe(255))
  it('partly covers the corner of the mask', () => expect(prep.alpha[0]).toBeGreaterThan(0))
  it('lets a rim pixel outside the mask borrow its neighbour region', () => {
    expect(prep.alpha[5 * W + 5]).toBeGreaterThan(0)
    expect(prep.region[5 * W + 5]).toBe(1)
  })
  it('leaves far unpaintable pixels alone', () => expect(prep.alpha[5 * W + 7]).toBe(0))
  it('rejects a label map of a different size', () => {
    expect(() => prepare(rgba(100), rgba(99), 10, 10)).toThrow()
  })
})

describe('render', () => {
  const { W, H, px, prep } = ramp()
  const out = rgba(W * H)
  render(prep, regionColours(scheme(), photo()), out)

  it('shows the exact swatch at the median brightness', () => {
    let best = Infinity, row = -1
    for (let y = 1; y < H - 1; y++) {
      const d = Math.abs(prep.y[y * W + 2] - prep.median[1])
      if (d < best) { best = d; row = y }
    }
    const p = (row * W + 2) * 4
    expect([...out.slice(p, p + 3)]).toEqual([0x9a, 0xa5, 0x8a])
  })
  it('keeps the photo shading', () => expect(out[(1 * W + 2) * 4 + 1]).toBeLessThan(out[(8 * W + 2) * 4 + 1]))
  it('leaves unpaintable pixels as photographed', () => {
    const p = (5 * W + 8) * 4
    expect([...out.slice(p, p + 3)]).toEqual([...px.slice(p, p + 3)])
  })

  it('keeps a blown highlight in the paint colour (shading is clamped, not white-out)', () => {
    // one very bright pixel among dark ones, painted deep teal
    const n = 16, ph = rgba(n), lb = rgba(n)
    for (let i = 0; i < n; i++) {
      const v = i === 5 ? 255 : 40
      ph.set([v, v, v, 255], i * 4)
      lb.set([1, 0, 0, 255], i * 4)
    }
    const o = rgba(n)
    const colours = new Array(256).fill(null)
    colours[1] = '#2f5d62'
    const prep = prepare(ph, lb, 4, 4)
    expect(prep.shade[5]).toBeCloseTo(SHADING.max, 5)
    render(prep, colours, o)
    const [r, g, b] = o.slice(20, 23)
    expect(r).toBeLessThan(g)            // still teal: red lowest
    expect(g).toBeLessThan(140)          // not washed toward white
    expect(b).toBeGreaterThan(0x62)      // a bit lighter than the swatch
  })

  it('never darkens a shadow below the clamp', () => {
    const n = 16, ph = rgba(n), lb = rgba(n)
    for (let i = 0; i < n; i++) {
      const v = i === 0 ? 2 : 200
      ph.set([v, v, v, 255], i * 4)
      lb.set([1, 0, 0, 255], i * 4)
    }
    expect(prepare(ph, lb, 4, 4).shade[0]).toBeCloseTo(SHADING.min, 5)
  })

  it('rolls a very light paint toward white once it passes 1', () => {
    const n = 16, ph = rgba(n), lb = rgba(n)
    for (let i = 0; i < n; i++) {
      const v = i === 5 ? 255 : 120
      ph.set([v, v, v, 255], i * 4)
      lb.set([1, 0, 0, 255], i * 4)
    }
    const o = rgba(n)
    const colours = new Array(256).fill(null)
    colours[1] = '#fff4e0'
    render(prepare(ph, lb, 4, 4), colours, o)
    const [r, g, b] = o.slice(20, 23)
    expect(r).toBe(255)
    expect(g).toBeGreaterThanOrEqual(b)  // warm cast kept, no channel flips
  })

  it('gamma 1 reproduces the full-ratio spec', () => {
    const { W, px, lb } = ramp()
    const full = prepare(px, lb, W, 10, { gamma: 1, min: 0, max: Infinity })
    const i = 8 * W + 2
    expect(full.shade[i]).toBeCloseTo(full.y[i] / full.median[1], 5)
  })
})

describe('paintPixel (brush preview)', () => {
  it('matches render for a fully covered pixel of the same region', () => {
    const { W, H, prep } = ramp()
    const colours = new Array(256).fill(null); colours[1] = '#2f6f6a'
    const full = rgba(W * H); render(prep, colours, full)
    const one = rgba(W * H)
    for (const i of [2 * W + 2, 5 * W + 2, 8 * W + 3]) {     // inside the mask, away from the feathered rim and photo edge
      paintPixel(prep, i, 1, '#2f6f6a', one)
      expect(Array.from(one.subarray(i * 4, i * 4 + 4))).toEqual(Array.from(full.subarray(i * 4, i * 4 + 4)))
    }
  })
})

describe('which colour a region gets', () => {
  it('uses defaults[kind], lower-cased', () => expect(regionColours(scheme(), photo())[1]).toBe('#9aa58a'))
  it('lets assign override defaults; null keeps the original', () => {
    expect(regionColours(scheme({ assign: { 'p#1': null } }), photo())[1]).toBeNull()
  })
  it('links a named surface across photos', () => {
    const s = scheme({ palette: [...scheme().palette, { key: 'b', name: 'B', code: null, hex: '#112233' }], assign: { hall: 'b' } })
    const a = photo({ id: 'a', regions: [{ id: 3, kind: 'wall', area: 0.1, surface: 'hall' }] })
    const b = photo({ id: 'b', regions: [{ id: 7, kind: 'wall', area: 0.2, surface: 'hall' }] })
    expect(regionColours(s, a)[3]).toBe('#112233')
    expect(regionColours(s, b)[7]).toBe('#112233')
  })
  it('paints nothing for Original', () => expect(regionColours(null, photo()).every((c) => c === null)).toBe(true))
})

describe('surface edits', () => {
  const project: Project = { photos: [photo()], schemes: [scheme()] }

  it('back to default removes the assignment', () => {
    const p = onScheme('s', setAssign('p#1', undefined))(onScheme('s', setAssign('p#1', 'a'))(project))
    expect(Object.hasOwn(p.schemes[0].assign, 'p#1')).toBe(false)
  })
  it('a custom colour becomes its own palette entry, assigned to the surface', () => {
    const p = onScheme('s', setCustom('p#1', '#abcdef'))(project)
    const row = surfaceRows(p)[0]
    const src = sourceFor(p.schemes[0], row)
    expect(src.by).toBe('assign')
    expect(p.schemes[0].palette.find((c) => c.key === src.key)?.hex).toBe('#abcdef')
    // editing it again updates the same entry instead of adding another
    const p2 = onScheme('s', setCustom('p#1', '#000000'))(p)
    expect(p2.schemes[0].palette).toHaveLength(2)
  })
  it('ignores an edit to a scheme that no longer exists (replay after a conflict)', () => {
    expect(onScheme('gone', setAssign('p#1', 'a'))(project)).toEqual(project)
  })
})
