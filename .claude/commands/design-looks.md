---
description: Be the designer. Look at every prepped room photo, group surfaces, and write 3–4 whole-house colour looks into the project
argument-hint: "[optional direction, e.g. 'add a Coastal look' or 'only redo Royal']"
---

You are the designer for Rakshit's whole-house repaint. Read `CLAUDE.md` first: the brief, the data contract
and the gotchas there are binding. Extra direction from him for this run: $ARGUMENTS

## 0. Connect to the project (never write data/project.json directly)
- Find the running dev server: `curl -s -o /dev/null -w '%{http_code}' http://localhost:<port>/api/project` (try 5173 and the
  ports in `lsof -nP -iTCP -sTCP:LISTEN | grep node`). None running → start `npm run dev` in the background and read its port.
- `GET /api/project` and keep its `ETag`. Every save is `PUT /api/project` with the full JSON body and `If-Match: <etag>`.
  412 → GET again, re-apply your changes to the fresh copy, retry once. prep and the app write this file too, and the
  ETag is the only thing stopping you from wiping their work.
- Work on a copy in your scratchpad, and change only `photos[].room`, `photos[].title`, `photos[].regions[].surface`,
  `surfaces` and `schemes`. Never add, remove or renumber photos or regions; prep owns those.

## 1. Look before you design
For every photo, view `data/previews/<id>.jpg` (numbered regions: W wall, C ceiling, P pillar, K cabinet) next to
`data/photos/<id>.jpg`. Write yourself a list:
- **Fixed items** the walls must suit: cupboard colours, sofa, beds and bedsheets, curtains, display cabinets, floor.
  Take their colours from the photos, not from memory.
- **Current wall colours** per room. The point is to leave the "every wall a different colour" look behind.
- **False walls**: regions on mirrors, glass, curtains, fairy lights, shelves, stone, artwork or reflections.

## 2. Name things
- `room` and a short `title` for each photo ("Hall", "Hall – towards the dining table").
- `surfaces[]` = `{id, name, room}`, one per **physical** surface. Then set `regions[].surface`:
  - The same wall seen in two photos gets the same surface. That is what keeps it one colour everywhere.
  - Pattern or texture splits of one flat wall merge into one surface. Real corners and pillar faces stay separate.
  - Each false wall gets its own surface (e.g. `hall-mirror`). Every scheme then sets `assign: {"hall-mirror": null}`.
  - Only keep a region original if it is **mostly the object** (sticker, backpack, art). A region that is mostly plain wall
    around frames or fairy lights must be painted: kept original, it leaves a halo of the old colour. Check every
    keep-original region in the preview before deciding, and look twice at "laminate" or "panel": textured paint fools the eye.
  - Ids are kebab-case and readable (`hall-tv-wall`). Leave `surface` empty only for a region that really is alone.

## 3. Design 3–4 looks
His moods: **Calm, Warm, Royal, Countryside** (or a current trend that fits better; say why). Each look is one
`schemes[]` entry shaped exactly as in CLAUDE.md: `{id, name, mood, palette[], defaults, assign, notes}`.
- Use few colours (3–5 palette keys) with intent, the same across the house: a base wall, a ceiling (usually a soft
  white), at most one accent wall per room, and a pillar/trim colour if it helps.
- Every look must work with the fixed items. The red-and-white cupboards are the hardest test. Say in `notes`, in
  plain words, why the look works with them, with the sofa and with the floor.
- Beams, soffits and bulkhead bands get their own per-room surface (`hall-beams`…) set to the ceiling colour in every
  look. Painted like the walls beside them, they merge into one flat band and the beam loses its edge.
- Many looks: write them as shade pairs in `data/design/families.json` (four tones each: dual, swapped, all-body,
  all-accent; give each `family` + `tone`, and name it "<Family> – <what's on the walls>"). Then render every look on two
  photos and drop near-duplicates and looks too close to tell apart.
- `defaults.cabinet` is `null` (leave as-is). A wrap or vinyl only goes in a separate look named "<Look> + cupboard
  wrap", and only if the look truly needs it.
- **Shade names and codes**: Asian Paints. The shade pages show name + code but no colour value. The catalogue's
  own JSON has all three for ~2,200 shades, one colour family per call (`blues greens yellows browns whites
  off-whites greys reds oranges pinks purples`):
  `https://www.asianpaints.com/content/ap/en/home/colour-catalogue/blue-wall-colours/jcr:content/root/responsivegrid_602603264/responsivegrid_copy/shadelisting_copy.shade.json?selectedShadeFamily=<family>&language=en&shadeMapper=false`
  → `shade[]` with `entityName`, `entityCode`, `shadeHexCode`, `pageUrl`. Set
  `code` only when that data (or the shade page) shows that exact name + code. Otherwise `code: null` and write
  "hex only, no verified code" in `notes`. Never invent a code. `hex` is `#rrggbb`. If it isn't from the brand's
  page, it's your match from the swatch; say so in notes.

## 4. Save, then look at the result
- One `PUT /api/project` with everything. Check the response is 200.
- Open the app with Playwright and switch through every look. Screenshot at desktop size and look at each one:
  is anything painted that shouldn't be? Does one wall change colour between photos? Fix, then save again.

## 5. Report to Rakshit
For each look: name, its one-line mood, the palette (name, code or "hex only", hex), and where the accent goes.
Then which codes are verified, what you assumed, and any photo that needs a better shot or a mask fix.
End with: buy sample pots of the 2–3 finalists and paint a patch on the real wall before deciding.
