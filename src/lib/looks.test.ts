import { describe, expect, it } from 'vitest'
import { OTHER_FAMILY, memoOf, resolveLook, shortName, stepTheme, stepVariant, stripOf, themesOf, variantLabel } from './looks'
import type { Scheme } from './types'

const look = (id: string, family?: string, variant?: string, isDefault?: boolean, hexes = ['#aaaaaa']): Scheme => ({
  id, name: id, family, variant, isDefault, mood: '', notes: '', defaults: {}, assign: {},
  palette: hexes.map((hex, i) => ({ key: `k${i}`, name: '', code: null, hex })),
})

const schemes = [
  look('legacy'),                                  // no family, no variant: its own theme, listed last
  look('sand-min', 'Sand', 'Minimal accents'),
  look('sand-std', 'Sand', 'Standard', true),
  look('moss-std', 'Moss', 'Standard'),            // no isDefault anywhere in Moss: the first is main
  look('old-haldi', 'Haldi'),                      // family but no variant: a theme of its own
  look('sand-bold', 'Sand', 'Bold accents'),
  look('moss-tri', 'Moss', 'Tri-tone'),
]
const themes = themesOf(schemes)

describe('themesOf', () => {
  it('groups variants by family in first-seen order, looks with no family last', () => {
    expect(themes.map((t) => [t.name, t.variants.map((s) => s.id)])).toEqual([
      ['Sand', ['sand-min', 'sand-std', 'sand-bold']],
      ['Moss', ['moss-std', 'moss-tri']],
      ['Haldi', ['old-haldi']],
      [OTHER_FAMILY, ['legacy']],
    ])
  })

  it('opens each theme on its isDefault variant, else its first', () => {
    expect(themes.map((t) => t.main.id)).toEqual(['sand-std', 'moss-std', 'old-haldi', 'legacy'])
  })

  it('labels a variant by `variant`, or by its name without the family when it has none', () => {
    expect(variantLabel(schemes[1])).toBe('Minimal accents')
    expect(variantLabel({ ...look('x', 'Haldi'), name: 'Haldi – Ginger Root' })).toBe('Ginger Root')
  })
})

describe('stepTheme', () => {
  it('flips Original then each theme, landing on its main variant, wrapping both ways', () => {
    expect(stepTheme(themes, null, 1)).toBe('sand-std')
    expect(stepTheme(themes, 'sand-bold', 1)).toBe('moss-std')   // from any Sand variant
    expect(stepTheme(themes, 'moss-tri', -1)).toBe('sand-std')
    expect(stepTheme(themes, 'legacy', 1)).toBe(null)
    expect(stepTheme(themes, null, -1)).toBe('legacy')
  })

  it('with no looks, stays on Original', () => {
    expect(stepTheme([], null, 1)).toBe(null)
  })
})

describe('stepVariant', () => {
  it('steps within the theme, wrapping, and does nothing on Original or a one-look theme', () => {
    expect(stepVariant(themes, 'sand-std', 1)).toBe('sand-bold')
    expect(stepVariant(themes, 'sand-bold', 1)).toBe('sand-min')
    expect(stepVariant(themes, 'sand-min', -1)).toBe('sand-bold')
    expect(stepVariant(themes, null, 1)).toBe(null)
    expect(stepVariant(themes, 'legacy', 1)).toBe('legacy')
  })
})

describe('resolveLook', () => {
  it('keeps a look that exists, and Original', () => {
    expect(resolveLook(schemes, 'moss-tri', null)).toBe('moss-tri')
    expect(resolveLook(schemes, null, null)).toBe(null)
  })

  it('finds a renamed look by theme + variant, then by theme, else the first theme main', () => {
    expect(resolveLook(schemes, 'gone', memoOf(schemes[5]))).toBe('sand-bold')
    expect(resolveLook(schemes, 'gone', { theme: 'Moss', variant: 'Removed' })).toBe('moss-std')
    expect(resolveLook(schemes, 'gone', { theme: 'Nope', variant: 'Standard' })).toBe('sand-std')
    expect(resolveLook(schemes, 'gone', null)).toBe('sand-std')
    expect(resolveLook([], 'gone', null)).toBe(null)
  })
})

describe('stripOf', () => {
  it('drops repeated paint (a single-tone look uses one hex for body and accent)', () => {
    expect(stripOf(look('s', 'F', undefined, undefined, ['#BCA381', '#bca381', '#eaeae9']))).toEqual(['#bca381', '#eaeae9'])
  })

  it('a tri look shows its three paints plus the ceiling white', () => {
    expect(stripOf(look('t', 'F', undefined, undefined, ['#bca381', '#9a533d', '#5a6d52', '#eaeae9']))).toHaveLength(4)
  })
})

describe('shortName', () => {
  it('drops the family prefix and its dash, and keeps names without one', () => {
    expect(shortName({ ...look('x', 'Haldi & Honey'), name: 'Haldi & Honey – Ginger Root + Honey Oatmeal-N accent' }))
      .toBe('Ginger Root + Honey Oatmeal-N accent')
    expect(shortName({ ...look('y'), name: 'Terracotta' })).toBe('Terracotta')
  })
})
