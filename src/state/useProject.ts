import { useCallback, useEffect, useRef, useState } from 'react'
import { loadProject, saveProject, SaveConflict } from '../lib/api'
import { shareMode } from '../lib/share'
import type { Project } from '../lib/types'

/** An edit is a pure function, so it can be re-applied on top of a fresher copy after a 412. */
export type Edit = (p: Project) => Project

export type SaveState =
  | { kind: 'saved' }
  | { kind: 'pending' }
  | { kind: 'saving' }
  | { kind: 'error'; message: string }

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; project: Project }
  | { kind: 'failed'; message: string }

const SAVE_DELAY_MS = 600

export function useProject() {
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' })
  const [save, setSave] = useState<SaveState>({ kind: 'saved' })
  const server = useRef<{ project: Project; etag: string | null } | null>(null)
  const pending = useRef<Edit[]>([])
  const inFlight = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const flushRef = useRef<() => Promise<void>>(async () => {})

  const showLocal = useCallback(() => {
    if (!server.current) return
    setLoad({ kind: 'ready', project: pending.current.reduce((p, e) => e(p), server.current.project) })
  }, [])

  const fetchProject = useCallback(() => loadProject().then(
    (loaded) => { server.current = loaded; showLocal() },
    (err: Error) => setLoad({ kind: 'failed', message: err.message }),
  ), [showLocal])

  useEffect(() => { void fetchProject() }, [fetchProject])

  const reload = useCallback(() => {
    setLoad({ kind: 'loading' })
    return fetchProject()
  }, [fetchProject])

  const flush = useCallback(async () => {
    if (inFlight.current || !server.current || pending.current.length === 0) return
    inFlight.current = true
    setSave({ kind: 'saving' })
    const edits = pending.current.slice()
    const put = async () => {
      const base = server.current!
      const body = edits.reduce((p, e) => e(p), base.project)
      const etag = await saveProject(body, base.etag)
      server.current = { project: body, etag }
    }
    try {
      try {
        await put()
      } catch (err) {
        if (!(err instanceof SaveConflict)) throw err
        // Someone else (prep, another tab) wrote the file: take theirs, re-apply ours, try once more.
        server.current = await loadProject()
        await put()
      }
      pending.current = pending.current.slice(edits.length)
      showLocal()
      setSave(pending.current.length ? { kind: 'pending' } : { kind: 'saved' })
    } catch (err) {
      showLocal()
      const message = err instanceof SaveConflict
        ? 'The project file keeps changing on disk (is prep running?). Your edits are kept here; retry when it finishes.'
        : (err as Error).message
      setSave({ kind: 'error', message })
    } finally {
      inFlight.current = false
    }
    // Edits made while this save was in flight go out next.
    if (pending.current.length) timer.current = window.setTimeout(() => void flushRef.current(), SAVE_DELAY_MS)
  }, [showLocal])
  useEffect(() => { flushRef.current = flush }, [flush])

  const edit = useCallback((e: Edit) => {
    if (shareMode()) return   // read-only copy: no edit UI is shown, and none is kept
    pending.current.push(e)
    showLocal()
    setSave((s) => (s.kind === 'error' ? s : { kind: 'pending' }))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS)
  }, [showLocal, flush])

  // Never lose edits silently: warn before closing the tab with unsaved changes.
  useEffect(() => {
    const warn = (ev: BeforeUnloadEvent) => {
      if (pending.current.length) ev.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  return { load, save, edit, retry: flush, reload }
}
