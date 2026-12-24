import { useEffect, type CSSProperties } from 'react'
import { bakedImage } from '../lib/baked'
import { withDoor } from '../lib/doors'
import { regionColours } from '../lib/recolour'
import { captionOf, groupByRoom } from '../lib/rooms'
import type { DoorColour, Project, Scheme } from '../lib/types'
import { PaintedPhoto } from './PaintedPhoto'
import './Board.css'

// Grid photos are painted at this long side: sharp enough at any tile size, cheap to repaint.
const GRID_SIDE = 1200
// Photos on the first screen load at once; the rest as they come near.
const FIRST_SCREEN = 4
// The width a tile is shown at, per Board.css's columns.
const TILE_SIZES = '(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 25vw'

interface Props {
  project: Project
  scheme: Scheme | null      // null = Original
  door: DoorColour | null    // the door colour `scheme` already includes, to preload the other looks with it
  showOriginal: boolean      // "Hold for before" is down
  onOpen: (photoId: string) => void
}

/** Every photo under its room's heading, in the current look. Click one to open it large. */
export function Board({ project, scheme, door, showOriginal, onOpen }: Props) {
  // Shared copy: once this look is on screen, fetch what the other looks would show, so switching is instant too.
  useEffect(() => {
    const { baked, schemes, photos } = project
    if (!baked) return
    const fetchOthers = () => {
      const seen = new Set<string>()
      for (const s of schemes) for (const p of photos) {
        const img = bakedImage(baked, p, regionColours(withDoor(s, door), p))
        if (!img || seen.has(img.src)) continue
        seen.add(img.src)
        const el = new Image()
        el.fetchPriority = 'low'
        el.sizes = TILE_SIZES
        el.srcset = img.srcSet
      }
    }
    const t = setTimeout(fetchOthers, 2500)
    return () => clearTimeout(t)
  }, [project, door])

  if (project.photos.length === 0) {
    return (
      <div className="app-note">
        <p>No room photos yet.</p>
        <p>Put photos in data/inbox/ and run prep. Each photo shows up here with its walls ready to paint.</p>
      </div>
    )
  }
  const rooms = groupByRoom(project.photos)
  const first = new Set(rooms.flatMap(([, list]) => list).slice(0, FIRST_SCREEN).map((p) => p.id))
  return (
    <div className="board">
      {rooms.map(([room, photos]) => (
        <section key={room} className="room" data-photos={Math.min(photos.length, 4)} aria-label={room}>
          <h2>{room}</h2>
          <div className="room-photos">
            {photos.map((p) => (
              <figure key={p.id} className="room-photo">
                <button
                  type="button"
                  className="board-open"
                  style={{ '--ar': p.width / p.height } as CSSProperties}
                  onClick={() => onOpen(p.id)}
                  aria-label={`Open ${p.title} larger`}
                >
                  <PaintedPhoto
                    photo={p} scheme={scheme} maxSide={GRID_SIDE} showOriginal={showOriginal}
                    baked={project.baked} sizes={TILE_SIZES} eager={first.has(p.id)}
                  />
                </button>
                <figcaption>{captionOf(p)}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
