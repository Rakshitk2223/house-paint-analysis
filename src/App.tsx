import { useCallback, useEffect, useMemo, useState } from 'react'
import { Board } from './components/Board'
import { Inspector } from './components/Inspector'
import { Lightbox } from './components/Lightbox'
import { TopBar } from './components/TopBar'
import { bookThemes, booksOf, favThemes, memoOf, nextFavourite, resolveFavs, resolveLook, themesOf, type Fav, type LookMemo } from './lib/looks'
import { withDoor } from './lib/doors'
import { groupByRoom } from './lib/rooms'
import { useLocalState } from './state/useLocalState'
import { useProject } from './state/useProject'
import './App.css'

export default function App() {
  const { load, save, edit, retry, reload } = useProject()
  const [savedLook, setLookId] = useLocalState<string | null>('look', '')   // '' = never chosen: opens on the first theme; null = Original
  const [memo, setMemo] = useLocalState<LookMemo | null>('look-memo', null)   // theme + variant, in case the id changes
  const [details, setDetails] = useLocalState('details', false)
  const [favs, setFavs] = useLocalState<Fav[]>('favourites', [])   // per device: the shared copy has no backend
  const [favOnly, setFavOnly] = useState(false)
  const [book, setBook] = useLocalState<string | null>('book', null)   // one shade card's themes only; null = all
  const [doorKey, setDoorKey] = useLocalState<string | null>('door', null)   // door colour over every look; null = as photographed
  const [holding, setHolding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const project = load.kind === 'ready' ? load.project : null
  // Resolved while rendering, not in an effect: a look that was renamed or removed must never flash Original first.
  const lookId = project ? resolveLook(project.schemes, savedLook, memo) : savedLook
  const scheme = project?.schemes.find((s) => s.id === lookId) ?? null
  const door = project?.doors?.find((d) => d.key === doorKey) ?? null
  const shown = useMemo(() => withDoor(scheme, door), [scheme, door])   // what the board paints: the look plus the doors

  const chooseLook = useCallback((id: string | null) => {
    setLookId(id)
    const s = project?.schemes.find((x) => x.id === id)
    if (s) setMemo(memoOf(s))
  }, [project, setLookId, setMemo])

  // Remember what a gone look resolved to (same theme + variant, else theme 1's main variant).
  useEffect(() => {
    if (project && lookId !== savedLook) setLookId(lookId)
  }, [project, lookId, savedLook, setLookId])

  // Favourites saved against older looks: remapped by theme + variant if renamed, dropped if gone.
  useEffect(() => {
    if (!project) return
    const fixed = resolveFavs(project.schemes, favs)
    if (JSON.stringify(fixed) !== JSON.stringify(favs)) setFavs(fixed)
  }, [project, favs, setFavs])

  const themes = useMemo(() => (project ? themesOf(project.schemes) : []), [project])
  const books = useMemo(() => (project ? booksOf(project.schemes) : []), [project])
  const activeBook = book !== null && books.includes(book) ? book : null   // a card whose looks are gone switches itself off
  const favIds = useMemo(() => new Set(favs.map((f) => f.id)), [favs])
  const filtering = favOnly && favs.length > 0   // the filter switches itself off when the last heart goes

  const toggleFav = useCallback((id: string) => {
    const s = project?.schemes.find((x) => x.id === id)
    if (!s) return
    if (!favIds.has(id)) { setFavs([...favs, { id, ...memoOf(s) }]); return }
    if (filtering && id === lookId) {
      // Un-hearting what you're looking at in favourites mode: on to the next one, or back to everything.
      const next = nextFavourite(themes, favIds, id)
      if (next === null) setFavOnly(false)
      else chooseLook(next)
    }
    setFavs(favs.filter((f) => f.id !== id))
  }, [project, favs, favIds, filtering, lookId, themes, setFavs, chooseLook])

  const showFavs = useCallback((on: boolean) => {
    setFavOnly(on)
    if (on) setBook(null)   // one filter at a time
    // Switching the filter on from a look that isn't a favourite lands on the first favourite.
    if (on && (lookId === null || !favIds.has(lookId))) {
      const first = favThemes(themes, favIds)[0]
      if (first) chooseLook(first.main.id)
    }
  }, [lookId, favIds, themes, chooseLook, setBook])

  const showBook = useCallback((b: string | null) => {
    setBook(b)
    if (b === null) return
    setFavOnly(false)
    // Picking a card from a look that isn't on it lands on the card's first theme.
    const onCard = bookThemes(themes, b)
    if (onCard.length && !onCard.some((t) => t.variants.some((s) => s.id === lookId))) chooseLook(onCard[0].main.id)
  }, [themes, lookId, chooseLook, setBook])

  return (
    <div className="app">
      <TopBar
        schemes={project?.schemes ?? []}
        books={{ list: books, current: filtering ? null : activeBook, onBook: showBook }}
        doors={{ list: project?.doors ?? [], current: door, scheme, onDoor: (d) => setDoorKey(d) }}
        lookId={scheme ? scheme.id : null}
        onLook={chooseLook}
        favs={{ ids: favIds, only: filtering, onOnly: showFavs, onToggle: toggleFav }}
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
        {project && <Board project={project} scheme={shown} door={door} showOriginal={holding} onOpen={setOpenId} />}
      </main>
      {project && details && <Inspector project={project} scheme={scheme} edit={edit} onClose={() => setDetails(false)} />}
      {project && openId && (
        <Lightbox
          photos={groupByRoom(project.photos).flatMap(([, photos]) => photos)}
          openId={openId}
          baked={project.baked}
          scheme={shown}
          showOriginal={holding}
          onOpen={setOpenId}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  )
}
