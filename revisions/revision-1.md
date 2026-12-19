# Revision 1

This is the brief for the first revision after player feedback. It is written as a prompt: hand it to Claude Code in this repository and work through it phase by phase. Read `CLAUDE.md` first; it already records these decisions and its rules apply to everything here.

Nothing in this document is built yet.

## What players asked for, and what was decided

| Feedback | Decision |
|---|---|
| Cities are harder to hit than districts | City radius goes from 10 km to 25 km |
| Name the rivers and roads while guessing | Rivers and motorways are named on the map, in Urdu, on by default |
| Public lists of places | Built, with places chosen from our own dataset only and no free text |
| Leaderboards | Replaced by a percentile: "you scored better than N% of players" |
| An exploration mode | Built in this revision, with text collected from Wikipedia |
| Photo challenges between friends | Not built: moderating uploaded photos is too much for this project |
| Difficulty levels | Not in this revision |
| Live news and an events feed in exploration mode | Not built |
| Model-written list names | Not built; list names are generated from the list's contents by plain code |

Decisions on details:

- Western digits everywhere, including motorway labels: "ایم 2".
- Share previews for scores and lists are written by a Cloudflare Worker. The 2,121 static share pages are removed. The preview **images** stay static files.
- Share links stay on `geo.logfn.io`. Azure Front Door forwards `/s/*` and `/l/*` to the Worker.
- Records live in one Cloudflare D1 database. There is no R2 bucket and no Azure storage for this.
- English names are added to the location data, for search only. They are never shown.
- The create-list form is protected by Turnstile, a per-address rate limit, and by treating an identical set of places as the same list.

## Ground rules for the work

- The core game must keep working when the API is unreachable: lists, percentiles and Turnstile fail quietly, and a normal game still plays.
- Every player-visible string is Urdu and goes in `apps/game/src/strings.ts` or the shared share templates. The Worker returns error **codes**; the game supplies the Urdu wording. All new Urdu text is model-written and needs a native reader; never mark it verified.
- This repository is public. No Cloudflare account ID, database ID, API token, Turnstile secret or Azure name goes into a committed file. Use GitHub environment secrets and Cloudflare secrets, as `deploy/cloudflare-setup.md` describes.
- Data from Wikipedia and Wikidata is untrusted input: validate, escape, never execute.
- Keep constants in config modules. Every scoring, selection and percentile rule needs a Vitest test.
- Do not start photos, offline support or the curated YAML in this revision.
- Commit or push only when asked.

## Phase A: static changes to the game

### A1. City radius

- Every city's radius becomes at least 25 km: `radius_km = clamp(25, 40, sqrt(population / (10000 * PI)))`. With 2023 figures every city computes below 25, so every city is 25 km today.
- Places keep 10 km (or their per-entry radius). Districts keep their boundary.
- Change the constant where the radius is derived (`tools/pipeline/build-candidates.mjs`), rebuild the candidates and `locations.json`, and update the tests and the figures quoted in `CLAUDE.md` and `README.md`.

### A2. English names in the data

