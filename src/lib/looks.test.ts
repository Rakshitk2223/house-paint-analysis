import { describe, expect, it } from 'vitest'
import { OTHER_FAMILY, lookFamilies, lookOrder, shortName, stepLook, stripOf, toneCount, tonesPresent, usableFilter } from './looks'
import type { Scheme } from './types'

const look = (id: string, family?: string, tone?: 'single' | 'dual' | 'tri', hexes = ['#aaaaaa']): Scheme => ({
  id, name: id, family, tone, mood: '', notes: '', defaults: {}, assign: {},
  palette: hexes.map((hex, i) => ({ key: `k${i}`, name: '', code: null, hex })),
})

const schemes = [
  look('legacy'),                       // no family: goes to Other, listed last
  look('sand-a', 'Sand', 'single'),
  look('moss-ab', 'Moss', 'dual'),
  look('sand-ab', 'Sand', 'dual'),
  look('moss-a', 'Moss', 'single'),
]

describe('lookFamilies', () => {
  it('groups by family in first-seen order with Other last', () => {
    expect(lookFamilies(schemes, 'all').map(([f, l]) => [f, l.map((s) => s.id)])).toEqual([
      ['Sand', ['sand-a', 'sand-ab']],
      ['Moss', ['moss-ab', 'moss-a']],
      [OTHER_FAMILY, ['legacy']],
    ])
  })

  it('filters by tone and drops empty families; untoned looks only show under All', () => {
    expect(lookFamilies(schemes, 'dual').map(([f, l]) => [f, l.map((s) => s.id)])).toEqual([
      ['Sand', ['sand-ab']],
      ['Moss', ['moss-ab']],
    ])
    expect(toneCount(schemes, 'single')).toBe(2)
    expect(toneCount(schemes, 'all')).toBe(5)
  })

  it('treats a blank family as Other', () => {
    expect(lookFamilies([look('x', '  ')], 'all')[0][0]).toBe(OTHER_FAMILY)
  })
})

describe('stepLook', () => {
  it('flips through Original then each look in family order, wrapping both ways', () => {
    expect(lookOrder(schemes, 'all')).toEqual([null, 'sand-a', 'sand-ab', 'moss-ab', 'moss-a', 'legacy'])
    expect(stepLook(schemes, 'all', null, 1)).toBe('sand-a')
    expect(stepLook(schemes, 'all', 'sand-ab', 1)).toBe('moss-ab')
    expect(stepLook(schemes, 'all', 'legacy', 1)).toBe(null)
    expect(stepLook(schemes, 'all', null, -1)).toBe('legacy')
  })

  it('steps only through the filtered looks; a hidden current look starts from Original', () => {
    expect(stepLook(schemes, 'single', 'sand-a', 1)).toBe('moss-a')
    expect(stepLook(schemes, 'single', 'moss-ab', 1)).toBe('sand-a')
    expect(stepLook(schemes, 'single', 'moss-ab', -1)).toBe('moss-a')
  })

  it('with no looks, stays on Original', () => {
    expect(stepLook([], 'all', null, 1)).toBe(null)
  })
})

describe('stripOf', () => {
  it('drops repeated paint (a single-tone look uses one hex for body and accent)', () => {
    expect(stripOf(look('s', 'F', 'single', ['#BCA381', '#bca381', '#eaeae9']))).toEqual(['#bca381', '#eaeae9'])
  })
})

describe('shortName', () => {
  it('drops the family prefix and its dash, and keeps names without one', () => {
    expect(shortName({ ...look('x', 'Haldi & Honey'), name: 'Haldi & Honey – Ginger Root + Honey Oatmeal-N accent' }))
      .toBe('Ginger Root + Honey Oatmeal-N accent')
    expect(shortName({ ...look('y'), name: 'Terracotta' })).toBe('Terracotta')
  })
})

describe('tone filter', () => {
  it('offers only tones some look has, in a fixed order', () => {
    const tri = [look('a', 'F', 'tri'), look('b', 'F', 'dual'), look('c')]
    expect(tonesPresent(tri)).toEqual(['dual', 'tri'])
  })

  it('a remembered tone nobody uses any more falls back to All', () => {
    const noSingles = [look('a', 'F', 'tri'), look('b', 'F', 'dual')]
    expect(usableFilter(noSingles, 'single')).toBe('all')
    expect(usableFilter(noSingles, 'tri')).toBe('tri')
  })

  it('a tri look shows its three paints plus the ceiling white', () => {
    expect(stripOf(look('t', 'F', 'tri', ['#bca381', '#9a533d', '#5a6d52', '#eaeae9']))).toHaveLength(4)
  })
})
