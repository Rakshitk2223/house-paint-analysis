/** Shape every board cell has: the photos are 4:3; a portrait photo is centred inside its 4:3 cell. */
export const CELL_RATIO = 4 / 3

export interface CellLayout { cols: number; rows: number; cell: number }   // cell = width in px

/**
 * The grid of n identical cells (width / height = ratio) that makes the cells largest while all of
 * them fit in a w×h box with `gap` between, so the whole house is on one screen with no scrolling.
 */
export function cellLayout(n: number, w: number, h: number, gap: number, ratio = CELL_RATIO): CellLayout {
  const options: (CellLayout & { fill: number })[] = []
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols) || 1
    const byWidth = (w - gap * (cols - 1)) / cols
    const byHeight = ((h - gap * (rows - 1)) / rows) * ratio
    const cell = Math.max(0, Math.floor(Math.min(byWidth, byHeight)))
    const fill = h > 0 ? (rows * (cell / ratio) + gap * (rows - 1)) / h : 0   // how much of the height the grid uses
    options.push({ cols, rows, cell, fill })
  }
  // Largest cells win; within 3% of the largest, the grid that fills the height wins, because empty
  // bands under the header read as wasted space while side margins read as a page.
  const top = Math.max(...options.map((o) => o.cell))
  const near = options.filter((o) => o.cell >= top * 0.97)
  const best = near.reduce((a, b) => (b.fill > a.fill ? b : a))
  return { cols: best.cols, rows: best.rows, cell: best.cell }
}
