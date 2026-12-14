import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { bestColumns } from '../lib/fit'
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
  const [cols, setCols] = useState(2)
  const photos = groupByRoom(project.photos).flatMap(([, list]) => list)
  const shapes = photos.map((p) => `${p.width}x${p.height}`).join()

  // Re-fit on resize, and when the set of photo shapes changes (not on every project edit).
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const sizes = shapes.split(',').filter(Boolean).map((s) => s.split('x').map(Number) as [number, number])
    const fit = () => {
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0
      setCols(bestColumns(sizes, el.clientWidth, el.clientHeight, gap))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [shapes])

  if (photos.length === 0) {
    return (
      <div className="app-note">
        <p>No room photos yet.</p>
        <p>Put photos in data/inbox/ and run prep. Each photo shows up here with its walls ready to paint.</p>
      </div>
    )
  }
  return (
    <div ref={box} className="board" style={{ '--cols': cols, '--rows': Math.ceil(photos.length / cols) } as CSSProperties}>
      {photos.map((p) => (
        <figure key={p.id} className="board-photo">
          <div className="board-fit" style={{ '--ar': p.width / p.height } as CSSProperties}>
            <button type="button" className="board-open" onClick={() => onOpen(p.id)} aria-label={`Open ${p.title} larger`}>
              <PaintedPhoto photo={p} scheme={scheme} maxSide={GRID_SIDE} showOriginal={showOriginal} eager />
            </button>
            <figcaption>{p.title}</figcaption>
          </div>
        </figure>
      ))}
    </div>
  )
}
