import type { Scheme } from './types'

/** Looks written before families existed are grouped here, after every named family. */
export const OTHER_FAMILY = 'Other'

export const familyOf = (s: Scheme) => s.family?.trim() || OTHER_FAMILY

/** A theme is one palette; its variants place it differently (accents, cupboards, a third colour). */
export interface Theme {
  key: string
  name: string
  variants: Scheme[]
  main: Scheme   // the variant ‹ › and the picker card land on
}

/** A look with `variant` joins its family's theme. One without is a theme of its own (older files). */
const themeKey = (s: Scheme) => (s.variant?.trim() ? `family:${familyOf(s)}` : `look:${s.id}`)

/** The variant's short label: its `variant`, or for a look with none, its name without the family. */
export const variantLabel = (s: Scheme) => s.variant?.trim() || shortName(s)

/** Themes in the order the project lists them, looks with no family last. */
export function themesOf(schemes: Scheme[]): Theme[] {
  const groups = new Map<string, Scheme[]>()
  for (const s of schemes) {
    const k = themeKey(s)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(s)
  }
  const themes = [...groups].map(([key, variants]): Theme => ({
    key,
    name: familyOf(variants[0]),
    variants,
    main: variants.find((s) => s.isDefault) ?? variants[0],
  }))
  return [...themes.filter((t) => t.name !== OTHER_FAMILY), ...themes.filter((t) => t.name === OTHER_FAMILY)]
}

export const themeIndex = (themes: Theme[], lookId: string | null) =>
  themes.findIndex((t) => t.variants.some((s) => s.id === lookId))

/** ‹ ›: Original, then each theme's main variant, wrapping round. */
export function stepTheme(themes: Theme[], lookId: string | null, by: number): string | null {
  const order = [null, ...themes.map((t) => t.main.id)]
  const from = themeIndex(themes, lookId) + 1   // Original (or a look that's gone) = slot 0
  return order[(((from + by) % order.length) + order.length) % order.length]
}

/** , .: the next variant of the current theme, wrapping round. Original has no variants. */
export function stepVariant(themes: Theme[], lookId: string | null, by: number): string | null {
  const theme = themes[themeIndex(themes, lookId)]
  if (!theme) return lookId
  const at = theme.variants.findIndex((s) => s.id === lookId)
  return theme.variants[(((at + by) % theme.variants.length) + theme.variants.length) % theme.variants.length].id
}

/** What we remember besides the id, so a look whose id was renamed is still found by theme + variant. */
export interface LookMemo { theme: string; variant: string }

export const memoOf = (s: Scheme): LookMemo => ({ theme: familyOf(s), variant: variantLabel(s) })

/**
 * The look to show for a remembered id. Original stays Original. A look that's gone is found again by
 * theme + variant, then by theme (its main variant), and otherwise falls back to the first theme's main.
 */
export function resolveLook(schemes: Scheme[], lookId: string | null, memo: LookMemo | null): string | null {
  if (lookId === null || schemes.some((s) => s.id === lookId)) return lookId
  const themes = themesOf(schemes)
  if (themes.length === 0) return null
  const same = memo && schemes.find((s) => familyOf(s) === memo.theme && variantLabel(s) === memo.variant)
  if (same) return same.id
  const theme = memo && themes.find((t) => t.name === memo.theme)
  return (theme ?? themes[0]).main.id
}

/** Distinct paint colours of a look, in palette order, for its strip. */
export const stripOf = (s: Scheme) => [...new Set(s.palette.map((c) => c.hex.toLowerCase()))]

/** The name without its family prefix: "Haldi & Honey – Ginger Root" under Haldi & Honey reads "Ginger Root". */
export function shortName(s: Scheme) {
  const family = familyOf(s)
  if (!s.name.startsWith(family)) return s.name
  return s.name.slice(family.length).replace(/^[\s–—:,-]+/, '') || s.name
}
