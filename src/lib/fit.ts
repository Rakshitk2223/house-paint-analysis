/**
 * How many columns make the photos largest when all of them must fit in a w×h box with no scrolling.
 * Each photo keeps its own shape inside an equal cell, so a mixed portrait/landscape set still packs well.
 * @param sizes [width, height] of each photo
 */
export function bestColumns(sizes: [number, number][], w: number, h: number, gap: number): number {
  let best = 1
  let bestArea = -1
  for (let cols = 1; cols <= sizes.length; cols++) {
    const rows = Math.ceil(sizes.length / cols)
    const cw = (w - gap * (cols - 1)) / cols
    const ch = (h - gap * (rows - 1)) / rows
    if (cw <= 0 || ch <= 0) continue
    let area = 0
    for (const [pw, ph] of sizes) {
      const ar = pw / ph
      const shown = Math.min(cw, ch * ar)   // width the photo gets inside its cell
      area += shown * (shown / ar)
    }
    if (area > bestArea) { bestArea = area; best = cols }
  }
  return best
}
