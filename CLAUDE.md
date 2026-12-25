# house-paint — whole-house repaint planner

Personal tool for Rakshit. He's repainting his whole house and wants to see several complete
colour "looks" applied to real photos of every room, side by side, before choosing.
Input is **only photos** (no floor plan, no 3D model, no palette from him).

## The brief, in his words, condensed
- Today the house has the typical Indian "every wall a different bright colour" look: dark red,
  pink, green, violet, maroon. He calls it "a museum / a zoo". He wants people to walk in and say
  "wow, this is beautiful".
- Target moods: calm, warm, royal, countryside, or similar current trends. Fewer colours, used
  with intent, the same across the house.
- **Fixed items the walls must suit:** kitchen cupboards in **red and white**, plus beds, sofa and
  showcases (their colours come from the photos). Changing these costs extra.
- **Escape hatch:** if a look truly needs it, the cupboards can get vinyl wrap or wallpaper stickers.
  Show that only as an explicit option inside a look, never as the default.
- Free to break the old pattern. Example: a ceiling pillar with 3 faces (bottom light pink, the two
  sides red) can get 3 different new colours, or one. That's a design call, left to us.
- Photos include furniture, TV and appliances. That's expected: only wall, ceiling and pillar pixels
  are ever repainted.
- Brand: Asian Paints (India) by default. **Never invent shade codes.** Look them up on
  asianpaints.com, or show hex only and say so. Real codes are what he'll hand the painter.
- Always end with: buy sample pots of the 2–3 finalists and paint a patch on the real wall.

## Decisions already made (don't relitigate)
| Rejected | Why |
|---|---|
| Gemini / generative recolour | It redraws the whole image, so shade, light and even furniture drift between photos. That's the exact problem he came with. |
| Photos → 3D house (photogrammetry, splats) | One photo per wall can't be stitched, and colour is baked into points, so walls can't be cleanly recoloured. |
| 3D dollhouse (Apple RoomPlan) | Possible later add-on for checking how colours flow between rooms, only if he has a LiDAR iPhone. Useless for judging the shades themselves. |
| Existing apps (Asian Paints visualiser, PPG, Housepaint AI…) | One photo at a time. No whole-house view across rooms, or exterior-only. |

**What this app does instead:** detect surfaces once per photo, then recolour those pixels with an
exact colour in a deterministic, mask-based way. The same surface gets the same colour in every photo.
**Claude is the designer:** Claude looks at the photos, notes the fixed items, and writes 3–4 complete
looks into `data/project.json`. The app renders them. No LLM is called from inside the app.

## Architecture
```
data/inbox/*.jpg|heic  --npm run prep (prep/prep.py)-->  data/photos, data/labels, data/previews, data/project.json
                                                                    |
                                     Vite dev server middleware (read/write data/) --> React app renders looks
```
- **Prep is Python** (`prep/.venv`, Python 3.12, torch 2.15 + transformers 5.27, pillow-heif, scipy).
  - Mask2Former `facebook/mask2former-swin-large-ade-semantic` (ADE20K) labels each pixel: wall,
    ceiling, column (=pillar), cabinet/wardrobe/chest, or other (furniture, TV, pictures, doors: untouched).
  - SAM `facebook/sam-vit-base` (automatic masks) splits a class into separate surfaces (corners, pillar faces).
    The smallest SAM parts claim pixels first. Blobs left over that are ≥0.4% of the photo become their own region.
    Crumbs join the nearest region of the same kind, so the paintable area is fully covered.
  - Run: `npm run prep [-- --redo <id> ...]` (= `PYTORCH_ENABLE_MPS_FALLBACK=1 prep/.venv/bin/python prep/prep.py`).
    Rebuild the venv from `prep/requirements.txt`. Prep re-reads project.json before each write and swaps it in
    atomically, so schemes the app saved mid-run survive.
  - `HOUSE_PAINT_DATA=/some/dir` points prep at another data folder (used for test runs).
