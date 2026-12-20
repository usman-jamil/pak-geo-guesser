# Revision 1

This is the brief for the first revision after player feedback. It is written as a prompt: hand it to Claude Code in this repository and work through it phase by phase. Read `CLAUDE.md` first; it already records these decisions and its rules apply to everything here.

**Built so far:** the 25 km city radius (A1), the English names (A2), river and motorway names on the game map (A3), the collected exploration text (B4), the search module and its map lab search box (B1), exploration mode in the game (B2, B3, B5), and the API with percentiles and share previews (Phase C). **Status: complete.** Everything was deployed with release `prod-0.2` on 2026-12-20: the Worker answers at `geo-api.logfn.io`, Front Door sends `/s/*` to it, and the Facebook and LinkedIn previews were checked. For A4 the switch is set, so the release after `prod-0.2` stops shipping the static share pages.

**Changed since the first plan:** public lists are left out of this revision. With them go the create-list form, Turnstile, the `lists` table and the `/l/*` share links. Search moves to exploration mode and is built in the map lab first.

## What players asked for, and what was decided

| Feedback | Decision |
|---|---|
| Cities are harder to hit than districts | City radius goes from 10 km to 25 km |
| Name the rivers and roads while guessing | Rivers and motorways are named on the map, in Urdu, on by default |
| An exploration mode | Built in this revision, with text collected from Wikipedia and a search over the whole dataset |
| Leaderboards | Replaced by a percentile: "you scored better than N% of players" |
| Public lists of places | **Not in this revision.** They add more complexity than they return |
| Photo challenges between friends | Not built: moderating uploaded photos is too much for this project |
| Difficulty levels | Not in this revision |
| Live news and an events feed in exploration mode | Not built |

Decisions on details:

- Western digits everywhere, including motorway labels: "ایم 2".
- Share previews for scores are written by a Cloudflare Worker. The 2,121 static share pages are removed. Every other static asset stays as it is: the preview **images**, the icons, the fonts and the game itself.
- Share links stay on `geo.logfn.io`. Azure Front Door forwards `/s/*` to the Worker.
- Score counts live in one Cloudflare D1 database. There is no R2 bucket and no Azure storage for this.
- English names are in the location data, for search only. They are never shown.
- There is no form in this revision, so there is no Turnstile. The API is protected by a per-address rate limit and strict input checks.

## Ground rules for the work

- The core game must keep working when the API is unreachable: the percentile fails quietly, and a normal game still plays and shows its score.
- Every player-visible string is Urdu and goes in `apps/game/src/strings.ts` or the shared share templates. The Worker returns error **codes**; the game supplies the Urdu wording. All new Urdu text is model-written and needs a native reader; never mark it verified.
- This repository is public. No Cloudflare account ID, database ID, API token or Azure name goes into a committed file. Use GitHub environment secrets, as `deploy/cloudflare-setup.md` describes.
- Data from Wikipedia and Wikidata is untrusted input: validate, escape, never execute.
- Keep constants in config modules. Every scoring, selection, search and percentile rule needs a Vitest test.
- Do not start photos, offline support or the curated YAML in this revision.
- Commit or push only when asked.

## Phase A: static changes to the game

### A1. City radius (done)

- Every city's radius becomes at least 25 km: `radius_km = clamp(25, 40, sqrt(population / (10000 * PI)))`. With 2023 figures every city computes below 25, so every city is 25 km today.
- Places keep 10 km (or their per-entry radius). Districts keep their boundary.
- Change the constant where the radius is derived (`tools/pipeline/build-candidates.mjs`), rebuild the candidates and `locations.json`, and update the tests and the figures quoted in `CLAUDE.md` and `README.md`.

### A2. English names in the data (done)

- `nameEn` is on every entry of `libs/data/assets/locations/locations.json` and on the `GameLocation` type.
- It exists for search only. No component of the game may render it.

### A3. River and motorway names on the game map (done for the lines that are drawn)

Built as described below, with one limit: the road data draws only M-2, part of M-4 and M-9, so only those three are named. The other motorways are listed in `motorways.csv` as not drawn and get a name once the roads come from OpenStreetMap.

