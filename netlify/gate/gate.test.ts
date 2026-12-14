import { describe, expect, it } from 'vitest'
import { COOKIE, UNLOCK, cookieValue, gate, samePassword, unlock } from './gate'

const PW = 'test-only password, not the real one'
const ok = () => Promise.resolve(new Response('the site'))
const req = (path: string, init: RequestInit = {}) => new Request(`https://example.test${path}`, init)
const form = (password: string) => {
  const body = new URLSearchParams({ password }).toString()
  return req(UNLOCK, {
    method: 'POST', body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': String(body.length) },
  })
}

describe('share gate', () => {
  it('no cookie: the password page, never the file', async () => {
    for (const path of ['/', '/data/photos/hall-1.jpg', '/data/project.json']) {
      const r = await gate(req(path), PW, ok)
      expect(r.status).toBe(401)
      const html = await r.text()
      expect(html).toContain('type="password"')
      expect(html).not.toContain('Wrong password')
      expect(html).not.toContain('the site')
    }
  })

  it('wrong password: the page again with "Wrong password", no cookie', async () => {
    const r = await unlock(form('nope'), PW)
    expect(r.status).toBe(401)
    expect(r.headers.get('set-cookie')).toBeNull()
    expect(await r.text()).toContain('Wrong password')
  })

  it('right password: HttpOnly Secure Lax 30-day cookie and a redirect to /', async () => {
    const r = await unlock(form(PW), PW)
    expect(r.status).toBe(303)
    expect(r.headers.get('location')).toBe('/')
    const c = r.headers.get('set-cookie') ?? ''
    expect(c).toContain(`${COOKIE}=${await cookieValue(PW)}`)
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=2592000']) expect(c).toContain(flag)
    expect(c).not.toContain(PW)
  })

  it('valid cookie passes through; a cookie from an old password does not', async () => {
    const good = req('/data/photos/hall-1.jpg', { headers: { cookie: `a=b; ${COOKIE}=${await cookieValue(PW)}` } })
    expect(await (await gate(good, PW, ok)).text()).toBe('the site')
    const old = req('/', { headers: { cookie: `${COOKIE}=${await cookieValue('old password')}` } })
    expect((await gate(old, PW, ok)).status).toBe(401)
  })

  it('SHARE_PASSWORD unset or empty: 503 everywhere, never open', async () => {
    for (const pw of [undefined, '']) {
      expect((await gate(req('/'), pw, ok)).status).toBe(503)
      expect((await unlock(form(''), pw)).status).toBe(503)
      expect((await unlock(form('anything'), pw)).status).toBe(503)
    }
  })

  it('empty password, GET and oversize forms never unlock', async () => {
    expect((await unlock(form(''), PW)).headers.get('set-cookie')).toBeNull()
    expect((await unlock(req(UNLOCK), PW)).status).toBe(303)
    expect((await unlock(req(UNLOCK), PW)).headers.get('set-cookie')).toBeNull()
    const big = 'x'.repeat(5000)
    expect((await unlock(form(big), PW)).status).toBe(413)
  })

  it('gate hands /__unlock on to the unlock function', async () => {
    expect(await (await gate(req(UNLOCK, { method: 'POST' }), PW, ok)).text()).toBe('the site')
  })

  it('samePassword', async () => {
    expect(await samePassword(PW, PW)).toBe(true)
    expect(await samePassword(PW + ' ', PW)).toBe(false)
  })
})