- Add `nameEn` to every entry of `libs/data/assets/locations/locations.json` (from the candidate lists' `name_en`), and to the `GameLocation` type and loader validation.
- It exists for search only. No component may render it. Add a note to that effect on the type.

### A3. River and motorway names on the game map

What the map file has today (checked): 7 river lines carrying the names Indus, Jhelum, Chenab, Ravi and Sutlej, and 335 road lines with a `kind` (`Major Highway`, `Road`, `Unknown`) but **no names**. So:

- **Rivers:** add `libs/data/sources/river-names.csv` (`name_en`, `name_ur`, `name_ur_source`, `wikidata`, and one to three hand-chosen label points as `lon`/`lat`). Name only rivers that are drawn. Place a label near each confluence where it helps the player see which river joins which.
- **Motorways:** add `libs/data/sources/motorways.csv` (`code` such as `M-2`, `name_ur` such as "ایم 2", `from`, `to`, and label points). The road data cannot tell a motorway from another highway, so each label point is placed by hand on the drawn line of that motorway. If a motorway is not drawn in the current road data, leave it out and list it in the file's notes.
- **Rendering:** names are DOM labels over the canvas, like the four neighbour labels (no canvas text). Rivers in a blue-grey, motorways in a road brown, both small and unobtrusive. Labels hide when their layer (rivers or roads) is switched off, and one new player switch, "names", hides them all. It starts on.
- This uses the label option of `libs/map`. The game still never passes city, district, peak or range names to the map on the play screen.

### A4. Remove the static share pages

Do this together with Phase C, not before: `tools/pipeline/build-share-pages.mjs` stops writing `s/**/index.html` and keeps writing the preview images, the icons and the fonts. Rename the script if its name no longer fits.

**Done when:** type-check and tests pass; a game shows river and motorway names that can be switched off; a tap 20 km from a city centre scores 100.

## Phase B: exploration mode

A separate screen, reached from a button on the home screen. It must be worth a visit: a player should come away knowing something real about a place.

### B1. The screen

- The map, with names: cities by tier as the player zooms (reuse the map lab's tier and collision logic; move what is shared into `libs/map` or a small shared module rather than importing from `apps/map-lab`), peaks, mountain ranges, rivers and motorways. District names and lines are a switch.
- A search box that takes English or Urdu and shows Urdu results only (the same search as in lists, see C4).
- Tapping a name, or picking a search result, opens a card and centres the map on the place.
- Names appear only on this screen. The play screen is unchanged apart from A3.

### B2. The card

For a city, place or district:

- Urdu name, kind, province, and for a city or place its district.
- A facts table built from structured data, not from prose: 2023 population (cities), area (districts), elevation, height and range (peaks), heritage status, year founded or built where Wikidata has it.
- A description of two to four paragraphs (see B3).
- "Nearby" (قریبی مقامات): entries of our own dataset within 40 km, nearest first, each one tappable. For a district: the cities and places inside its boundary.
- The source line: Wikipedia, its licence (CC BY-SA 4.0), a link to the article, and when the text was machine translated, a short Urdu note saying so.

For a river: name, length, where it rises and where it ends, and the rivers it joins, from Wikidata by the ID in `river-names.csv`, plus a description collected the same way. For a motorway: name, the two ends and the length from `motorways.csv`; no prose is required.

### B3. Collecting the text: detailed and accurate

Add `tools/pipeline/build-explore.mjs` and an `npm run data:explore` script. It runs locally at build time; the game makes no request to Wikipedia.

1. **Fetch.** For every entry, read the Urdu and English article titles from `pkgeo-wikidata.json` (`urwiki`, `enwiki`). Of the 659 entries, 596 have an Urdu article and 646 an English one. Fetch the plain-text article through the MediaWiki API (TextExtracts), with the revision ID and date. Use a generic User-Agent, stay well under the API's rate limits, and cache every response under `libs/data/raw/wikipedia/` (not committed) so reruns do not refetch.
2. **Choose the source.** Use the Urdu article when its usable text (lead plus the geography, history and economy sections, whichever exist) is at least 600 characters. Otherwise use the English article and queue it for translation. An entry with neither goes on a "no text" list.
3. **Translate where needed.** Write the queued entries to `libs/data/candidates/explore-translate-todo.yaml` with the English text, and put a translation prompt beside it, in the same way as `urdu-names-todo.yaml`. The translations come back into a committed file under `libs/data/sources/` with `verified: no`. The prompt must say: translate only, add nothing, keep every number and proper name, use the entry's own `name_ur` for the place.
4. **Check.** For every translated text, the script verifies that each number in the Urdu text also appears in the English source and flags the entry otherwise. It also flags text under 600 characters as `thin`, text that mentions a different place name in its first sentence, and any article that is a disambiguation page.
5. **Compile.** Write one small JSON file per entry to `libs/data/assets/explore/{id}.json` (description, facts, source URL, revision, licence, `source: urwiki | enwiki-translated`), loaded on demand when a card opens. Trim to about 2,500 characters at a paragraph boundary.
6. **Report.** Print and save a coverage report to `libs/data/candidates/explore-report.csv`: per entry, the source used, length, and flags. Do not pad a thin entry; show it with its facts and nearby places and list it for review.

Facts come from Wikidata and our own files, never from the prose, so a translation error cannot corrupt a number in the facts table.

### B4. Credits

Add Wikipedia text (CC BY-SA 4.0) to the data section of the credits screen.

**Done when:** every entry opens a card with facts and nearby places; the coverage report exists and its counts are stated in the summary of the work; no English text is visible anywhere.

## Phase C: the API (Cloudflare Worker and D1)

### C1. Project

- A new Nx project, `apps/api`: one Cloudflare Worker in TypeScript, deployed with Wrangler, with a D1 binding `DB`, a rate-limit binding, and the secret `TURNSTILE_SECRET`. It may import `libs/geo-core` and the shared share templates; it must not import React or `libs/map`.
- Move the share templates and message builders out of `apps/game/src` into a small shared library (`libs/share`) used by the game and the Worker, so the wording cannot drift apart.
- The Worker needs the Urdu name, category and tier of every location to validate lists and write previews. `tools/pipeline/build-locations.mjs` writes that compact map into `apps/api/src/generated/`.
- Hostname: `geo-api.logfn.io`, a Worker custom domain. The browser calls it directly for `/api/*` (CORS limited to `https://geo.logfn.io`, plus the local dev origin from a variable). Front Door forwards `/s/*` and `/l/*` on `geo.logfn.io` to it.
- Tests with Vitest and the Workers test pool. Local runs use `wrangler dev` with a local D1.

### C2. Database

Migrations in `apps/api/migrations/`.

```sql
CREATE TABLE lists (
  id         TEXT PRIMARY KEY,           -- 8 random characters, unguessable enough
  set_hash   TEXT NOT NULL UNIQUE,       -- SHA-256 of the sorted location ids
  locations  TEXT NOT NULL,              -- JSON array of location ids, sorted
  created_at INTEGER NOT NULL
);
CREATE INDEX lists_created ON lists (created_at DESC);

CREATE TABLE score_counts (
  game_type TEXT NOT NULL,               -- see C5
  score     INTEGER NOT NULL,            -- 0 to 100
  count     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (game_type, score)
);
```

Nothing about a player is stored: no name, no address, no identifier.

### C3. Protection

- **Outer layer:** a rate limit of 10 requests per 10 seconds per client address on every `/api/*` request, using the Workers rate-limit binding keyed on `CF-Connecting-IP`. Over the limit: HTTP 429 with code `busy`. Counts are kept per Cloudflare location, so this is a ceiling, not an exact quota.
- **Inner layer:** Turnstile on creating a list. The token is verified on the server with `TURNSTILE_SECRET`. A missing or failed token: HTTP 403 with code `busy` as well, so a refusal says nothing useful to a bot. The game shows one Urdu message for `busy`: the server is too busy.
- Read requests (`GET`) are cached at the edge for 60 seconds and are cheap; they need no Turnstile.
- Validate every input: body size limit, JSON shape, ids that exist in the generated map, integers in range. Parameterised SQL only.

### C4. Public lists

- A list is a set of 5 to 30 locations from our dataset. It cannot be edited or named by its author.
- **Name:** generated by plain code from the contents, in Urdu: the two best-known entries (lowest tier, then the dataset's order) and the count of the rest, for example «لاہور، ملتان اور 8 مزید». The name is derived wherever it is shown; it is not stored.
- **Identical sets:** creating a list whose set of places already exists returns the existing list.
- **Endpoints:**
  - `GET /api/lists?cursor=` : newest first, 20 a page: id, location ids, created date.
  - `GET /api/lists/{id}` : one list.
  - `POST /api/lists` : body `{ locations: string[], turnstileToken: string }`; returns the list.
- **Home screen:** a button, "عوامی فہرستیں", opens the lists page: the public lists, each with its name, size and a play button, and a button to create a new one.
- **Authoring:** a search box with a drop-down. The player types in English or Urdu; the drop-down shows Urdu names only, with the kind beside each (a district always carries ضلع, so "Gujranwala" offers both the city and the district). Matching is loose: lower-case, ignore doubled letters and vowels in Latin text, normalise Urdu letter variants and strip diacritics, so "Laho" finds لاہور and "Gujranwalla" finds گوجرانوالہ. Search runs in the browser over `locations.json`. Turnstile's script is loaded only when this form opens.
- **Playing a list:** every place in the list is asked once, in random order. Quotas and the per-province cap do not apply. A city and its district may both appear, since the author chose them. The hint works as in a normal game.
- **Sharing a list:** link `https://geo.logfn.io/l/{id}/`, through the usual channels. A result on a list shares `https://geo.logfn.io/l/{id}/{score}/`.
- Opening `/?l={id}` in the game starts on that list's page.

### C5. Percentiles

- When a game ends, the game sends `POST /api/scores` with `{ gameType, score }`. The Worker adds one to that score's count and answers with the number of games recorded for that type and the share of them with a lower score.
- **Game types**, counted separately: `all-5`, `all-10`, `all-20`; `{region}-{count}` for each of the six regions and each count that region offers; and `list-{id}` for each list (the list must exist).
- **Display:** "آپ کا اسکور N% کھلاڑیوں سے بہتر ہے" on the results screen, and in the share message when present. It is shown only once at least 5 games of that type are recorded, counting the player's own. Until then, and when the API fails, the results screen simply omits it.
- Scores are not verified and can be faked; a percentile tolerates that. Do not present it as a ranking or a record.

### C6. Share previews from the Worker

- `GET /s/{region}/{count}/{score}/` and `GET /l/{id}/` and `GET /l/{id}/{score}/` return a small Urdu HTML page with the same preview tags the static pages have today (title, description, absolute image URL, canonical URL), the message text, and a play link (`/` for scores, `/?l={id}` for lists).
- Images stay static: `https://geo.logfn.io/share/{score}.png` for results, `home.png` for a list with no score.
- Validate the path strictly (known region, count 5, 10 or 20, score 0 to 100, existing list). Anything else: a 404 page with a play link.
- Cache headers: `public, max-age=86400` for score pages and list pages (their content never changes), `max-age=60` for a 404. Front Door caches them, so a preview crawler rarely reaches the Worker.
- Escape every value written into HTML.
- **Keeping the Worker available:** Workers do not sleep and need no keep-warm pings; a request starts one in a few milliseconds. What can make a share link fail is the Workers Free plan's 100,000 requests a day. So: cache previews at Front Door as above, keep Front Door health probes **off** for the Worker origin (probes from every Front Door location would use up the allowance), and add a `GET /api/health` endpoint for manual checks.

### C7. Game changes for the API

- One module in the game owns every API call, with a short timeout and no retries that could block the interface.
- A privacy note in Urdu on the credits screen: a finished game sends its score and game type, nothing else; creating a list sends the chosen places; no account, no cookies of ours, and Turnstile (Cloudflare) runs only on the create-list form.

### C8. Deployment

- `.github/workflows/deploy-api.yml`: on pull requests, type-check and test the Worker and run `wrangler deploy --dry-run`; on pushes to `main`, apply D1 migrations and deploy. Same public-repository rules as the game's workflow: actions pinned to commit IDs, secrets from the `production` environment, a `DEPLOY_API_ENABLED` variable as the switch.
- The committed `wrangler.toml` carries a placeholder for the database ID; the workflow fills it from a secret before deploying.
- Follow `deploy/cloudflare-setup.md` for the one-time setup and add anything it turns out to be missing.
- Front Door: add the Worker origin group and the route for `/s/*` and `/l/*` (the commands are in `deploy/cloudflare-setup.md`, step 6). Deploy the Worker and confirm the routes answer **before** the game deploy that stops shipping the static share pages.

**Done when:** a list can be created, appears on the lists page, can be played and shared; a share link for a score and for a list shows the right preview on the Facebook and LinkedIn inspectors; a finished game shows a percentile once five games exist; with the API switched off, a normal game still plays from start to finish.

## Order and hand-off

1. Phase A (A4 waits for C).
2. Phase B.
3. Phase C, then A4.

After each phase: run type-check, tests and the build; play the affected flow in the browser; update `CLAUDE.md` and `README.md` to say what is now built; and report plainly what was not done or not verified.
