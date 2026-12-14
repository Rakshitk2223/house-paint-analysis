import { refuseInShare, shareMode } from './share'
import type { Project } from './types'

// The Vite data plugin (vite.config.ts, owned by the app lane) serves these.
export const photoUrl = (id: string) => `/data/photos/${encodeURIComponent(id)}.jpg`
export const labelUrl = (id: string) => `/data/labels/${encodeURIComponent(id)}.png`
const labelApi = (id: string) => `/api/labels/${encodeURIComponent(id)}`

export interface Loaded {
  project: Project
  etag: string | null
}

export class SaveConflict extends Error {}

async function failure(res: Response, what: string): Promise<Error> {
  const body = (await res.text().catch(() => '')).trim().slice(0, 300)
  return new Error(`${what} failed: ${res.status} ${res.statusText}${body ? ` — ${body}` : ''}`)
}

/** The dev server's API, or in share mode the static copy the share build ships next to the photos. */
const projectUrl = () => (shareMode() ? '/data/project.json' : '/api/project')

export async function loadProject(): Promise<Loaded> {
  const url = projectUrl()
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw await failure(res, `Loading ${url}`)
  const project = (await res.json()) as Project
  if (!Array.isArray(project.photos) || !Array.isArray(project.schemes)) {
    throw new Error(`Loading ${url} failed: the file has no photos or schemes list.`)
  }
  return { project, etag: res.headers.get('ETag') }
}

/** PUT the whole document. Throws SaveConflict on 412 (the file changed since we read it). */
export async function saveProject(project: Project, etag: string | null): Promise<string | null> {
  refuseInShare('Saving')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (etag) headers['If-Match'] = etag
  const res = await fetch('/api/project', { method: 'PUT', headers, body: JSON.stringify(project, null, 2) })
  if (res.status === 412) throw new SaveConflict('The project file changed on disk since it was loaded.')
  if (!res.ok) throw await failure(res, 'Saving')
  return res.headers.get('ETag')
}

/** The label PNG for the fix brush, with the ETag a save must send back. */
export async function loadLabels(id: string): Promise<{ bytes: ArrayBuffer; etag: string | null }> {
  refuseInShare('The fix brush')   // the labels API only exists on the dev server
  const res = await fetch(labelApi(id), { cache: 'no-store' })
  if (!res.ok) throw await failure(res, `Loading the region map for ${id}`)
  return { bytes: await res.arrayBuffer(), etag: res.headers.get('ETag') }
}

/** PUT a label PNG. Throws SaveConflict on 412 (someone else wrote it since we read it). Returns the new ETag. */
export async function saveLabels(id: string, png: Uint8Array, etag: string | null): Promise<string | null> {
  refuseInShare('Saving fixes')
  const headers: Record<string, string> = { 'Content-Type': 'image/png' }
  if (etag) headers['If-Match'] = etag
  const res = await fetch(labelApi(id), { method: 'PUT', headers, body: png as BodyInit })
  if (res.status === 412) throw new SaveConflict('The region map changed on disk since it was loaded.')
  if (!res.ok) throw await failure(res, 'Saving fixes')
  return res.headers.get('ETag')
}
