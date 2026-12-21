import { describe, expect, it } from 'vitest'
import { OTHER_FAMILY, bookThemes, booksOf, paintCodes, paintsOf, favThemes, favouritesText, memoOf, nextFavourite, resolveFavs, resolveLook, shortName, stepTheme, stepVariant, stripOf, themesOf, variantLabel } from './looks'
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

describe('favourites', () => {
  const ids = new Set(['sand-bold', 'sand-min', 'moss-tri', 'legacy'])
  const favs = favThemes(themes, ids)

  it('keeps only favourited variants and themes, opening on the main only if it is a favourite', () => {
    expect(favs.map((t) => [t.name, t.variants.map((s) => s.id), t.main.id])).toEqual([
      ['Sand', ['sand-min', 'sand-bold'], 'sand-min'],   // Standard isn't a favourite: the first favourite opens
      ['Moss', ['moss-tri'], 'moss-tri'],
      [OTHER_FAMILY, ['legacy'], 'legacy'],
    ])
  })

  it('steps favourite themes without Original, and variants within the favourites', () => {
    expect(stepTheme(favs, 'sand-bold', 1, false)).toBe('moss-tri')
    expect(stepTheme(favs, 'legacy', 1, false)).toBe('sand-min')       // wraps past Original
    expect(stepTheme(favs, null, -1, false)).toBe('legacy')             // from Original: the last
    expect(stepTheme(favs, 'sand-std', 1, false)).toBe('sand-min')      // a look outside the favourites: the first
    expect(stepVariant(favs, 'sand-bold', 1)).toBe('sand-min')
    expect(stepTheme([], 'x', 1, false)).toBe('x')
  })

  it('un-hearting the current look moves to the next favourite, or null when none are left', () => {
    expect(nextFavourite(themes, ids, 'sand-bold')).toBe('moss-tri')
    expect(nextFavourite(themes, ids, 'legacy')).toBe('sand-min')       // wraps
    expect(nextFavourite(themes, new Set(['moss-tri']), 'moss-tri')).toBe(null)
  })

  it('remaps a stale id by theme + variant, drops one that is gone, and never repeats', () => {
    const stored = [
      { id: 'sand-bold', theme: 'Sand', variant: 'Bold accents' },
      { id: 'renamed', theme: 'Moss', variant: 'Tri-tone' },             // id changed: found by memo
      { id: 'gone', theme: 'Nope', variant: 'Standard' },                // removed: dropped
      { id: 'old-bold', theme: 'Sand', variant: 'Bold accents' },        // remaps onto one already kept
    ]
    expect(resolveFavs(schemes, stored)).toEqual([
      { id: 'sand-bold', theme: 'Sand', variant: 'Bold accents' },
      { id: 'moss-tri', theme: 'Moss', variant: 'Tri-tone' },
    ])
  })

  it('copies one plain line per favourite: theme – variant: paints (codes)', () => {
    const named = themesOf([{
      ...look('o-std', 'Oxblood & Oat', 'Standard', true),
      palette: [
        { key: 'body', name: 'Warmstone', code: '0N02', hex: '#C6B9A6' },
        { key: 'accent', name: 'Fizzy Cola-N', code: '9987', hex: '#713F3C' },
        { key: 'pillar', name: 'Warmstone', code: '0N02', hex: '#c6b9a6' },   // same paint twice: listed once
        { key: 'custom-x', name: '', code: null, hex: '#123456' },          // a one-off override: left out
      ],
    }])
    expect(favouritesText(named, new Set(['o-std']))).toBe('Oxblood & Oat, variant "Standard": Warmstone / Fizzy Cola-N (0N02, 9987)')
  })
})

describe('booksOf / bookThemes', () => {
  const card = (s: Scheme, book: string): Scheme => ({ ...s, book })
  const withBooks = [card(look('rc-std', 'Royale Calm', 'Standard', true), 'AP Royale card'), card(look('rc-bold', 'Royale Calm', 'Bold accents'), 'AP Royale card'),
    card(look('bg-std', 'Berger Sky', 'Standard'), ' Berger card '), ...schemes]
  it('lists each card once, in first-seen order, trimmed', () => {
    expect(booksOf(withBooks)).toEqual(['AP Royale card', 'Berger card'])
    expect(booksOf(schemes)).toEqual([])
  })
  it('keeps only the themes built from that card, with all their variants', () => {
    const t = bookThemes(themesOf(withBooks), 'AP Royale card')
    expect(t.map((x) => [x.name, x.variants.map((s) => s.id)])).toEqual([['Royale Calm', ['rc-std', 'rc-bold']]])
    expect(bookThemes(themesOf(withBooks), 'Berger card').map((x) => x.name)).toEqual(['Berger Sky'])
  })
})

describe('paintsOf / paintCodes', () => {
  const p = (key: string, name: string, code: string | null, hex: string) => ({ key, name, code, hex })
  const std: Scheme = { ...look('i-std', 'Indigo', 'Standard', true), palette: [p('body', 'Basra Pearl', '0974', '#e2d6c2'), p('accent', 'Coromandel Indigo', 'SA35', '#363955'), p('ceiling', 'Morning Glory', '0765', '#f1ece2')] }
  const tri: Scheme = { ...look('i-tri', 'Indigo', 'Tri-tone'), palette: [...std.palette, p('bed', 'Ethnic Brown', '8589', '#a16646'), p('custom-x', '', null, '#123456')] }
  const wrap: Scheme = { ...look('i-cup', 'Indigo', '+ cupboards'), palette: [...std.palette, p('lower-wrap', 'Ink (vinyl)', null, '#2f4254')] }
  it('lists each paint once across the variants, with no vinyl or one-off colours', () => {
    expect(paintsOf(themesOf([std, tri, wrap])[0]).map((c) => c.code)).toEqual(['0974', 'SA35', '0765', '8589'])
  })
  it('spells a look as name + code', () => {
    expect(paintCodes(std)).toBe('Basra Pearl 0974 / Coromandel Indigo SA35 / Morning Glory 0765')
  })
})
