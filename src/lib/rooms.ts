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