What the map file has today (checked): 7 river lines carrying the names Indus, Jhelum, Chenab, Ravi and Sutlej, and 335 road lines with a `kind` (`Major Highway`, `Road`, `Unknown`) but **no names**. So:

- **Rivers:** add `libs/data/sources/river-names.csv` (`name_en`, `name_ur`, `name_ur_source`, `wikidata`, and one to three hand-chosen label points as `lon`/`lat`). Name only rivers that are drawn. Place a label near each confluence where it helps the player see which river joins which.
- **Motorways:** add `libs/data/sources/motorways.csv` (`code` such as `M-2`, `name_ur` such as "ایم 2", `from`, `to`, and label points). The road data cannot tell a motorway from another highway, so each label point is placed by hand on the drawn line of that motorway. If a motorway is not drawn in the current road data, leave it out and list it in the file's notes.
- **Rendering:** names are DOM labels over the canvas, like the four neighbour labels (no canvas text). Rivers in a blue-grey, motorways in a road brown, both small and unobtrusive. Labels hide when their layer (rivers or roads) is switched off, and one new player switch, "names", hides them all. It starts on.
- This uses the label option of `libs/map`. The game still never passes city, district, peak or range names to the map on the play screen.

### A4. Remove the static share pages (behind a switch)

Built as a switch rather than a removal, because the share links must not break if the game is released before the Worker answers them. The build still writes the static pages, from the same function the Worker uses. Once Front Door serves `/s/*` from the Worker, set the repository variable `SHARE_PAGES_FROM_WORKER` to `true`; the next game deploy leaves the pages out and deletes the old copies. Then delete the page loop from the script.

Do this together with Phase C, not before: `tools/pipeline/build-share-pages.mjs` stops writing `s/**/index.html` and keeps writing the preview images, the icons and the fonts. Rename the script if its name no longer fits. Nothing else static is removed.

**Done when:** type-check and tests pass; a game shows river and motorway names that can be switched off; a tap 20 km from a city centre scores 100.

## Phase B: exploration mode

A separate screen, reached from a button on the home screen. It must be worth a visit: a player should come away knowing something real about a place.

### B1. Search, built first in the map lab (done in the map lab)

Search covers the whole dataset: all 659 cities, places and districts. The player types English or Urdu.

- **One search module, shared.** A pure function in `libs/data` (`src/search.ts`), with no DOM and no React, so the map lab and the game use the same code. It takes the location list and a query and returns ranked matches.
- **Loose matching.**
  - Latin text: lower-case; ignore spaces, hyphens and apostrophes; treat doubled letters as one; fall back to comparing with vowels removed. "Laho" finds لاہور, "Gujranwalla" finds گوجرانوالہ, "D G Khan" finds ڈیرہ غازی خان.
  - Urdu text: strip diacritics and the zero-width joiners; treat the Arabic and Urdu forms of ی, ک and ہ as the same letter; ignore the word ضلع and spaces when comparing.
- **Ranking:** a match at the start of the name first, then a match at the start of any word, then a match anywhere, then the vowel-less fallback. Inside each group: better-known first (lower tier), then cities before districts before places, then the dataset's order.
- **Results** carry the kind and, where two share a name, the province. A district is always shown with ضلع, so "Gujranwala" offers both the city and the district. At most 8 results, from 2 typed characters.
- **Tests** (Vitest) for each rule above, with real names from the dataset, and one that every entry is found by its own English name and by its own Urdu name.
- **Map lab first.** Replace the lab's current substring search box with this module so it can be tried against the real data: a drop-down under the box, arrow keys and Enter to choose, Escape to close. Choosing a result centres the map on the place and opens its card. The lab shows the English name beside the Urdu one because it is a development tool; the game never does.

### B2. The screen (built)