- **App is React 19 + Vite 8 + TS** (template scaffold; default `App.tsx`/`App.css`/`index.css`/`assets` still
  to be replaced). Local only: `npm run dev`. Photos are private, so don't deploy anywhere public.
  Vite plugin `houseData()` in `vite.config.ts` (dev only, no auth): `GET /data/{photos,labels,previews}/*` read-only;
  `GET /api/project` returns an `ETag` (sha1 of the bytes); `PUT /api/project` needs a matching `If-Match` (else 412),
  checks the photos/schemes arrays and `palette[].hex` (`#rrggbb`, any case; else 400), writes atomically.
  `GET /api/labels/:id` returns the label PNG + `ETag`; `PUT` (raw PNG body, `If-Match` required, else 412) needs 8-bit RGB/RGBA,
  exactly the photo's width/height, red ≤ 250 (else 400), writes atomically, returns `{maxRegion}`. It doesn't touch
  project.json: add new region ids to `photos[].regions` with a separate `PUT /api/project`. Decoded with `fast-png` (dev dep).

## Data contract (prep ⇄ app)
`data/labels/<id>.png`: same size as `data/photos/<id>.jpg`, RGB, **red channel = region id**
(1..250, 0 = never paint). One label per pixel, so seams between regions are hard edges (like a real paint line).
The app feathers only the outer edge (paintable vs not) with a 1–2px blur in JS.

`data/project.json`:
```jsonc
{
  "photos": [{
    "id": "kitchen-1", "title": "kitchen 1", "room": "",      // room: Claude/he fills in ("Kitchen")
    "width": 1800, "height": 1350,
    "regions": [{ "id": 1, "kind": "wall|ceiling|pillar|cabinet", "area": 0.12, "surface": "" }]
  }],
  // Below: written by Claude when designing. Not produced by prep. Shape is a proposal; refine it, keep it simple.
  "surfaces": [{ "id": "hall-tv-wall", "name": "Hall – TV wall", "room": "Hall" }],
  "schemes": [{
    "id": "calm", "name": "Calm", "mood": "one-line intent",
    "palette": [{ "key": "base", "name": "Shade name", "code": "AP 0000 (verified) or null", "hex": "#E9E3D8" }],
    "defaults": { "wall": "base", "ceiling": "ceiling", "pillar": "base", "cabinet": null },  // null = leave as-is
    "assign": { "hall-tv-wall": "accent" },          // surface id -> palette key; overrides defaults
    "notes": "why it works with the red/white cupboards, sofa…",
    "family": "Earth & Ink", "variant": "Standard", "isDefault": true, "tone": "dual|tri",
    "book": "Asian Paints – Royale card"   // optional: the shade card it was built from; the top bar's card filter
    // family = theme (one palette); variant = placement/cupboard option; exactly one isDefault per theme;
    // name = "<theme> – <variant>: <walls>"
  }]
}
```
- A region's colour comes from `assign[region.surface]`, then `defaults[region.kind]`. If neither is set, the region stays original.
  `assign[surface] = null` explicitly keeps the original and overrides defaults (e.g. a stone chimney that ADE calls "wall").
- `surface` ties regions in different photos to the same physical wall (hall view + corridor view).
  That's what keeps a wall the same colour across photos. Empty means the region is its own surface (`<photoId>#<regionId>`).
- Prep never overwrites an existing photo entry unless `--redo <id>` is passed (that resets its labels and surfaces).
- `photos[].labelSha`: sha1 of the label PNG as prep wrote it. Prep sets it; nothing else should.

## Recolour (`src/lib/recolour.ts`)
Per photo, precompute once: linear-light luminance `Y`, the region id per pixel, the feathered alpha,
and the **median Y per region**. Render: `out_lin = target_lin × clamp((Y / medianY[region])^0.5, 0.6, 1.15)`, blend by alpha,
back to sRGB (`SHADING` in recolour.ts). Why compressed: the full ratio (γ 1) washed light shades to near-white on HDR
phone photos, where a wall's bright side is 2–3× its median. γ 0.5 plus the clamp keeps shadows and light falloff
readable, while the paint keeps ≥86% of the swatch's chroma.
When the scaled colour goes above 1, it rolls toward white at the target luminance rather than clamping each channel
(per-channel clamping turned white chinking cyan).
This keeps the photo's own shadows and light falloff, and the median point shows the exact swatch.
One pass over the pixels per look switch (about 30 ms at 1800px). Cabinets use the same maths: a solid wrap colour.

