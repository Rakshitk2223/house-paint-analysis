import type { Photo } from './types'

export const NO_ROOM = 'No room set'

/** Photos grouped by room, rooms in first-seen order. */
export function groupByRoom(photos: Photo[]) {
  const rooms = new Map<string, Photo[]>()
  for (const p of photos) {
    const room = p.room.trim() || NO_ROOM
    rooms.set(room, [...(rooms.get(room) ?? []), p])
  }
  return [...rooms]
}

/** The photo's caption under its room heading: "Hall – kitchen and fridge" reads "Kitchen and fridge". */
export function captionOf(p: Photo) {
  const rest = p.title.startsWith(`${p.room} – `) ? p.title.slice(p.room.length + 3) : p.title
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}
