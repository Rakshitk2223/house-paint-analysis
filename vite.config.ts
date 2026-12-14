import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Same folder prep/prep.py writes to; HOUSE_PAINT_DATA points both at a test folder.
const DATA = resolve(process.env.HOUSE_PAINT_DATA ?? join(import.meta.dirname, 'data'))
const PROJECT = join(DATA, 'project.json')
const STATIC_DIRS = ['photos', 'labels', 'previews']
const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }
const MAX_BODY = 10 * 1024 * 1024
const HEX = /^#[0-9a-f]{6}$/i

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

/** Current project bytes; a missing file reads as an empty project so the first save still has an ETag. */
function projectBytes(): Buffer {
  return existsSync(PROJECT)
    ? readFileSync(PROJECT)
    : Buffer.from(JSON.stringify({ photos: [], schemes: [] }, null, 2))
}

const etagOf = (bytes: Buffer) => `"${createHash('sha1').update(bytes).digest('hex')}"`

/** Top-level shape only, plus palette hex codes; returns an error message or null. */
function validate(p: unknown): string | null {
  if (typeof p !== 'object' || p === null || Array.isArray(p)) return 'body must be a JSON object'
  const o = p as Record<string, unknown>
  if (!Array.isArray(o.photos)) return 'photos must be an array'
  if (!Array.isArray(o.schemes)) return 'schemes must be an array'
  if (o.surfaces !== undefined && !Array.isArray(o.surfaces)) return 'surfaces must be an array'
  for (const [i, s] of o.schemes.entries()) {
    if (typeof s !== 'object' || s === null) return `schemes[${i}] must be an object`
    const palette = (s as Record<string, unknown>).palette
    if (palette === undefined) continue
    if (!Array.isArray(palette)) return `schemes[${i}].palette must be an array`
    for (const [j, c] of palette.entries()) {
      const hex = (c as Record<string, unknown> | null)?.hex
      if (typeof hex !== 'string' || !HEX.test(hex)) return `schemes[${i}].palette[${j}].hex must look like #a1b2c3`
    }
  }
  return null
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((ok, fail) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        fail(new Error('too large'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => ok(Buffer.concat(chunks)))
    req.on('error', fail)
  })
}

// shortcut: dev-server only, no auth — move to a real API if this is ever hosted
// Safe from DNS rebinding / other sites only because Vite's host check and CORS run before these
// routes (tested: foreign Host → 403). Don't set server.allowedHosts: true or --host without adding a token.
function houseData(): Plugin {
  return {
    name: 'house-paint-data',
    configureServer(server) {
      // GET /data/{photos,labels,previews}/<file>: read-only. project.json is only reachable via /api/project.
      server.middlewares.use('/data', (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'read-only' })
        const rel = decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/^\/+/, '')
        const file = resolve(DATA, rel)
        const allowed = STATIC_DIRS.some((d) => file.startsWith(join(DATA, d) + sep))
        if (!allowed || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, { error: 'not found' })
        // no-cache: `prep --redo` rewrites these files under the same name.
        res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
        res.end(req.method === 'HEAD' ? undefined : readFileSync(file))
      })

      server.middlewares.use('/api/project', async (req, res) => {
        if (req.url !== '/' && req.url !== '') return send(res, 404, { error: 'not found' })
        if (req.method === 'GET') {
          const bytes = projectBytes()
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ETag: etagOf(bytes) })
          return res.end(bytes)
        }
        if (req.method !== 'PUT') return send(res, 405, { error: 'use GET or PUT' })

        let body: Buffer
        try {
          body = await readBody(req)
        } catch {
          return send(res, 413, { error: `body over ${MAX_BODY} bytes` })
        }
        let parsed: unknown
        try {
          parsed = JSON.parse(body.toString('utf8'))
        } catch {
          return send(res, 400, { error: 'body is not valid JSON' })
        }
        const problem = validate(parsed)
        if (problem) return send(res, 400, { error: problem })

        // Everything from here is synchronous, so two saves can't interleave between the check and the rename.
        const current = etagOf(projectBytes())
        const ifMatch = req.headers['if-match']?.replace(/^W\//, '')
        if (!ifMatch) return send(res, 412, { error: 'If-Match header required; GET /api/project first' }, { ETag: current })
        if (ifMatch !== current) return send(res, 412, { error: 'project.json changed since you loaded it; reload and retry' }, { ETag: current })

        const out = Buffer.from(JSON.stringify(parsed, null, 2))
        const tmp = `${PROJECT}.tmp-${process.pid}`
        writeFileSync(tmp, out)
        renameSync(tmp, PROJECT) // atomic on the same filesystem: readers see the old file or the new one, never half
        return send(res, 200, { ok: true }, { ETag: etagOf(out) })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), houseData()],
})