## UI direction (tokens to write in `src/styles/tokens.css`)
Structure block copied from `~/.claude/skills/design-system/themes/_structure.css` (fixed scales).
Theme, "viewing booth": **chrome is pure neutral grey, with no hue anywhere**, so the only colour on screen is paint.
That stops the UI biasing his colour judgement, and it's the one signature move. Accent = near-black ink.
Fonts are already installed: `@fontsource-variable/newsreader` (shade and look names, fan-deck feel) and
`@fontsource-variable/instrument-sans` (UI). Archetype: **canvas + inspector**.
- L0 top bar: look switcher (Original + each scheme) and a hold-to-compare "Before" button.
- L1: photos under a big heading per room (h2 32px, 24px on phones), captions beneath, page scrolls (4 columns, 2 at ≤1100px,
  1 at ≤640px; short rooms share a row).
- L2: right inspector (palette as a vertical paint-strip card: big chips, shade name, code, hex; where
  each colour goes, grouped by room; the designer's note; editable hex per surface). Clicking a photo
  opens a lightbox with a drag slider between before and after.
- L2 editor route: fix a photo's regions (brush add/erase into a region, new region, set kind/surface), saved via the API.
- Per his global rules: Playwright screenshots at desktop + 390px before calling UI done; run impeccable's detector.

## Status (2026-12-14)
- ✅ Repo scaffolded (Vite react-ts), fonts installed, `prep/.venv` built, models download fine (no Zscaler issue).
- ✅ `.gitignore` covers `data/`, `prep/.venv/`, `__pycache__/`. No photos in git.
- ✅ Prep works end to end (torchvision added, deps pinned in `prep/requirements.txt`). Two Wikimedia samples are in
  `data/`: cabin-sofa 12 regions, living-1960s 17; 56 s for both on this Mac, models included (~30 s per photo).
  Furniture, TV, doors and pictures are left out cleanly and corners split. **Known weak spots:** SAM splits a wall
  by painted pattern or texture (log stripes, murals), so merge those with one `surface`. ADE calls stone chimneys
  and reflections in glass showcases "wall" (fix in the mask editor). The `swin.layernorm MISSING` load warning is harmless.
- ✅ `npm run prep`, Vite data plugin (curl-tested: 412 stale/missing If-Match, 400 bad JSON/hex, path traversal 404),
  prep merge-on-write (a `--redo` keeps schemes, surfaces, room, title).
- ✅ README for him (usage + setup; points here). Preview tags: W wall, C ceiling, P pillar, K cabinet.
- ✅ iPhone HEIC checked (`sips`-made HEICs, incl. a portrait stored sideways with an `irot` rotation): upright, labels = photo size.
- ✅ Web: viewing-booth tokens + app shell, recolour engine, board painting every photo. `npm test` = vitest.
- ✅ `GET/PUT /api/labels/:id` (curl-tested: bad PNG/greyscale/palette/size/red 251 → 400, stale/missing If-Match → 412, oversize → 413).
- ✅ Looks v3 (2026-12-14, his ask "more colours, single and dual tone"): 14 families, 47 looks. Per shade pair: dual, dual swapped,
  all-body, all-accent; 9 near-duplicates or "zoo" looks dropped after review. 10 new pairs come from Asian Paints' own pages
  (source URL in each look's notes). Beams/soffits/bulkheads are their own surfaces (`hall-beams`, `dining-beams`,
  `bedroom-beams`) in ceiling white in every look. Source of truth: `data/design/` (`python3 data/design/apply3.py in.json out.json`,
  then PUT); v2 backed up in `data/backup-looks-v2.json`.
- ✅ Looks v7 (2026-12-14): 27 themes, 140 looks = the 14 below + 13 researched themes after them (`data/design/researched.json`,
  codes checked against the AP catalogue, source URLs in each look's notes, cupboard vinyl hex estimated). Moonlit Silk (AP Colour
  of the Year 2026) is code 7809, hex #D0C38F; AP's catalogue page still calls it "Chinese Tea", so the app names it
  "Moonlit Silk (catalogue: Chinese Tea)" (`NAMES` in apply3.py). v6 backed up in `data/backup-looks-v6.json`.
- ✅ Looks v6 (2026-12-14, his ask "same colours are variants, not themes"): 14 themes, 64 looks. Each theme has variants
  Standard (default) / Bold accents / Tri-tone (if it has a third colour) / + cupboards / Tri-tone + cupboards (Minimal dropped in v18);
  merged themes keep their old look ids as extra variants (e.g. `terracotta` = Earth & Ink "Almond Sand body"). Six curated
  themes come first (`data/design/curated.json`, built on the teal sofa, the one fixed piece; cupboards = solid matte vinyl, hex
  only). Placements (since v18): Standard = TV wall + `passage-end-wall` + bed-head wall + study end wall; Bold adds the dining
  curtain wall, `hall-entry-wall`, `hall-sofa-wall` (stops at the door frame) and `bedroom-photo-wall`. Kitchen walls are never
  accent; never accent the wall you wake up facing. Cupboard surfaces (kept as-is in paint variants): `kitchen-lower`,
  `kitchen-upper` (frames only, glass stays), `display-cabinet`, `bedroom-wardrobe`, one region per door colour. Shades: nearest AP
  match by CIEDE2000, ΔE kept in curated.json. Generator: `data/design/schemes3.py` via apply3.py. Backups:
  `data/backup-looks-v3.json` … `-v6.json`; hand-edited labels in `data/backup-labels/`.
- ✅ His 8 photos prepped (`hall-1..3`, `dining-1..2`, `bedroom-1..2`, `study-1`; 3 min 40 s; originals stay in the gitignored
  `house wal/`). `/design-looks` run; 11 surfaces. Looks v2 (bold, his ask): Terracotta,
  Forest, Monsoon, Haldi. Mid-tone body walls plus a deeper accent per room, white ceilings, all verified Asian Paints codes.
  v1 (Calm/Warm/Royal/Countryside) is backed up in `data/backup-looks-v1.json`. Kept as photographed: kitchen mosaic tiles,
  under-counter cupboards, doors and frames, tiled skirting, paper decorations, study sticker/backpack/art. The hall's
  textured maroon TV wall looks like laminate but is paint.
- ✅ Walls (2026-12-14): every wall plane is one surface, corner to corner (`data/design/walls.md`, evidence per plane). The
  "same wall, two colours" bug was blank regions falling back to defaults (hall-1 #12 by the entrance door stayed body in Bold).
  Five researched bodies that read pink were swapped to hue 72–85° (`swap_from` in researched.json, noted in each look).
- ✅ Looks v18 (2026-12-14, his ask "lighter default"): 26 themes, 107 looks, one default each. Standard lost the dining curtain
  wall and `hall-entry-wall` (accent share on the 5 hall/dining photos 43% → 9%). Dropped 5 themes (Wine & Linen, Nutmeg & Deccan,
  Moss & Mehendi, Brick & Biscuit, Peacock & Mustard: `DROP` in schemes3.py, recoverable from `data/backup-looks-v8.json`).
  Added the reviewer's 4 (`data/design/reviewer.json`: Sand & Ink, Oat, Espresso & Clay, Mushroom & Peacock, Stone & Slate; codes
  checked against the catalogue, ceiling 0765 Morning Glory). Wall fixes W1–W5 applied (hall-1/2/3 labels, `walls.md`; label
  backups `data/backup-labels/*.before-review.png`), then a–c: beam bands → `hall-beams`, hall-1 curtain unpainted, dining-1
  plinth joins `kitchen-lower` (a wrap covers it; `*.before-abc.png`). check_walls 0/0 is necessary, not sufficient: also look at a render.
- ✅ Share copy: `npm run build:share` (scripts/build-share.mjs: VITE_SHARE=1 build + only project.json, photos, labels;
  fails on GPS) behind a Netlify Edge Function password gate (`netlify/gate/gate.ts`, cookie = HMAC keyed by SHARE_PASSWORD,
  503 when unset, 10 guesses/min per IP). Deploy steps (pwsh) in README. Repo is public: the password lives only in Netlify env.
- ✅ Instant loading (2026-12-24): `build:share` pre-paints every photo for every look × door colour with the app's own `recolour.ts`
  (+ `sharp`) into `dist/data/baked/` (webp, 800 and 1400px, content-hash names) and adds a `baked` map to the shared project.json
  (`src/lib/baked.ts`). The board shows those; live canvas painting only runs in the lightbox or when no baked image matches
  (the dev server, a hand-edited hex). An unset or unknown saved look opens the final layout, never Original.
- ✅ Shade-card mode (2026-12-20): he picks colours from a physical card and sends brand + codes. `python3 data/design/card.py
  info <brand> <codes…>` looks them up (name, hex, L*/C*/hue, role hint, pink warning; unknown codes fail, never guessed).
  Write themes into `data/design/cards.json` (format in card.py's docstring), then `card.py push`: apply3 + check_walls + PUT
  to the running dev server (or project.json). Card themes list first, get the usual variants, and carry `book`; the top bar's
  "Shade card" select shows one card's themes. Other brands: `data/design/catalogues/<brand>.json`, keyed `<brand>:<code>`
  inside apply3. Dry run: 0.1 s from cards.json to saved. Catalogues (2026-12-20, official sites only): Berger 2,315, Nerolac
  2,128 (9 without hex), JSW 1,832, Nippon 1,145. Websites list fewer shades than printed cards (Berger's 1T0624 and 53 Nippon
  PDF codes are missing), so a card code can come back "not in the catalogue": never guess it. `info` accepts loose typing
  (w212, "np n 1817 p", a bare 1817 if unique); Nerolac 02585 ≠ 2585.
- ✅ His shade cards (2026-12-21): Royale + Apcolite, read from his photos, all codes catalogue-checked. He disliked the first 6
  (`data/design/cards-v1-rejected.json`), then said grey-brown was only a hint: "find the best for the furniture". Then he named the darks
  he likes (Sleigh Bells 8295, Rosewood Rouge K262, Sabyasachi SA14/SA26/SA27). Now 17 themes / 51 looks in `data/design/cards.json`
  (v3 = 9 themes in `cards-v3.json`), best first. Royale 12: Sabyasachi accents (Coromandel Indigo SA35 = designer's pick, River
  Stone SA27, Sepoy Green SA26, Crumbed Nutmeg SA14, Betal Leaf SA31, Velour Grey SA10, Chutney Green SA30) on Basra Pearl / Sands
  of Time / Smoke-N / Silver Grey, + Smoke & Ethnic Brown, Sands & Wild Mushroom. Apcolite 5: Sleigh Bells and Rosewood on
  Weathered White / Bonewhite / Autumn Day / Enlighten. Sabyasachi hex is an
  APPROXIMATION he approved: sampled from AP's official Royale shade-card PDF (pdftoppm render), corrected by a linear-RGB fit to
  73 known shades on the same pages (median ΔE76 1.4, p90 4.8; darks kept raw: only 3 dark calibration shades), shown as
  "(approx.)" with a note in every look. The books' darkest grey is Sleigh Bells 8295 (Apcolite), darkest brown Ethnic Brown
  8589 (Royale). Reads wrong on his photos: Confetti, Whispering Smoke (white), Dusty Trail (orange), Waikiki (too bright), Tree
  of Life (mint). Every card shade but 0997 is machine-tinted, so the shop's tinter can likely make any AP code (ask the shop). Looks before this:
  `data/backup-looks-v18.json`. Sabyasachi (SA##) / Shvet (SV##) and 0997/0908 have NO hex on asianpaints.com (shade API 500,
  no swatch, collection palettes empty); the official PDFs give print CMYK only. His card prints Mysore Ivory as SA04.
- ✅ Doors (2026-12-21): prep never labelled doors (ADE "door" → 0). `data/design/doors.py` (prep venv) added one region per
  photo from Mask2Former door/screen-door pixels (kind cabinet, `doors-and-frames`; label backups `*.before-doors.png`;
  dining-1 #31 is the glass balcony door: in no surface, never painted). `project.json.doors` (apply3 `MATCHED`, v3): he disliked browns, navy and a grey ladder, so doors follow the look:
  `match` = body / accent / ceiling / deep (the scheme's `doorDeep`, a real AP shade in the body's hue ~25-35 L* darker), plus Raven
  Song 8253 (the one fixed colour he accepted). `doorPaint` in `src/lib/doors.ts` resolves a matched door against the look on screen. The top bar's "Doors" menu (and the picker's chips) paint them over any look, Original too (`src/lib/doors.ts`
  `withDoor`; choice in localStorage). Solid colour only: no wood grain.
- ✅ Semi-finalists (2026-12-21): only 5 themes on the site (`SEMI` in schemes3.py; all else in `data/backup-looks-v19.json`):
  Coromandel Indigo & Basra Pearl, River Stone & Sands of Time, Sepoy Green & Sands of Time, Sands of Time & Wild Mushroom,
  Sleigh Bells & Enlighten. Each gets wall combos (`COMBOS`): Bold accents (default, his pick, id kept so hearts survive),
  Bold + coloured beams, 4 accent walls + coloured beams, 4 accent walls, Light walls + coloured beams, Living room drenched,
  Swapped (only when the accent is L* ≥ 50). "Beams" = hall/dining/bedroom/study-beams. Beams in the body colour was tried
  and dropped (rendered the same as Bold). Plus 2 darker greys he asked for (not in his cards, own card entry "Darker greys" in
  cards.json): Dark Shadow 8294 and Carbon Copy 8293, the next chips down Sleigh Bells' strip (8296 > 8295 > 8294 > 8293), on Enlighten.
  7 themes, 44 looks. Previous cards.json: `cards-v4.json`.
- ✅ FINAL (2026-12-24, his decision): default look "Your design – Final layout" (id `own-carbon-sands-nutmeg-dark-kitchen`,
  `own_look` + `own_looks` in schemes3.py). Carbon Copy 8293: hall-tv-wall, hall-entry-wall, dining-curtain-wall,
  hall/dining/kitchen/study-beams, study-end-wall, study-walls (the gaming room; he calls it "the balcony"), kitchen-window-wall,
  kitchen-pier, kitchen-cabinet-strip. Crushed Nutmeg SA14: bedroom-window-wall, bedroom-beams, bedroom2-bed-wall,
  bedroom2-beams, bedroom2-loft-soffit (his rule for that room: dark green today = Nutmeg, light green = Sands).
  Sands of Time 4202: every other wall, bathrooms included. Ceilings Morning Glory 0765, except the bathrooms.
  Since 2026-12-25 (his decision): balcony 2 all Carbon Copy; both bathroom ceilings a light grey, Silver Trinket 8298 (my pick, two
  steps up Carbon Copy's strip; `BATH_CEILING` in schemes3.py; 8299 looked nearly white, 8297 gloomy). It is the only look on the site.
  SA14's hex #453935 is approximate, from his photo of the chip (the PDF estimate #66504f read too light and pink).
  Regions: dining-1 #32 = cabinet-wall side of the kitchen corner; dining-1 #2 + dining-2 #39 = strip above the upper cupboards;
  hall-2 #13 = passage ceiling, white. Label backups `*.before-kitchen.png`. Backups: `backup-looks-v22.json` (51 looks,
  `schemes3-v22.py`), `backup-looks-v23.json` (light + dark kitchen).
- ✅ 6 more photos (2026-12-24, 14 in total): bedroom2-1/2, bath-1/2, balcony-1/2 (utility balcony). ADE called tiles, mop and grille
  "wall", so `data/design/rooms2.py` rebuilds their regions: lime-green paint = paint, balcony outlines traced by hand; raw prep
  labels in `data/backup-labels/*.as-prepped.png`. A `--redo` on these throws that away. Only bedroom2-2 and bath-1 have a door region.
- ✅ The 3 one-room variants (bathrooms Nutmeg / Carbon Copy, balcony 2 Carbon Copy) are gone since 2026-12-25: `data/backup-looks-v26.json`,
  `schemes3-v26.py`. A new one goes in `ROOM_VARIANTS`.
- ✅ His room names and photo order (`ROOMS` in apply3.py): Bedroom 1, Bedroom 2, Hall (dining + kitchen included), Balcony 1 (study /
  gaming room), Balcony 2 (utility), Bathroom 1, Bathroom 2. Photo and surface ids are unchanged.
- ⏳ Next: his OK on the bathroom ceiling grey, then sample pots on the real walls.
- ✅ GitHub: public repo `Rakshitk2223/house-paint-analysis`, `data/` stays out of it. Pushes still need his OK.

## Gotchas
- `--redo` refuses a photo whose label PNG no longer matches its `labelSha` (hand-edited in the mask editor, or prepped
  before the check existed: all 8 current photos), because a redo throws the edits away. `--force` overrides.
  Originals of hand-split labels are kept in `data/backup-labels/`.
- The web fix brush writes labels too, so `--redo` on a brushed photo needs `--force` and throws the brush fixes away.
- SAM runs on CPU on purpose (some ops are missing on MPS). About 20 s per photo plus ~10 s model load per run on this Mac,
  so 20 photos take about 7–8 min. The first run ever also downloads ~1.5 GB of models.
- First prep run downloads ~1.5 GB of models into `~/.cache/huggingface`.
- Run `python3 data/design/check_walls.py data/project.json` after any surface or label change; it must print 0 blanks / 0 conflicts.
- Netlify CLI is a devDependency pinned to 27.29.0 (`npx netlify …`, never `npx netlify-cli`). shortcut: package.json `overrides`
  pin @netlify/serverless-functions-api to 2.31.1 (2.32.0's tarball is 404 on npm) and TypeScript 5.9.3 under netlify-cli
  (its precinct/ts-api-utils break on our TS 7). Drop both when `npm view @netlify/serverless-functions-api dist.tarball`
  downloads and a netlify-cli release builds `netlify build --offline` without them.
- netlify.toml must keep `command = "npm run build:share"`: without it Netlify detects Vite, runs the plain build, and ships no photos.
- `netlify dev` can't load edge functions behind Zscaler (its Deno ignores DENO_CERT); test the gate with vitest
  (`netlify/gate/gate.test.ts`) or run the functions under `~/Library/Preferences/netlify/deno-cli/deno` with a stub context.
- iPhone HEIC works through pillow-heif: libheif applies the HEIF `irot` rotation and resets EXIF orientation to 1, so
  `exif_transpose` can't double-rotate. Photos are resized to 1800px on the long side (`MAX_SIDE`).
- Photo id = filename slug, so `IMG_1234.HEIC` and `IMG_1234.JPG` collide (the later one wins). Keep one format per shot.
- uint8 labels cap at 250 regions per photo.
- ADE20K's "wall" can include light switches, wall-mounted shelves, stone chimneys, patterned curtains and mirrors or
  glass reflections (both samples). Use `assign: null` or the mask editor, not prep.
- Recolour reads brightness differences inside one region as lighting, so contrasting materials (log + chinking,
  wallpaper, patterned curtains) keep their pattern under the paint. Flat painted walls render clean.
- Daylight, wide-angle photos with the cupboards and sofa in frame give the best results. Tell him if a photo is too dark.
