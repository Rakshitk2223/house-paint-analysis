import { NO_ROOM } from './rooms'
import { surfaceKey } from './recolour'
import type { Project, RegionKind, Scheme } from './types'

/** One physical surface: a named surface (possibly seen in several photos) or a lone region. */
export interface SurfaceRow {
  key: string
  name: string
  room: string
  kind: RegionKind
  area: number        // summed photo fraction, for sorting biggest first
  photos: string[]    // photo titles it appears in
  named: boolean      // listed in project.surfaces (a surface the designer named)
}

const KIND_NAME: Record<RegionKind, string> = { wall: 'Wall', ceiling: 'Ceiling', pillar: 'Pillar', cabinet: 'Cabinet' }
export const kindName = (k: RegionKind) => KIND_NAME[k]

export function surfaceRows(project: Project): SurfaceRow[] {
  const named = new Map((project.surfaces ?? []).map((s) => [s.id, s]))
  const rows = new Map<string, SurfaceRow>()
  for (const photo of project.photos) {
    for (const region of photo.regions) {
      const key = surfaceKey(photo, region)
      const row = rows.get(key)
      if (row) {
        row.area += region.area
        if (!row.photos.includes(photo.title)) row.photos.push(photo.title)
        continue
      }
      const s = named.get(key)
      rows.set(key, {
        key,
        name: s?.name || (region.surface ? region.surface : `${kindName(region.kind)} ${region.id} in ${photo.title}`),
        room: s?.room?.trim() || photo.room.trim() || NO_ROOM,
        kind: region.kind,
        area: region.area,
        photos: [photo.title],
        named: !!s,
      })
    }
  }
  return [...rows.values()]
}

/** Rows grouped by room (first-seen order), biggest surface first within a room. */
export function rowsByRoom(rows: SurfaceRow[]) {
  const rooms = new Map<string, SurfaceRow[]>()
  for (const r of rows) rooms.set(r.room, [...(rooms.get(r.room) ?? []), r])
  for (const list of rooms.values()) list.sort((a, b) => b.area - a.area)
  return [...rooms]
}

/** How a surface gets its colour in a scheme. */
export type Source = { by: 'assign'; key: string | null } | { by: 'default'; key: string | null }

export function sourceFor(scheme: Scheme, row: SurfaceRow): Source {
  if (Object.hasOwn(scheme.assign, row.key)) return { by: 'assign', key: scheme.assign[row.key] }
  return { by: 'default', key: scheme.defaults[row.kind] ?? null }
}

/** Palette key -> number of surfaces using it. */
export function usage(scheme: Scheme, rows: SurfaceRow[]) {
  const counts = new Map<string, number>()
  for (const r of rows) {
    const k = sourceFor(scheme, r).key
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return counts
}

// ---- Edits: pure, so they can be replayed on a fresher file after a save conflict. ----

type SchemeEdit = (s: Scheme) => Scheme

export const onScheme = (id: string, fn: SchemeEdit) => (p: Project): Project => ({
  ...p,
  schemes: p.schemes.map((s) => (s.id === id ? fn(s) : s)),
})

export const setPaletteHex = (key: string, hex: string): SchemeEdit => (s) => ({
  ...s,
  palette: s.palette.map((c) => (c.key === key ? { ...c, hex } : c)),
})

/** value: a palette key, null = keep original, undefined = back to the default for its kind. */
export const setAssign = (surface: string, value: string | null | undefined): SchemeEdit => (s) => {
  const assign = { ...s.assign }
  if (value === undefined) delete assign[surface]
  else assign[surface] = value
  return { ...s, assign }
}

/** A one-off colour for one surface: its own palette entry (key "custom-<surface>"), assigned to it. */
export const setCustom = (surface: string, hex: string): SchemeEdit => (s) => {
  const key = customKey(surface)
  const exists = s.palette.some((c) => c.key === key)
  const palette = exists
    ? s.palette.map((c) => (c.key === key ? { ...c, hex } : c))
    : [...s.palette, { key, name: 'Custom', code: null, hex }]
  return { ...s, palette, assign: { ...s.assign, [surface]: key } }
}

export const customKey = (surface: string) => `custom-${surface.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`
