import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadLabels, loadProject, saveLabels, saveProject } from './api'
import { ReadOnly } from './share'
import type { Project } from './types'

const project: Project = { photos: [], schemes: [] }

function mockFetch() {
  const fetch = vi.fn(async () => new Response(JSON.stringify(project), { status: 200, headers: { ETag: '"abc"' } }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('share mode (VITE_SHARE=1)', () => {
  it('reads the project from the static file, not the dev API', async () => {
    vi.stubEnv('VITE_SHARE', '1')
    const fetch = mockFetch()
    await expect(loadProject()).resolves.toMatchObject({ project })
    expect(fetch).toHaveBeenCalledWith('/data/project.json', expect.anything())
  })

  it('refuses every write before any request goes out', async () => {
    vi.stubEnv('VITE_SHARE', '1')
    const fetch = mockFetch()
    await expect(saveProject(project, '"abc"')).rejects.toBeInstanceOf(ReadOnly)
    await expect(saveLabels('hall-1', new Uint8Array([1]), '"abc"')).rejects.toBeInstanceOf(ReadOnly)
    await expect(loadLabels('hall-1')).rejects.toBeInstanceOf(ReadOnly)   // the fix brush's API: dev server only
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('dev mode', () => {
  it('reads and writes through the dev API as before', async () => {
    vi.stubEnv('VITE_SHARE', '')
    const fetch = mockFetch()
    await loadProject()
    expect(fetch).toHaveBeenLastCalledWith('/api/project', expect.anything())
    await expect(saveProject(project, '"abc"')).resolves.toBe('"abc"')
    expect(fetch).toHaveBeenLastCalledWith('/api/project', expect.objectContaining({ method: 'PUT' }))
  })
})
