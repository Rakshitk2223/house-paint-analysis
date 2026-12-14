import { useEffect, useState } from 'react'
import { Board } from './components/Board'
import { Inspector } from './components/Inspector'
import { Lightbox } from './components/Lightbox'
import { TopBar } from './components/TopBar'
import type { ToneFilter } from './lib/looks'
import { groupByRoom } from './lib/rooms'
import { useLocalState } from './state/useLocalState'
import { useProject } from './state/useProject'
import './App.css'

export default function App() {
  const { load, save, edit, retry, reload } = useProject()
  const [lookId, setLookId] = useLocalState<string | null>('look', null)
  const [filter, setFilter] = useLocalState<ToneFilter>('tone', 'all')
  const [details, setDetails] = useLocalState('details', false)
  const [holding, setHolding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const project = load.kind === 'ready' ? load.project : null
  const scheme = project?.schemes.find((s) => s.id === lookId) ?? null

  // A remembered look that no longer exists falls back to Original.
  useEffect(() => {
    if (project && lookId !== null && !project.schemes.some((s) => s.id === lookId)) setLookId(null)
  }, [project, lookId, setLookId])

  return (
    <div className="app">
      <TopBar
        schemes={project?.schemes ?? []}
        lookId={scheme ? scheme.id : null}
        onLook={setLookId}
        filter={filter}
        onFilter={setFilter}
        holding={holding}
        onHold={setHolding}
        save={save}
        onRetry={() => void retry()}
        details={details}
        onDetails={setDetails}
      />
      <main className="app-board" aria-busy={load.kind === 'loading'}>
        {load.kind === 'loading' && <p className="app-note">Loading the project…</p>}
        {load.kind === 'failed' && (
          <div className="app-note" role="alert">
            <p>{load.message}</p>
            <p>The app reads data/project.json through the dev server. Start it with npm run dev.</p>
            <button type="button" className="btn" onClick={() => void reload()}>Try again</button>
          </div>
        )}
        {project && <Board project={project} scheme={scheme} showOriginal={holding} onOpen={setOpenId} />}
      </main>
      {project && details && <Inspector project={project} scheme={scheme} edit={edit} onClose={() => setDetails(false)} />}
      {project && openId && (
        <Lightbox
          photos={groupByRoom(project.photos).flatMap(([, photos]) => photos)}
          openId={openId}
          scheme={scheme}
          showOriginal={holding}
          onOpen={setOpenId}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  )
}
