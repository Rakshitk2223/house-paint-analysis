# house-paint

See every room of the house in 3–4 complete colour looks, side by side, before choosing paint.
Photos in, exact recolours out. The same wall gets the same shade in every photo, and nothing is redrawn.

Local only. Your photos stay in `data/`, which git ignores.

## Use it

1. Put room photos in `data/inbox/`. HEIC from the iPhone is fine. Daylight, wide angle, with the
   cupboards and sofa in frame works best.
2. Find the walls, ceilings, pillars and cupboards in them (about 30 s a photo; the first run also downloads ~1.5 GB of models):
   ```
   npm run prep
   ```
   Check `data/previews/` to see what it found. Each surface is numbered and tagged W wall, C ceiling, P pillar, K cupboard/cabinet.
3. Ask Claude to design the looks. It writes them into `data/project.json`.
4. Open the app:
   ```
   npm run dev
   ```
5. Buy sample pots of the 2–3 finalists and paint a patch on the real wall before deciding.

Re-detect one photo (its surface labels reset): `npm run prep -- --redo <photo-id>`
(it refuses if you fixed that photo's surfaces in the app; add `--force` to throw those fixes away)

## Share a read-only copy (Netlify)

A copy the family can open on their phones: no editing, behind one password, hidden from search engines.
It holds only `data/project.json` and the photos and labels it lists. The build refuses any photo that carries GPS.
Deploy it from this Mac with the Netlify CLI, not from GitHub: `data/` isn't in git, so a GitHub build would have no photos.
Run these in PowerShell (`pwsh`), in this folder, after `npm install` (the Netlify CLI is a pinned dev dependency).

First time:
```powershell
npx netlify login
npx netlify sites:create --name es124
npx netlify env:set SHARE_PASSWORD "<the family password>"
npx netlify deploy --prod --dir dist
```
`sites:create` links this folder to the new site. `deploy` runs `npm run build:share` (set in `netlify.toml`), bundles the
password gate in `netlify/edge-functions/`, and uploads `dist/`. The site is `https://es124.netlify.app`.

After the looks change, redeploy with `npx netlify deploy --prod --dir dist`.
To change the password, run `env:set` again, then redeploy. That logs everyone out.
Without `SHARE_PASSWORD` the site answers 503 on every page. It never opens without a password.

Take it down:
```powershell
$siteId = (Get-Content .netlify/state.json | ConvertFrom-Json).siteId
npx netlify sites:delete $siteId --force
npx netlify unlink
```

## First-time setup

```
npm install
python3.12 -m venv prep/.venv
prep/.venv/bin/pip install -r prep/requirements.txt
```

How it works, the data format and known gotchas: [CLAUDE.md](CLAUDE.md).
