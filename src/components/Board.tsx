import { photoUrl } from '../lib/api'
import { groupByRoom } from '../lib/rooms'
import type { Project, Scheme } from '../lib/types'
import './Board.css'

interface Props {
  project: Project
  scheme: Scheme | null   // null = show the photos as taken
}

export function Board({ project }: Props) {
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
                <img src={photoUrl(p.id)} width={p.width} height={p.height} alt={p.title} loading="lazy" />
                <figcaption>{p.title}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
