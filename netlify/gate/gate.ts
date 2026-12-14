/**
 * The family password gate for the shared copy, run on Netlify's edge before any file is served, so the
 * photos under /data/ are locked too, not just the page. Password only, no username.
 * - No valid cookie: a small password page (401). POST /__unlock with the right password sets a 30-day
 *   HttpOnly cookie and redirects to /.
 * - The cookie holds an HMAC of a fixed string keyed by SHARE_PASSWORD, so it carries no password and
 *   changing the password logs everyone out.
 * - SHARE_PASSWORD unset: 503 on every path. The site never falls open.
 * Pure Web APIs (Request, Response, crypto.subtle), so the same code runs in Netlify's Deno and in vitest.
 * The password value lives only in Netlify's environment, never in this repo (it's public).
 */

export const COOKIE = 'hp_share'
export const UNLOCK = '/__unlock'
const MAX_AGE = 30 * 24 * 3600
const MAX_FORM = 2048 // bytes: a password form, nothing more
const WRONG_DELAY_MS = 400 // slows guessing on top of the per-IP rate limit on /__unlock

const enc = new TextEncoder()

async function hmacHex(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Compare two equal-length byte arrays without an early exit. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

const sha256 = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))

/** Constant time in the inputs: both sides are hashed to 32 bytes first, so length leaks nothing either. */
export async function samePassword(given: string, password: string): Promise<boolean> {
  return sameBytes(await sha256(given), await sha256(password))
}

export const cookieValue = (password: string) => hmacHex(password, 'house-paint share v1')

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return null
}

async function hasValidCookie(req: Request, password: string): Promise<boolean> {
  const got = readCookie(req, COOKIE)
  return got !== null && sameBytes(enc.encode(got), enc.encode(await cookieValue(password)))
}

const NO_INDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'no-store' }

const notConfigured = () =>
  new Response('This shared copy is not switched on yet (no password set).', {
    status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NO_INDEX },
  })

/** The password page: inline HTML, no external assets, the app's neutral-grey "viewing booth" values. */
export function passwordPage(wrong: boolean, status = 401): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>House paint</title>
<style>
  :root { --bg: #9e9e9e; --surface: #ababab; --surface-2: #b8b8b8; --border: #7d7d7d; --border-strong: #3a3a3a;
    --text: #0a0a0a; --text-muted: #262626; --accent: #0a0a0a; --accent-contrast: #d4d4d4;
    --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 24px; --space-6: 32px;
    --text-sm: 14px; --text-base: 16px; --text-xl: 24px; --radius-md: 6px;
    --font-ui: system-ui, -apple-system, 'Segoe UI', sans-serif; --font-shade: Georgia, 'Times New Roman', serif; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg);
    color: var(--text); font: var(--text-base)/1.4 var(--font-ui); padding: var(--space-4); }
  form { width: 100%; max-width: 360px; background: var(--surface); border: 1px solid var(--border);
    border-radius: var(--radius-md); padding: var(--space-6) var(--space-5); display: grid; gap: var(--space-3); }
  h1 { margin: 0 0 var(--space-2); font: 400 var(--text-xl)/1.2 var(--font-shade); }
  label { font-size: var(--text-sm); color: var(--text-muted); }
  input { font: inherit; padding: var(--space-3); background: var(--surface-2); color: var(--text);
    border: 1px solid var(--border-strong); border-radius: var(--radius-md); width: 100%; }
  button { font: inherit; font-weight: 600; padding: var(--space-3); border: 0; border-radius: var(--radius-md);
    background: var(--accent); color: var(--accent-contrast); cursor: pointer; }
  input:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .wrong { margin: 0; font-size: var(--text-sm); font-weight: 600; }
</style></head>
<body><form method="post" action="${UNLOCK}">
  <h1>House paint</h1>
  <label for="pw">Password</label>
  <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus
    ${wrong ? 'aria-describedby="wrong" aria-invalid="true"' : ''}>
  ${wrong ? '<p class="wrong" id="wrong" role="alert">Wrong password</p>' : ''}
  <button type="submit">Open</button>
</form></body></html>`
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', ...NO_INDEX } })
}

/** Every path: pass through with a valid cookie, else the password page. /__unlock goes on to its own function. */
export async function gate(req: Request, password: string | undefined, next: () => Promise<Response>): Promise<Response> {
  if (!password) return notConfigured()
  if (new URL(req.url).pathname === UNLOCK) return next()
  if (await hasValidCookie(req, password)) return next()
  return passwordPage(false)
}

/** POST /__unlock: right password → cookie + redirect to /; wrong → the page again with "Wrong password". */
export async function unlock(req: Request, password: string | undefined): Promise<Response> {
  if (!password) return notConfigured()
  if (req.method !== 'POST') return new Response(null, { status: 303, headers: { Location: '/', ...NO_INDEX } })
  const size = Number(req.headers.get('content-length') ?? 'NaN')
  if (!(size <= MAX_FORM)) return new Response('Too large', { status: 413, headers: NO_INDEX })
  let given = ''
  try {
    const v = (await req.formData()).get('password')
    given = typeof v === 'string' ? v : ''
  } catch {
    return passwordPage(true, 400)
  }
  if (given && (await samePassword(given, password))) {
    const cookie = `${COOKIE}=${await cookieValue(password)}; Max-Age=${MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Lax`
    return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': cookie, ...NO_INDEX } })
  }
  await new Promise((r) => setTimeout(r, WRONG_DELAY_MS))
  return passwordPage(true)
}
