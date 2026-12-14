// sRGB <-> linear light, and hex parsing. Pure: no DOM, so it runs under Node for tests.

/** sRGB byte -> linear light 0..1 */
export const DECODE = new Float32Array(256)
for (let i = 0; i < 256; i++) {
  const c = i / 255
  DECODE[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const ENCODE_STEPS = 4095
/** linear light (index = round(lin * 4095)) -> sRGB byte */
export const ENCODE = new Uint8ClampedArray(ENCODE_STEPS + 1)
for (let i = 0; i <= ENCODE_STEPS; i++) {
  const l = i / ENCODE_STEPS
  ENCODE[i] = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055))
}

export const encode = (lin: number) => ENCODE[(lin <= 0 ? 0 : lin >= 1 ? 1 : lin) * ENCODE_STEPS + 0.5 | 0]

/** Rec. 709 luminance of linear RGB */
export const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/**
 * Tidy a typed or pasted colour into "#rrggbb", or null if it isn't one.
 * Accepts "#FFAA00", "ffaa00", " #fa0 ", "FA0".
 */
export function normaliseHex(input: string): string | null {
  let s = input.trim().toLowerCase()
  if (s.startsWith('#')) s = s.slice(1)
  if (/^[0-9a-f]{3}$/.test(s)) s = [...s].map((c) => c + c).join('')
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null
}

/** "#rrggbb" -> linear RGB triple (assumes a valid hex; run normaliseHex on user input first) */
export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [DECODE[(n >> 16) & 255], DECODE[(n >> 8) & 255], DECODE[n & 255]]
}

/** Perceived lightness 0..1 (for choosing ink on top of a swatch). */
export function hexLuminance(hex: string) {
  const [r, g, b] = hexToLinear(hex)
  return luminance(r, g, b)
}
