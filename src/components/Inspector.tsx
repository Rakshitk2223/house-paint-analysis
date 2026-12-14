import type { Project, Scheme } from '../lib/types'
import type { Edit } from '../state/useProject'
import './Inspector.css'

interface Props {
  project: Project
  scheme: Scheme | null
  edit: (e: Edit) => void
}

export function Inspector({ scheme }: Props) {
  return (
    <aside className="inspector" aria-label="Look details">
      {scheme ? (
        <>
          <h2 className="inspector-title">{scheme.name}</h2>
          {scheme.mood && <p className="inspector-mood">{scheme.mood}</p>}
        </>
      ) : (
        <>
          <h2 className="inspector-title">Original</h2>
          <p className="inspector-mood">The rooms as photographed. Pick a look above to see it painted on every photo.</p>
        </>
      )}
    </aside>
  )
}
