// Netlify Edge Function: POST /__unlock checks the family password (logic in ../gate/gate.ts).
import { unlock } from '../gate/gate.ts'

declare const Netlify: { env: { get(name: string): string | undefined } }

export default (req: Request) => unlock(req, Netlify.env.get('SHARE_PASSWORD'))

// Per-IP limit on password guesses: 10 a minute, then Netlify answers 429 itself.
export const config = {
  path: '/__unlock',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
