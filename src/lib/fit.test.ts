import { describe, expect, it } from 'vitest'
import { cellLayout } from './fit'

describe('cellLayout', () => {
  it('picks the grid that makes 4:3 cells largest, and they fit', () => {
    for (const [w, h] of [[2380, 1440], [1440, 800], [1024, 650], [374, 690]]) {
      const { cols, rows, cell } = cellLayout(8, w, h, 12)
      expect(cols * rows).toBeGreaterThanOrEqual(8)
      expect(cols * cell + 12 * (cols - 1)).toBeLessThanOrEqual(w)
      expect(rows * (cell * 3) / 4 + 12 * (rows - 1)).toBeLessThanOrEqual(h + 1)
    }
    expect(cellLayout(8, 1408, 795, 12).cols).toBe(3)   // 3 × 3 at 342px beats 4 × 2 at 343px: it fills the height
    expect(cellLayout(8, 2300, 800, 12).cols).toBe(4)   // very wide: 4 × 2 is clearly larger
    expect(cellLayout(8, 374, 690, 12).cols).toBe(2)    // phone: 2 × 4
  })

  it('handles one photo, none, and a box too small to hold anything', () => {
    expect(cellLayout(1, 1000, 600, 12)).toEqual({ cols: 1, rows: 1, cell: 800 })
    expect(cellLayout(0, 1000, 600, 12).cell).toBeGreaterThanOrEqual(0)
    expect(cellLayout(3, 0, 0, 12).cell).toBe(0)
  })
})