- The map, with names: cities by tier as the player zooms (reuse the map lab's tier and collision logic; move what is shared into `libs/map` or a small shared module rather than importing from `apps/map-lab`), peaks, mountain ranges, other places, rivers and motorways. District names and lines are a switch.
- The search box from B1, taking English or Urdu and showing **Urdu results only**.
- Tapping a name, or picking a search result, opens a card and centres the map on the place.
- Names appear only on this screen. The play screen is unchanged apart from A3.

### B3. The card (built, with gaps)

Not built: a peak's height and range in the facts table (the cards carry elevation only), and the rivers a river joins. River lengths come from Wikidata except the Chenab's, which is left blank because Wikidata's figure conflicts with the usual one; where a river rises and ends, and the motorway ends and lengths, were entered by hand and are not checked. Mountain ranges are named on the map but have no card.

The map lab's `PlaceCard.tsx` is the working draft: a dialog on a wide screen, a bottom sheet under 640 px. Move it into the game and remove the lab-only debug line.

For a city, place or district:

- Urdu name, kind, province, and for a city or place its district.
- A facts table built from structured data, not from prose: 2023 population (cities), area (districts), elevation, height and range (peaks), heritage status, year founded or built where Wikidata has it.
- A description of two to four paragraphs (see B4).
- "Nearby" (قریبی مقامات): entries of our own dataset within 40 km, nearest first, each one tappable. For a district: the cities and places inside its boundary.
- The source line: Wikipedia, its licence (CC BY-SA 4.0), a link to the article, and when the text was machine translated, a short Urdu note saying so.

For a river: name, length, where it rises and where it ends, and the rivers it joins, from Wikidata by the ID in `river-names.csv`, plus a description collected the same way. For a motorway: name, the two ends and the length from `motorways.csv`; no prose is required.

### B4. Collecting the text (done)

`tools/pipeline/build-explore.mjs` and the `data:explore:fetch`, `data:explore:plan` and `data:explore` scripts exist. `CLAUDE.md`, "Exploration text", describes how they work.

- Result: 313 entries use their Urdu Wikipedia article, 331 a model translation of the English article, and 15 have no text. Cards are in `libs/data/assets/explore/{id}.json`; the report is `libs/data/candidates/explore-report.csv`.
- **Every text is unverified.** A person has to read them before release; the report lists the 155 entries with a flag.
- The five rivers use their Urdu Wikipedia articles.
- Facts come from Wikidata and our own files, never from the prose, so a translation error cannot corrupt a number in the facts table.

### B5. Credits (built)

Add Wikipedia text (CC BY-SA 4.0) to the data section of the credits screen.

**Done when:** the search finds every entry by its English and its Urdu name, in the map lab and in the game; every entry opens a card with facts and nearby places; no English text is visible anywhere in the game.

## Phase C: the API (Cloudflare Worker and D1)

The Worker does two things: it counts scores for the percentile, and it writes the share preview pages.

### C1. Project (built)

Differences from the plan: the tests run the bundled Worker in Miniflare directly instead of the Workers Vitest pool, which does not support this repository's Vitest 5; and the share templates are a TypeScript module (`libs/share/src/index.ts`) rather than a JSON file, so Node scripts and the Worker load the same code.

- A new Nx project, `apps/api`: one Cloudflare Worker in TypeScript, deployed with Wrangler, with a D1 binding `DB` and a rate-limit binding. It has no secrets. It may import `libs/geo-core` and the shared share templates; it must not import React or `libs/map`.
- Move the share templates and message builders out of `apps/game/src` into a small shared library (`libs/share`) used by the game and the Worker, so the wording cannot drift apart.
- The Worker needs to know which game types exist (C4). `tools/pipeline/build-locations.mjs` writes that short list into `apps/api/src/generated/`, from the same rule the home screen uses to offer a question count.
- Hostname: `geo-api.logfn.io`, a Worker custom domain. The browser calls it directly for `/api/*` (CORS limited to `https://geo.logfn.io`, plus the local dev origin from a variable). Front Door forwards `/s/*` on `geo.logfn.io` to it.
- Tests with Vitest and the Workers test pool. Local runs use `wrangler dev` with a local D1.

### C2. Database (built)

Migrations in `apps/api/migrations/`.

```sql
CREATE TABLE score_counts (
  game_type TEXT NOT NULL,               -- see C4
  score     INTEGER NOT NULL,            -- 0 to 100
  count     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (game_type, score)
);
```

Nothing about a player is stored: no name, no address, no identifier.

### C3. Protection (built)

- A rate limit of 10 requests per 10 seconds per client address on every `/api/*` request, using the Workers rate-limit binding keyed on `CF-Connecting-IP`. Over the limit: HTTP 429 with code `busy`. Counts are kept per Cloudflare location, so this is a ceiling, not an exact quota.
- Validate every input: body size limit, JSON shape, a game type from the generated list, a whole-number score from 0 to 100. Anything else: HTTP 400 with code `invalid`. Parameterised SQL only.
- No Turnstile: there is no form to protect. A faked score can only shift a percentile, which C4 tolerates.

### C4. Scores and percentiles (built)

The Worker answers `{ games, lower }`; the game computes the percent and applies the five-game rule (`percentileOf`, `PERCENTILE_MIN_GAMES` in `libs/geo-core`). A game cut short by a small pool is not reported.

- **The score always shows as it does today.** The results screen shows the score for every game, with or without the API.
- When a game ends, the game sends `POST /api/scores` with `{ gameType, score }`. The Worker adds one to that score's count and answers with the number of games recorded for that type and the share of them with a lower score.
- **Game types**, counted separately: `all-5`, `all-10`, `all-20`, and `{region}-{count}` for each of the six regions and each count that region offers.
- **Until 5 games of a type are recorded** (counting the player's own), the results screen shows the score alone, exactly as now.
- **From the fifth game on**, it also shows the percentile under the score: "آپ کا اسکور N% کھلاڑیوں سے بہتر ہے". The share message carries it too when present.
- When the API fails or is slow, the percentile is simply left out.
- Scores are not verified and can be faked; a percentile tolerates that. Do not present it as a ranking or a record.

### C5. Share previews from the Worker (built and live)

- `GET /s/{region}/{count}/{score}/` returns a small Urdu HTML page with the same preview tags the static pages have today (title, description, absolute image URL, canonical URL), the message text, and a play link to `/`.
- Images stay static: `https://geo.logfn.io/share/{score}.png`.
- Validate the path strictly (known region, count 5, 10 or 20, score 0 to 100). Anything else: a 404 page with a play link.
- Cache headers: `public, max-age=86400` for a score page (its content never changes), `max-age=60` for a 404. Front Door caches them, so a preview crawler rarely reaches the Worker.
- Escape every value written into HTML.
- **Keeping the Worker available:** Workers do not sleep and need no keep-warm pings; a request starts one in a few milliseconds. What can make a share link fail is the Workers Free plan's 100,000 requests a day. So: cache previews at Front Door as above, keep Front Door health probes **off** for the Worker origin (probes from every Front Door location would use up the allowance), and add a `GET /api/health` endpoint for manual checks.

### C6. Game changes for the API (built)

- One module in the game owns every API call, with a short timeout and no retries that could block the interface.
- A privacy note in Urdu on the credits screen: a finished game sends its score and game type, nothing else; no account and no cookies.

### C7. Deployment (workflow written, never run with deploy on)

- `.github/workflows/deploy-api.yml`: on pull requests, type-check and test the Worker and run `wrangler deploy --dry-run`; on pushes to `main`, apply D1 migrations and deploy. Same public-repository rules as the game's workflow: actions pinned to commit IDs, secrets from the `production` environment, a `DEPLOY_API_ENABLED` variable as the switch.
- The committed `wrangler.toml` carries a placeholder for the database ID; the workflow fills it from a secret before deploying.
- Follow `deploy/cloudflare-setup.md` for the one-time setup and add anything it turns out to be missing.
- Front Door: add the Worker origin group and the route for `/s/*` (the commands are in `deploy/cloudflare-setup.md`, step 5). Deploy the Worker and confirm the route answers **before** the game deploy that stops shipping the static share pages.

**Done when:** a share link for a score shows the right preview on the Facebook and LinkedIn inspectors; a finished game shows its score alone for the first four games of a type and the percentile from the fifth; with the API switched off, a normal game still plays from start to finish and shows its score.

## Order and hand-off

1. B1: the search, in the map lab.
2. Phase A (A4 waits for C).
3. The rest of Phase B.
4. Phase C, then A4.

After each phase: run type-check, tests and the build; play the affected flow in the browser; update `CLAUDE.md` and `README.md` to say what is now built; and report plainly what was not done or not verified.
