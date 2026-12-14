import type { Project } from './types'

// The Vite data plugin (vite.config.ts, owned by the app lane) serves these.
export const photoUrl = (id: string) => `/data/photos/${encodeURIComponent(id)}.jpg`
export const labelUrl = (id: string) => `/data/labels/${encodeURIComponent(id)}.png`

export interface Loaded {
  project: Project
  etag: string | null
}

export class SaveConflict extends Error {}

async function failure(res: Response, what: string): Promise<Error> {
  const body = (await res.text().catch(() => '')).trim().slice(0, 300)
  return new Error(`${what} failed: ${res.status} ${res.statusText}${body ? ` — ${body}` : ''}`)
}

export async function loadProject(): Promise<Loaded> {
  const res = await fetch('/api/project', { cache: 'no-store' })
  if (!res.ok) throw await failure(res, 'Loading /api/project')
  const project = (await res.json()) as Project
  if (!Array.isArray(project.photos) || !Array.isArray(project.schemes)) {
    throw new Error('Loading /api/project failed: the file has no photos or schemes list.')
  }
  return { project, etag: res.headers.get('ETag') }
}

/** PUT the whole document. Throws SaveConflict on 412 (the file changed since we read it). */
export async function saveProject(project: Project, etag: string | null): Promise<string | null> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (etag) headers['If-Match'] = etag
  const res = await fetch('/api/project', { method: 'PUT', headers, body: JSON.stringify(project, null, 2) })
  if (res.status === 412) throw new SaveConflict('The project file changed on disk since it was loaded.')
  if (!res.ok) throw await failure(res, 'Saving')
  return res.headers.get('ETag')
}
