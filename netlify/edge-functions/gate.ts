// Netlify Edge Function: the family password gate on every path (logic and notes in ../gate/gate.ts).
import { gate } from '../gate/gate.ts'

declare const Netlify: { env: { get(name: string): string | undefined } }

export default (req: Request, context: { next(): Promise<Response> }) =>
  gate(req, Netlify.env.get('SHARE_PASSWORD'), () => context.next())

// /__unlock is excluded here and handled by unlock.ts; gate() also passes it through if the exclusion is ignored.
export const config = { path: '/*', excludedPath: ['/__unlock'] }
