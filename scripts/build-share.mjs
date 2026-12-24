// npm run build:share — the read-only family copy in dist/: the app built with VITE_SHARE=1, plus ONLY
// data/project.json, the photos and labels it lists, and those photos already painted in every look (dist/data/baked/),
// so visitors' browsers don't have to. Never previews, backups, design files or `house wal/`.
// Fails if any photo carries GPS (EXIF or XMP) or any label carries EXIF, so a location can't leak.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { runnerImport } from 'vite'

const ROOT = resolve(import.meta.dirname, '..')
const DATA = resolve(process.env.HOUSE_PAINT_DATA ?? join(ROOT, 'data')) // same override as prep and vite.config.ts
const DIST = join(ROOT, 'dist')
const PHOTO_ID = /^[a-z0-9-]+$/ // prep's slug(); also blocks path traversal (same rule as vite.config.ts)

const fail = (msg) => { console.error(`build:share: ${msg}`); process.exit(1) }

/** True if this TIFF block (the body of a JPEG "Exif" APP1 segment) has a GPS IFD pointer (tag 0x8825) in IFD0. */
function tiffHasGps(t) {
  if (t.length < 8) throw new Error('short TIFF header')
  const le = t.toString('latin1', 0, 2) === 'II'
  if (!le && t.toString('latin1', 0, 2) !== 'MM') throw new Error('bad TIFF byte order')
  const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o))
  const u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o))
  const ifd = u32(4)
  if (ifd + 2 > t.length) throw new Error('IFD0 outside the segment')
  const n = u16(ifd)
  if (ifd + 2 + n * 12 > t.length) throw new Error('IFD0 entries outside the segment')
  for (let i = 0; i < n; i++) if (u16(ifd + 2 + i * 12) === 0x8825) return true
  return false
}

/** Throws if the JPEG has GPS in EXIF or XMP. An Exif block it can't parse counts as a failure, not a pass. */
function checkJpeg(path) {
  const b = readFileSync(path)
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('not a JPEG')
  let p = 2
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) throw new Error(`bad marker at byte ${p}`)
    const m = b[p + 1]
    if (m === 0xda || m === 0xd9) return // start of scan / end: no more metadata segments
    const len = b.readUInt16BE(p + 2)
    const seg = b.subarray(p + 4, p + 2 + len)
    if (m === 0xe1 && seg.toString('latin1', 0, 6) === 'Exif\0\0' && tiffHasGps(seg.subarray(6))) throw new Error('EXIF has GPS')
    if (m === 0xe1 && /exif:GPS|GPSLatitude/.test(seg.toString('latin1'))) throw new Error('XMP has GPS')
    p += 2 + len
  }
}

/** Throws if the PNG carries an eXIf chunk (our labels never should). */
function checkPng(path) {
  const b = readFileSync(path)
  if (b.toString('latin1', 1, 4) !== 'PNG') throw new Error('not a PNG')
  for (let p = 8; p + 8 <= b.length; p += 12 + b.readUInt32BE(p)) {
    if (b.toString('latin1', p + 4, p + 8) === 'eXIf') throw new Error('PNG has EXIF')
  }
}

const project = JSON.parse(readFileSync(join(DATA, 'project.json'), 'utf8'))
const ids = (project.photos ?? []).map((p) => p.id)
if (!ids.length) fail('data/project.json lists no photos')
for (const id of ids) {
  if (typeof id !== 'string' || !PHOTO_ID.test(id)) fail(`bad photo id ${JSON.stringify(id)}`)
  for (const f of [join(DATA, 'photos', `${id}.jpg`), join(DATA, 'labels', `${id}.png`)]) {
    if (!existsSync(f)) fail(`missing ${f}`)
    try { (f.endsWith('.jpg') ? checkJpeg : checkPng)(f) } catch (e) { fail(`${f}: ${e.message}, refusing to publish it`) }
  }
}

const npx = (...args) => execFileSync('npx', args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, VITE_SHARE: '1' } })
npx('tsc', '-b')
npx('vite', 'build') // empties dist/ first

for (const dir of ['photos', 'labels']) mkdirSync(join(DIST, 'data', dir), { recursive: true })
for (const id of ids) {
  copyFileSync(join(DATA, 'photos', `${id}.jpg`), join(DIST, 'data', 'photos', `${id}.jpg`))
  copyFileSync(join(DATA, 'labels', `${id}.png`), join(DIST, 'data', 'labels', `${id}.png`))
}

// Every paint combination a visitor can pick (each look, each door colour, the original), painted by the app's own
// engine. Names are content hashes, so browsers may keep them for good (netlify.toml) and a repaint gets a new name.
const lib = async (f) => (await runnerImport(join(ROOT, 'src/lib', f), { configFile: false, logLevel: 'error' })).module
const [{ prepare, regionColours, render }, { withDoor }, { BAKED_SIDES, bakedKey }] =
  await Promise.all([lib('recolour.ts'), lib('doors.ts'), lib('baked.ts')])
mkdirSync(join(DIST, 'data', 'baked'))
const baked = {}
const looks = [null, ...project.schemes].flatMap((s) => [s, ...(project.doors ?? []).map((d) => withDoor(s, d))])

async function bake(photo) {
  const side = Math.max(...BAKED_SIDES)
  const k = Math.min(1, side / Math.max(photo.width, photo.height))
  const size = { width: Math.round(photo.width * k), height: Math.round(photo.height * k), fit: 'fill' }
  const raw = (file, opts) => sharp(file).resize({ ...size, ...opts }).toColourspace('srgb').ensureAlpha().raw().toBuffer()
  const [px, labels] = await Promise.all([
    raw(join(DATA, 'photos', `${photo.id}.jpg`)),
    raw(join(DATA, 'labels', `${photo.id}.png`), { kernel: 'nearest' }),
  ])
  const prep = prepare(new Uint8ClampedArray(px), new Uint8ClampedArray(labels), size.width, size.height)
  const done = new Map()
  for (const look of looks) {
    const colours = regionColours(look, photo)
    const key = bakedKey(photo, colours)
    const sig = JSON.stringify(photo.regions.map((r) => colours[r.id]))
    if (done.has(key)) { if (done.get(key) !== sig) fail(`two paint combinations share the key ${key}`); continue }
    done.set(key, sig)
    const out = new Uint8ClampedArray(px.length)
    render(prep, colours, out)
    const stem = `${photo.id}-${createHash('sha256').update(out).digest('hex').slice(0, 12)}`
    baked[key] = stem
    await Promise.all(BAKED_SIDES.map((s) =>
      sharp(Buffer.from(out.buffer), { raw: { width: size.width, height: size.height, channels: 4 } })
        .removeAlpha().resize({ width: s, height: s, fit: 'inside' }).webp({ quality: 80 })
        .toFile(join(DIST, 'data', 'baked', `${stem}-${s}.webp`))))
  }
}
const queue = [...project.photos]
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, async () => { while (queue.length) await bake(queue.shift()) }))
writeFileSync(join(DIST, 'data', 'project.json'), JSON.stringify({ ...project, baked }))
writeFileSync(join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n')
console.log(`build:share: dist/ ready with ${ids.length} photos, ${Object.keys(baked).length} painted versions. Deploy steps: README "Share a read-only copy".`)
