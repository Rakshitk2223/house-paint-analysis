// The data contract with prep + the Vite data plugin. Source of truth: CLAUDE.md "Data contract".

export type RegionKind = 'wall' | 'ceiling' | 'pillar' | 'cabinet'

export interface Region {
  id: number          // = red channel value in data/labels/<photo>.png
  kind: RegionKind
  area: number        // fraction of the photo
  surface: string     // surface id; "" = this region is its own surface
}

export interface Photo {
  id: string
  title: string
  room: string
  width: number
  height: number
  regions: Region[]
}

export interface Surface {
  id: string
  name: string
  room: string
}

export interface PaletteColour {
  key: string
  name: string
  code: string | null   // a verified brand shade code, or null (never invented)
  hex: string
}

export type Tone = 'single' | 'dual' | 'tri'

export interface Scheme {
  id: string
  name: string
  family?: string   // colour family the look belongs to; missing = "Other"
  tone?: Tone       // single = one wall colour, dual = body + accent, tri = body + two accents
  variant?: string  // short label inside its family's theme ("Standard", "Bold accents"); missing = a theme of its own
  isDefault?: boolean   // the variant a theme opens on; missing everywhere = its first
  book?: string     // the shade card (fan deck) its colours were picked from; the top bar can show one card's themes only
  mood: string
  palette: PaletteColour[]
  defaults: Partial<Record<RegionKind, string | null>>   // kind -> palette key; null = leave as-is
  assign: Record<string, string | null>                  // surface id -> palette key; overrides defaults
  notes: string
  doorDeep?: PaletteColour   // a real shade a few steps deeper than the body: the "deeper than the walls" door option
}

/** A door colour for the door picker: painted on the doors surface over whatever look is showing. */
export interface DoorColour extends PaletteColour {
  note?: string   // finish advice and which looks it suits
  match?: DoorMatch   // follows the look on screen instead of one fixed colour (then code is null and hex is '')
}

/** Which paint of the current look a matched door takes: a palette key, or the scheme's doorDeep. */
export type DoorMatch = 'body' | 'accent' | 'ceiling' | 'deep'

export interface Project {
  photos: Photo[]
  doors?: DoorColour[]
  surfaces?: Surface[]
  schemes: Scheme[]
  baked?: Record<string, string>   // shared copy only: finished images by paint combination (lib/baked.ts)
}
