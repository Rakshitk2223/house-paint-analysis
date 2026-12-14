import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { cellLayout, type CellLayout } from '../lib/fit'
import { groupByRoom } from '../lib/rooms'
import type { Project, Scheme } from '../lib/types'
import { PaintedPhoto } from './PaintedPhoto'
import './Board.css'

// Grid photos are painted at this long side: sharp enough at any tile size, cheap to repaint.
const GRID_SIDE = 1200

interface Props {
  project: Project
  scheme: Scheme | null      // null = Original
  showOriginal: boolean      // "Hold for before" is down
  onOpen: (photoId: string) => void
}

/** Every room photo at once, sized to fit the screen, in the current look. Click one to open it large. */
export function Board({ project, scheme, showOriginal, onOpen }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [grid, setGrid] = useState<CellLayout>({ cols: 2, rows: 4, cell: 0 })
  const photos = groupByRoom(project.photos).flatMap(([, list]) => list)

  // Re-fit whenever the board's box changes size or the number of photos changes.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => {
      const inner = el.firstElementChild   // the gap lives on the grid inside the box
      const gap = inner ? parseFloat(getComputedStyle(inner).rowGap) || 0 : 0
      setGrid(cellLayout(photos.length, el.clientWidth, el.clientHeight, gap))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [photos.length])

  if (photos.length === 0) {
    return (
      <div className="app-note">
        <p>No room photos yet.</p>
        <p>Put photos in data/inbox/ and run prep. Each photo shows up here with its walls ready to paint.</p>
      </div>
    )
  }
  return (
    <div ref={box} className="board">
      <div className="board-grid" style={{ '--cols': grid.cols, '--cell': `${grid.cell}px` } as CSSProperties}>
        {photos.map((p) => (
          <figure key={p.id} className="board-cell">
            <button
              type="button"
              className="board-open"
              style={{ '--ar': p.width / p.height } as CSSProperties}
              onClick={() => onOpen(p.id)}
              aria-label={`Open ${p.title} larger`}
            >
              <PaintedPhoto photo={p} scheme={scheme} maxSide={GRID_SIDE} showOriginal={showOriginal} eager />
            </button>
            <figcaption>{p.title}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  )
}
