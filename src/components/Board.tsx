import { groupByRoom } from '../lib/rooms'
import type { Project, Scheme } from '../lib/types'
import { PaintedPhoto } from './PaintedPhoto'
import './Board.css'

// Grid photos are painted at this long side: sharp at 2x in a half-width column, cheap to repaint.
const GRID_SIDE = 1200

interface Props {
  project: Project
  scheme: Scheme | null      // null = Original
  showOriginal: boolean      // "Hold for before" is down
  onOpen: (photoId: string) => void
}

export function Board({ project, scheme, showOriginal, onOpen }: Props) {
  if (project.photos.length === 0) {
    return (
      <div className="app-note">
        <p>No room photos yet.</p>
        <p>Put photos in data/inbox/ and run prep. Each photo shows up here with its walls ready to paint.</p>
      </div>
    )
  }
  return (
    <div className="board">
      {groupByRoom(project.photos).map(([room, photos]) => (
        <section key={room} className="board-room" aria-label={room}>
          <h2 className="board-room-name">{room}</h2>
          <div className="board-grid">
            {photos.map((p) => (
              <figure key={p.id} className="board-photo">
                <button type="button" className="board-open" onClick={() => onOpen(p.id)} aria-label={`Open ${p.title} larger`}>
                  <PaintedPhoto photo={p} scheme={scheme} maxSide={GRID_SIDE} showOriginal={showOriginal} />
                </button>
                <figcaption>{p.title}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
