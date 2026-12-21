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
