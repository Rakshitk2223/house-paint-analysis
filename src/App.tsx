import { useCallback, useEffect, useState } from 'react'
import { Board } from './components/Board'
import { Inspector } from './components/Inspector'
import { Lightbox } from './components/Lightbox'
import { TopBar } from './components/TopBar'
import { memoOf, resolveLook, type LookMemo } from './lib/looks'
import { groupByRoom } from './lib/rooms'
import { useLocalState } from './state/useLocalState'
import { useProject } from './state/useProject'
import './App.css'

export default function App() {
  const { load, save, edit, retry, reload } = useProject()
  const [lookId, setLookId] = useLocalState<string | null>('look', null)
  const [memo, setMemo] = useLocalState<LookMemo | null>('look-memo', null)   // theme + variant, in case the id changes
  const [details, setDetails] = useLocalState('details', false)
  const [holding, setHolding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const project = load.kind === 'ready' ? load.project : null
  const scheme = project?.schemes.find((s) => s.id === lookId) ?? null

  const chooseLook = useCallback((id: string | null) => {
    setLookId(id)
    const s = project?.schemes.find((x) => x.id === id)
    if (s) setMemo(memoOf(s))
  }, [project, setLookId, setMemo])

  // A remembered look that no longer exists is found again by theme + variant, else theme 1's main variant.
  useEffect(() => {
    if (!project) return
    const id = resolveLook(project.schemes, lookId, memo)
    if (id !== lookId) setLookId(id)
  }, [project, lookId, memo, setLookId])

  return (
    <div className="app">
      <TopBar
        schemes={project?.schemes ?? []}
        lookId={scheme ? scheme.id : null}
        onLook={chooseLook}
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
