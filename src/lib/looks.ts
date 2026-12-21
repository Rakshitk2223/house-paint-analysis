import type { PaletteColour, Scheme } from './types'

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

/** ‹ ›: Original (unless left out, as in favourites mode), then each theme's main variant, wrapping round. */
export function stepTheme(themes: Theme[], lookId: string | null, by: number, withOriginal = true): string | null {
  if (!withOriginal) {
    if (themes.length === 0) return lookId
    const at = themeIndex(themes, lookId)
    const to = at === -1 ? (by > 0 ? 0 : themes.length - 1) : (((at + by) % themes.length) + themes.length) % themes.length
    return themes[to].main.id
  }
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

/** Every paint a theme uses across its variants (wall colours with their codes), once each, in first-seen order.
 *  Vinyl wraps (no code) and one-off custom colours are left out: this is the list to read codes from. */
export function paintsOf(t: Theme): PaletteColour[] {
  const seen = new Map<string, PaletteColour>()
  for (const s of t.variants) for (const c of s.palette) {
    if (c.key.startsWith('custom-') || c.key.endsWith('-wrap')) continue
    const id = c.code ?? c.hex.toLowerCase()
    if (!seen.has(id)) seen.set(id, c)
  }
  return [...seen.values()]
}

/** "Basra Pearl-N 0974 / Coromandel Indigo SA35 / …" for a look: its paints, each with its code. */
export const paintCodes = (s: Scheme) =>
  s.palette.filter((c) => !c.key.startsWith('custom-') && !c.key.endsWith('-wrap')).map((c) => (c.code ? `${c.name} ${c.code}` : c.name)).join(' / ')

/** Shade cards the looks were built from, in the order they first appear (newest card first in project.json). */
export const booksOf = (schemes: Scheme[]) => [...new Set(schemes.flatMap((s) => (s.book?.trim() ? [s.book.trim()] : [])))]

/** Only the themes built from one shade card. */
export const bookThemes = (themes: Theme[], book: string) => themes.filter((t) => t.variants.some((s) => s.book?.trim() === book))

/** A favourite: the look id, plus its theme + variant so a renamed id can be found again. */
export interface Fav extends LookMemo { id: string }

/** Favourites against the current looks: kept by id, else remapped by theme + variant, else dropped. No repeats. */
export function resolveFavs(schemes: Scheme[], favs: Fav[]): Fav[] {
  const byId = new Map(schemes.map((s) => [s.id, s]))
  const out: Fav[] = []
  for (const f of favs) {
    const s = byId.get(f.id) ?? schemes.find((x) => familyOf(x) === f.theme && variantLabel(x) === f.variant)
    if (s && !out.some((o) => o.id === s.id)) out.push({ id: s.id, ...memoOf(s) })
  }
  return out
}

/** Only the favourited variants, in theme order; a theme with none is left out. Opens on its main if that's a favourite. */
export function favThemes(themes: Theme[], ids: ReadonlySet<string>): Theme[] {
  return themes.flatMap((t) => {
    const variants = t.variants.filter((s) => ids.has(s.id))
    return variants.length ? [{ ...t, variants, main: ids.has(t.main.id) ? t.main : variants[0] }] : []
  })
}

/** Where to go when the current look is un-hearted in favourites mode: the next favourite, or null when none are left. */
export function nextFavourite(themes: Theme[], ids: ReadonlySet<string>, removing: string): string | null {
  const flat = favThemes(themes, ids).flatMap((t) => t.variants.map((s) => s.id))
  const at = flat.indexOf(removing)
  const rest = flat.filter((id) => id !== removing)
  if (rest.length === 0) return null
  return at === -1 ? rest[0] : rest[at % rest.length]   // the one after it, wrapping round
}

/** "Theme – Variant: body / accent (codes)", one line per favourite, in theme order, for pasting into a chat. */
export function favouritesText(themes: Theme[], ids: ReadonlySet<string>): string {
  return favThemes(themes, ids).flatMap((t) => t.variants.map((s) => {
    const paints = s.palette.filter((c, i, all) => !c.key.startsWith('custom-') && all.findIndex((x) => x.hex.toLowerCase() === c.hex.toLowerCase()) === i)
    const codes = paints.map((c) => c.code).filter(Boolean)
    const name = t.name === OTHER_FAMILY ? s.name : `${t.name}, variant "${variantLabel(s)}"`
    return `${name}: ${paints.map((c) => c.name || c.hex.toUpperCase()).join(' / ')}${codes.length ? ` (${codes.join(', ')})` : ''}`
  })).join('\n')
}
