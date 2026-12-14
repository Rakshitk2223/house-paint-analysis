import { describe, expect, it } from 'vitest'
import { bestColumns } from './fit'

const landscape = (n: number) => Array.from({ length: n }, () => [1800, 1350] as [number, number])

describe('bestColumns', () => {
  it('a wide screen gets more columns than a tall one', () => {
    const photos = [...landscape(7), [1350, 1800] as [number, number]]
    expect(bestColumns(photos, 1440, 800, 8)).toBe(4)   // 4 × 2
    expect(bestColumns(photos, 390, 720, 8)).toBe(2)    // 2 × 4 on a phone
  })

  it('one photo fills the box; none at all still answers', () => {
    expect(bestColumns(landscape(1), 1000, 700, 8)).toBe(1)
    expect(bestColumns([], 1000, 700, 8)).toBe(1)
  })

  it('a box too small for any layout falls back to one column', () => {
    expect(bestColumns(landscape(3), 0, 0, 8)).toBe(1)
  })
})
