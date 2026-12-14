import type { Scheme, Tone } from './types'

/** Looks written before families existed are grouped here, after every named family. */
export const OTHER_FAMILY = 'Other'

export type ToneFilter = 'all' | Tone

export const familyOf = (s: Scheme) => s.family?.trim() || OTHER_FAMILY

const passes = (s: Scheme, filter: ToneFilter) => filter === 'all' || s.tone === filter

/** Families in the order the project lists them (Other last), each with its looks that pass the filter. */
export function lookFamilies(schemes: Scheme[], filter: ToneFilter): [string, Scheme[]][] {
  // Order families over every look, so flipping the filter never reshuffles them.
  const groups = new Map<string, Scheme[]>()
  for (const s of schemes) {
    const f = familyOf(s)
    if (!groups.has(f)) groups.set(f, [])
    if (passes(s, filter)) groups.get(f)!.push(s)
  }
  const other = groups.get(OTHER_FAMILY)
  groups.delete(OTHER_FAMILY)
  if (other) groups.set(OTHER_FAMILY, other)
  return [...groups].filter(([, looks]) => looks.length > 0)
}

/** The flip-through order: Original first, then every filtered look family by family. */
export function lookOrder(schemes: Scheme[], filter: ToneFilter): (string | null)[] {
  return [null, ...lookFamilies(schemes, filter).flatMap(([, looks]) => looks.map((s) => s.id))]
}

/** The look `step` places away from `current` in the flip-through order, wrapping round. */
export function stepLook(schemes: Scheme[], filter: ToneFilter, current: string | null, step: number): string | null {
  const order = lookOrder(schemes, filter)
  const at = order.indexOf(current)
  // A look hidden by the filter steps from Original's slot, so ] lands on the first look shown.
  const from = at === -1 ? 0 : at
  return order[(((from + step) % order.length) + order.length) % order.length]
}

/** Distinct paint colours of a look, in palette order, for its strip. */
export const stripOf = (s: Scheme) => [...new Set(s.palette.map((c) => c.hex.toLowerCase()))]

const TONE_ORDER: Tone[] = ['single', 'dual', 'tri']
export const TONE_LABEL: Record<Tone, string> = { single: 'Single', dual: 'Dual', tri: 'Tri' }

/** The tones the project's looks actually use, in a fixed order, so the filter never offers an empty tone. */
export const tonesPresent = (schemes: Scheme[]): Tone[] => TONE_ORDER.filter((t) => schemes.some((s) => s.tone === t))

/** A remembered filter for a tone no look has any more falls back to All. */
export const usableFilter = (schemes: Scheme[], filter: ToneFilter): ToneFilter =>
  filter === 'all' || tonesPresent(schemes).includes(filter) ? filter : 'all'

export const toneCount = (schemes: Scheme[], filter: ToneFilter) => schemes.filter((s) => passes(s, filter)).length

/** The name without its family prefix: "Haldi & Honey – Ginger Root" under Haldi & Honey reads "Ginger Root". */
export function shortName(s: Scheme) {
  const family = familyOf(s)
  if (!s.name.startsWith(family)) return s.name
  return s.name.slice(family.length).replace(/^[\s–—:,-]+/, '') || s.name
}
