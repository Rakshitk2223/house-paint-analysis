import type { DoorColour, Scheme } from './types'

/** The surface every door leaf and frame belongs to (apply3 SURFACES). */
export const DOOR_SURFACE = 'doors-and-frames'

/**
 * The look as shown with a door colour on top: the door paint joins the palette and the doors surface takes it.
 * No door = the look unchanged. On Original (no look) the doors still change, over the photo's own walls.
 */
export function withDoor(scheme: Scheme | null, door: DoorColour | null): Scheme | null {
  if (!door) return scheme
  const paint = { key: 'door', name: door.name, code: door.code, hex: door.hex }
  if (!scheme) return { id: `original+door-${door.key}`, name: `Original, ${door.name} doors`, mood: '', notes: '', palette: [paint], defaults: {}, assign: { [DOOR_SURFACE]: 'door' } }
  return { ...scheme, palette: [...scheme.palette.filter((c) => c.key !== 'door'), paint], assign: { ...scheme.assign, [DOOR_SURFACE]: 'door' } }
}
