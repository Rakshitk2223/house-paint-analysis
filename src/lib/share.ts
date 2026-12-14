/**
 * Share mode: the read-only build for the family (VITE_SHARE=1 at build time). There is no data API on a
 * static host, so the project comes from /data/project.json and every write path is hidden and refused.
 * A function, not a constant, so tests can switch it with vi.stubEnv.
 */
export const shareMode = () => import.meta.env.VITE_SHARE === '1'

export class ReadOnly extends Error {}

/** Thrown by every write in share mode: a guard behind the hidden buttons, never a path users should hit. */
export function refuseInShare(what: string) {
  if (shareMode()) throw new ReadOnly(`${what} is turned off in the shared copy: it's read-only.`)
}
