import { describe, expect, it } from 'vitest'
import { DOOR_SURFACE, withDoor } from './doors'
import type { Scheme } from './types'

const look: Scheme = { id: 'x', name: 'X', mood: '', notes: '', palette: [{ key: 'body', name: 'B', code: '0974', hex: '#e2d6c2' }],
  defaults: { wall: 'body' }, assign: { [DOOR_SURFACE]: null, 'hall-tv-wall': 'body' } }
const door = { key: 'walnut', name: 'Walnut Bark-N', code: '9932', hex: '#7b594f', note: '' }

describe('withDoor', () => {
  it('leaves the look alone with no door', () => {
    expect(withDoor(look, null)).toBe(look)
    expect(withDoor(null, null)).toBeNull()
  })
  it('paints the doors surface and keeps every other assignment', () => {
    const s = withDoor(look, door)!
    expect(s.assign).toEqual({ [DOOR_SURFACE]: 'door', 'hall-tv-wall': 'body' })
    expect(s.palette.map((c) => c.code)).toEqual(['0974', '9932'])
    expect(look.assign[DOOR_SURFACE]).toBeNull()   // the project's look is not mutated
  })
  it('paints only the doors on Original', () => {
    const s = withDoor(null, door)!
    expect(s.assign).toEqual({ [DOOR_SURFACE]: 'door' })
    expect(s.defaults).toEqual({})
  })
})

describe('matched doors', () => {
  const deep = { key: 'door-deep', name: 'Rock Canyon', code: '8463', hex: '#867c6d' }
  const walls = { key: 'walls', name: 'Wall colour', code: null, hex: '', match: 'body' as const }
  it('take the paint of the look on screen', () => {
    expect(withDoor(look, walls)!.palette.at(-1)).toEqual({ key: 'door', name: 'B', code: '0974', hex: '#e2d6c2' })
    expect(withDoor({ ...look, doorDeep: deep }, { ...walls, match: 'deep' })!.palette.at(-1)?.code).toBe('8463')
  })
  it('leave the look alone when it has nothing to match, and Original stays as photographed', () => {
    expect(withDoor(look, { ...walls, match: 'deep' })).toBe(look)
    expect(withDoor(null, walls)).toBeNull()
  })
})
