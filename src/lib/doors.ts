import type { DoorColour, PaletteColour, Scheme } from './types'

/** The surface every door leaf and frame belongs to (apply3 SURFACES). */
export const DOOR_SURFACE = 'doors-and-frames'

/**
 * The paint a door choice means in this look. A fixed colour is itself; a matched one ("same as the walls", "a shade deeper")
 * is the look's own paint, so it changes with the look. Matched + no look (Original), or a look without that paint = null.
 */
export function doorPaint(scheme: Scheme | null, door: DoorColour): PaletteColour | null {
  if (!door.match) return door
  if (!scheme) return null
  return (door.match === 'deep' ? scheme.doorDeep : scheme.palette.find((c) => c.key === door.match)) ?? null
}

/**
 * The look as shown with a door colour on top: the door paint joins the palette and the doors surface takes it.
 * No door (or a matched door with nothing to match) = the look unchanged. On Original a fixed colour still paints the doors.
 */
export function withDoor(scheme: Scheme | null, door: DoorColour | null): Scheme | null {
  const c = door && doorPaint(scheme, door)
  if (!door || !c) return scheme
  const paint = { key: 'door', name: c.name, code: c.code, hex: c.hex }
  if (!scheme) return { id: `original+door-${door.key}`, name: `Original, ${c.name} doors`, mood: '', notes: '', palette: [paint], defaults: {}, assign: { [DOOR_SURFACE]: 'door' } }
  return { ...scheme, palette: [...scheme.palette.filter((x) => x.key !== 'door'), paint], assign: { ...scheme.assign, [DOOR_SURFACE]: 'door' } }
}

/** "Wall colour (Sands Of Time 4202)": a matched door names the paint it takes in this look; a fixed one is "Raven Song 8253". */
export function doorLabel(d: DoorColour, scheme: Scheme | null): string {
  const c = doorPaint(scheme, d)
  const paint = c ? `${c.name.replace(/ \(.*\)$/, '')} ${c.code ?? ''}`.trim() : ''
  return d.match ? (paint ? `${d.name} (${paint})` : d.name) : paint
}
