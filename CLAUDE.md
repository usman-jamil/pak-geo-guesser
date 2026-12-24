# CLAUDE.md

Guidance for Claude Code working in this repository. This file records the final decisions for the project. If something is not covered here, check "Open questions" at the bottom and ask before building.

**State of the build.** The four libraries and three apps exist. `apps/game` is playable end to end and deployed; `npm run build` produces the static site with its share preview images. `apps/api` is deployed at `geo-api.logfn.io` (first release `prod-0.2`, 2026-12-20). Revision 2 (daily challenge, "beat my score" links, photos) is built but not released; see its section below. Still missing before release: the owner's review of the photos, the offline and install support (`vite-plugin-pwa`), the curated YAML (the game is compiled from the candidate lists by `tools/pipeline/build-locations.mjs` for now), and the human review of the Urdu text. The location list and the map are still being refined; see "Refinement pipeline" and "Current state of the map data".

## Revision 1 (complete and live since `prod-0.2`)

Player feedback led to a first revision. The full brief is `revisions/revision-1.md`; the one-time Cloudflare setup is `deploy/cloudflare-setup.md`. All three phases are built and deployed: the Worker answers at `geo-api.logfn.io`, Front Door sends `/s/*` on `geo.logfn.io` to it, and the Facebook and LinkedIn previews were checked by the owner on 2026-12-20. Release `prod-0.3` removed the static share pages (see "The API" under Hosting). The decisions:

- **City radius 25 km** (was 10). Places keep 10 km; districts keep their boundary.
- **Rivers and motorways are named on the game map**, in Urdu, on by default, with a "names" switch. Motorways read "ایم 2" (Western digits).
- **Exploration mode:** a separate screen where the map shows names and each place opens a card with facts, a description collected from Wikipedia at build time (Urdu article, or the English one machine translated and marked unverified), and nearby places.
- **Search in exploration mode:** the player types English or Urdu and finds any entry of the dataset; results are shown in Urdu only. Matching is loose (spelling variants, doubled letters, Urdu letter forms). It is one pure module in `libs/data`, built and tried in the map lab first, then used by the game.
- **Percentiles, not leaderboards:** a finished game sends its score and game type; the player is told what share of recorded games scored lower. Counted separately per game type: `all-5`, `all-10`, `all-20` and `{region}-{count}`. The score itself always shows as it does now; the percentile is added under it once 5 games of that type are recorded. Only a count per score is stored.
- **A small API:** one Cloudflare Worker (`apps/api`) with one D1 database at `geo-api.logfn.io`. Every API request is rate limited to 10 per 10 seconds per address. Refusals are returned as codes and worded in Urdu by the game. There is no form and so no Turnstile.
- **Share previews come from the Worker.** The 2,121 static share pages are gone (removed from the build and from storage with `prod-0.3`); every other static asset stays, the preview images included. Share links stay on `geo.logfn.io`: Front Door forwards `/s/*` to the Worker.
- **English names are in the location data for search only** and are never shown.
- **Not in this revision:** public lists (dropped on 2026-12-20: more complexity than they return), photo challenges, difficulty levels, live news, an events feed.
- **The game must keep working when the API is unreachable.**

## Revision 2 (built 2026-12-24, not yet released)

Three features to bring players back and make sharing a challenge. The brief is `revisions/revision-2.md`.

- **Daily challenge.** One game of 5 questions a day, the same for everyone, all of Pakistan. The day changes at midnight Pakistan time (UTC+5, fixed). One scored attempt per device; the answers are saved as they are confirmed, so a reload resumes. The result is shared as five coloured squares that never name a place, with a streak.
- **"Beat my score".** Every standard game has a seed. Its share link carries the seed and the score, and opens the same questions in the same order for the friend, who is shown both scores at the end.
- **Photos and photo-only games.** `npm run data:photos` downloads the Commons photos at build time. The standard game shows the photo above the name. A photo-only game (no name) is offered only once at least 60 photos are approved for it. After the first review (2026-12-24) 229 are, so the switch is shown.
- **No change to the database or to Cloudflare.** The Worker gains two page routes (`/s/c/...`, `/s/d/...`) and accepts `daily-{date}`, `photo-5` and `photo-10` game types. The table, rate limit, CORS, codes and cache headers are as before, and Front Door's `/s/*` route already covers the new pages.
- **Deploy the Worker before the game** whenever game links depend on a new `/s/` page. The same `prod-*` tag deploys both; check that the API workflow finished.
- **Not in this revision, recorded for later:** pass-the-phone games (several players on one device) and journeys (a set of questions along a route). Also out: player photos, accounts, named leaderboards, difficulty levels.

### Seeds, data version and links

- `libs/geo-core/src/seed.ts` has the seeded random source (mulberry32), the FNV-1a hash, and the seed as text (an unsigned 32-bit number in base 36). The file imports nothing, because `build-locations.mjs` loads it directly.
- **`dataVersion`** is 6 base-36 characters hashed over each entry's id, category, tier, province, pair key and photo-only approval, in file order. `npm run data:locations` writes it to `libs/data/src/generated/data-version.json` and `apps/api/src/generated/data-version.json`. It changes whenever a question could change, and a challenge link made with another version cannot be replayed. The game compares a link against the version it computes from the list it actually loaded.
- **`GameMode`** (`libs/geo-core/src/mode.ts`) describes a game: `kind` (standard, daily), `prompt` (name, photo), `seed`, `count`, `region`, `challenge` and `gameType`. `selectGame` turns a spec and a seed into questions; the same list and seed always give the same game.
- **Links are fragments**, so every game URL is still the site root: `#d` opens the daily challenge and `#c/{v}/{n|p}/{region}/{count}/{seed}/{score}` opens a challenge. `parseFragment` is the one parser; `App.tsx` reads the fragment once and clears it with `history.replaceState`. A link that does not parse is ignored.

### Daily challenge

- The rules are `DAILY` in `libs/geo-core/src/config.ts`: 5 questions, 2 cities, 2 places, 1 district, at most 2 per province, no expert (tier 4) question, no entry repeated within 30 days, epoch `2026-12-01`.
- `pakistanDate` is the one function that turns a moment into the game's date. `selectDaily(all, date)` draws every day from the epoch in order, so the 30-day rule is the same for every player; the draw is cached per list.
- **The tier quota bends to the 30-day rule.** The brief asked for 2 easy, 2 medium and 1 hard question a day, but the list has only 40 tier-1 entries, and 30 days need 60. The no-repeat rule wins: tiers are paced to what each can supply (`tierSlots`), so most days have 1 easy question, some 2, and about one day in twenty has none. Adding well-known entries, or shortening `noRepeatDays`, moves it back towards 2.
- **Squares:** `DAILY_BANDS` (🟩 90 to 100, 🟨 60 to 89, 🟧 30 to 59, 🟥 0 to 29), one per question. In the game they are coloured boxes with question 1 on the right; in the share text they are emoji after a right-to-left mark.
- **Saved on the device** under `pkgeo:daily`: the streak, the last 30 results, and today's run (place ids, answers, whether it is finished, the percentile). A finished day cannot be played again; the home card shows the result and a countdown.
- **Reported once**, on first completion, as `daily-{YYYY-MM-DD}`. The Worker accepts that type only for today and yesterday in Pakistan time (`isOpenDailyType`), by rule, so there is no list to regenerate. The line reads "آج آپ کا اسکور N% کھلاڑیوں سے بہتر ہے".
- The share link is `https://geo.logfn.io/#d`; Facebook and LinkedIn get `/s/d/{YYYY-MM-DD}/{score}/`, which the Worker serves only for dates from the epoch to today.

### Storage on the device

`apps/game/src/storage.ts` is the only file that touches `localStorage`. Keys start with `pkgeo:`, every value carries a version, every read is validated and every call is wrapped, so private browsing or a full disk leaves the game working with nothing saved. Keys today: `pkgeo:daily` and `pkgeo:settings` (the last prompt, count and region). Nothing saved here is sent anywhere.

## What this is

A free, ad-free browser game that teaches the geography of Pakistan. The game names a city or a well-known place (with a photo when one exists) and the player taps where it is on an unlabelled map of Pakistan. The score depends on how many kilometres the tap is from the real location.

- **Name:** سفرِ پاکستان. This is the page title, the installed-app name and the name used in share messages. Project and package names in the code stay in English.
- **URL:** `https://geo.logfn.io`, served from the site root.

It is a hobby project. Keep everything simple and static.

## Hard rules

1. **The game is a static site, with one small API beside it (Revision 1).** The API is a single Cloudflare Worker with one database, used only for score percentiles and share previews. No analytics service, no sign-in, no adverts, no leaderboard of names, and nothing stored about a player on any server. The game must play from start to finish without the API. From Revision 2 the game keeps the player's daily results, streak and last settings in the browser's own storage on the device; that never leaves the device.
2. **Urdu only in the product.** Every string the player can see is Urdu: interface, place names, neighbouring-country labels, share messages, share pages, credits. Code, comments, commit messages and these docs stay in English. **One exception:** on the credits screen, proper names that have no Urdu form (library names, author names, licence identifiers such as `CC BY-SA 4.0`) stay in Latin script. The headings and sentences around them are Urdu.
3. **The game map shows no names of anything a question can ask about.** While guessing, the only labels are the four neighbouring countries, in Urdu (ایران، افغانستان، چین، بھارت), and the names of rivers and motorways, which are reference lines and never answers. City, district, peak and range names appear only in exploration mode (Revision 1), never on the play screen. Province lines are drawn, but provinces are not labelled. **The player can switch map layers on and off** from a panel in the game: province lines, district lines, elevation, rivers, lakes, roads, and the river and motorway names (`PLAYER_LAYERS` in `apps/game/src/config.ts`). District lines start switched off, because they crowd the map and make a district question easier; everything else starts on. Place names are never offered as a layer: the names switch is the map's `labels` layer, and the game only ever passes it river and motorway names.
4. **The map is pure vector. No raster images, no satellite imagery.** It shows the national border, province lines, rivers, lakes, roads, and mountains as vector elevation bands (tinted polygons). There is no relief image.
5. **Nothing is drawn outside Pakistan's border** except the neighbour labels. Outside the border is a flat colour. Taps outside the border are ignored.
6. **The border follows the official Survey of Pakistan map** (the broader depiction, including all of Jammu and Kashmir, Junagadh and Sir Creek). Playable locations only exist in territory Pakistan administers.
7. **Pakistan always stays in the viewport.** Panning is clamped to the country. Zoom is limited at both ends (see "Zoom limits"). A reset control always returns to the full view.
8. **All map data loads once when the canvas loads**, behind a progress indicator. Photos are the only images in the product and the only exception: they load on demand, one per question.
9. **Everything is self-hosted.** Photos, fonts and map data are served from the site. No third-party runtime requests. (From Revision 1 the game calls its own API at `geo-api.logfn.io`; that is the project's own service, not a third party.)
10. **React never renders the map.** The map is one 2D canvas driven by plain TypeScript in its own library, with no React import. React apps mount it and own everything else (menus, question card, results).

## Version 1 scope

- **Asked:** cities, places and districts. Nothing else. Version 1 uses the **full candidate list: 276 cities, 227 places and 156 districts, 659 entries**, less any further row a reviewer drops.
- **Not asked in v1:** rivers, roads, provinces, and towns below 50,000 other than the hand-picked extras. Rivers, roads and province lines are still drawn on the map as reference.
- **Version 2:** a larger list (smaller census towns, district headquarters, more places) as extra difficulty levels. Rivers and roads may return with their own scoring rules.

## Game rules

- A game is **10 questions by default**. The player can change the count (5, 10 or 20).
- **Three kinds of game (Revision 2):** the standard game described here; the daily challenge (5 questions, all of Pakistan, the same for everyone, once a day); and the photo-only game (5 or 10 questions, all of Pakistan, a photo and no name), offered only when enough photos are approved. Scoring is the same in all three.
- A game covers **all of Pakistan by default**. The player can restrict it to one region to improve there: Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, Gilgit-Baltistan or Azad Jammu and Kashmir. Islamabad Capital Territory is not offered on its own; its entries count as Punjab for this purpose only.
- **Numbers use Western digits** (1, 2, 3) everywhere, inside Urdu text.
- Each question shows the Urdu name and, if available, a photo above it; tapping the photo enlarges it. The photo's alt text is the place name. In a photo-only game there is no name, and the alt text does not name the place.
- **Answering takes two steps.** A tap places a movable pin; a confirm button submits it. Double-tap zoom is disabled so it cannot collide with placing the pin.
- After each answer, show the real location, the line between tap and answer, and the kilometres off.
- The score is calculated **at the end of the game**.
- No account is needed. Nothing is sent anywhere (from Revision 1: a finished game sends its score and game type, and nothing else, to count percentiles).
- **Home screen order (Revision 2):** the daily challenge card, the standard game with its settings (photo or name, count, region), exploration, then invite and credits.

### Categories

| Category | Contains |
|---|---|
| `city` | Cities (Wikidata type "city") |
| `place` | Heritage sites, monuments, forts, mosques, archaeological sites, mountains and passes, lakes, dams, national parks |
| `district` | Districts of the four provinces, Gilgit-Baltistan and Azad Kashmir. Always named with the word ضلع (ضلع کوئٹہ), so a district is never mistaken for the city it is named after |

Cities and places use the circle rule below. Districts are areas and use their real boundary.

### Scoring

Every location is a **circle**: a centre point and a radius. Distance is the great-circle distance in kilometres from the tap to the circle: **0 km inside, otherwise to the edge.** There are no city polygons; they are too costly to source and a circle is good enough for a game.

**Districts are the exception: a district is scored against its boundary polygon**, 0 km inside and otherwise the distance to the nearest edge. The polygons are the `districts` object in the map file, matched to the location list by `pcode`. Points and the hint work the same way as for circles.

| Circle | Used for |
|---|---|
| Radius from 2023 census population | Cities |
| 10 km | Places (default) |
| Larger radius set per entry | Large places: national parks, big lakes and reservoirs, deserts |

- **Minimum radius:** 25 km for a city and 10 km for a place. Players found cities harder to hit than districts at 10 km, so Revision 1 raised them.
- **City radius:** `radius_km = clamp(25, 40, sqrt(population / (10000 * PI)))`, using the 2023 census population and assuming about 10,000 people per square kilometre. With 2023 figures every city computes below 25 km (Karachi, the largest, 24.5), so every city is 25 km today. The constants are `CITY_MIN_RADIUS_KM`, `CITY_MAX_RADIUS_KM` and `CITY_DENSITY_PER_KM2` in `tools/pipeline/build-candidates.mjs`.
- **Overlap is fine.** Circles of different locations may overlap; only the asked location is scored.
- **Points per question:** 100 inside the circle, then halving every 75 km, and 0 beyond 500 km.
  `points = d === 0 ? 100 : d > 500 ? 0 : round(100 * 0.5 ** (d / 75))`
  where `d` is the distance to the circle.
- **Hint:** an optional hint button reveals the province name. A question answered with the hint is capped at 70 points. The hint is not offered in a single-region game, where it would say nothing new.
- **Score:** `round(sum(points) / questions)`, a whole number from 0 to 100. There is no separate accuracy figure; score is the only result.
- All of these constants live in one config module so they can be tuned. Every scoring rule needs a Vitest test.

### Question selection

Selection is by quota, not by raw frequency, so the skew in the data does not decide the game. The quotas are a table in config, one row per game length, so each length can be tuned on its own:

| Questions | Cities | Places | Districts | Easy | Medium | Hard | Expert | Max per province |
|---|---|---|---|---|---|---|---|---|
| 5 | 3 | 1 | 1 | 2 | 2 | 1 | 0 | 2 |
| 10 | 5 | 3 | 2 | 4 | 3 | 2 | 1 | 4 |
| 20 | 10 | 6 | 4 | 8 | 6 | 4 | 2 | 8 |

The rules behind the table:

| Axis | Rule |
|---|---|
| Category | Half cities, 30% places, 20% districts. If a category runs out (a single-region game), its slots go to the other categories |
| Tier | 40% easy, 30% medium, 20% hard, 10% expert; a 5-question game has no expert question. If a tier runs out, its slots go to the nearest tier |
| Province | Inside each category-and-tier slot, weight each candidate by `1 / sqrt(n)` where `n` is the number of candidates from its province; capped per game as in the table |

- No repeats inside a game. A district and the city it is named after are never both asked in one game.
- Tiers are derived by script and can be overridden per entry in the YAML. A city's tier is the better of its population tier (1 million, 300,000 and 100,000 as the cut-offs) and its Wikipedia-edition tier (60, 35 and 20). A place's tier uses editions only (50, 30 and 18).
- **Duplicate names:** if two entries share an Urdu name, the province is always shown under the name for both, at no cost. Where both are in the same province, the smaller one keeps its district in its name instead: Sahiwal in Sargodha District is ساہیوال، سرگودھا. Such names are listed in `libs/data/sources/name-qualifiers-kept.csv` so the script does not flag them for trimming.
- **Single-region games:** the pool is that region's entries and the province rule is dropped. A question count is only offered if the region has at least twice that many entries. If a category or a tier runs out, its remaining slots go to the nearest tier.
- The map opens fitted to the chosen region; panning and zooming still cover the whole country.
- The quotas and weights live in the same config module as the scoring constants.

### Zoom limits

Both limits are defined by what is visible on the ground, not by a fixed multiplier, so they behave the same on a phone and a desktop. They are recomputed when the viewport changes size.

- **Minimum zoom:** the entire official outline, including the detached Junagadh area, fits in the viewport with a small margin. The player cannot zoom out further.
- **Maximum zoom:** the shorter side of the viewport never shows less than `MIN_VISIBLE_SPAN_KM` of ground. The starting value is 50 km (about 30x on a phone), to be confirmed on a real phone. At that level a 10 km target fills a large part of the screen; zooming further adds nothing because the map data is simplified.

### Sharing

At the end of a game the player can share to WhatsApp, Facebook or LinkedIn. The Urdu message must state the score and the number of questions answered, and the region if the game was restricted to one.

- **Every standard share is a challenge (Revision 2).** The message says "یہی سوالات آزمائیں" and its link is the game link `https://geo.logfn.io/#c/{v}/{prompt}/{region}/{count}/{seed}/{score}`, which opens the same questions. WhatsApp and the system share sheet send the message with the game link; "copy" copies the game link; Facebook and LinkedIn get the Worker's preview page `/s/c/{v}/{prompt}/{region}/{count}/{seed}/{score}/`, whose button opens the game link. A friend who opens the link sees a card with the score to beat before anything starts; if the data has changed since, one Urdu sentence says so and offers a fresh game with the same settings. The results then show both scores and who won, or a draw. The friend's game is reported under its ordinary game type. The old `/s/{region}/{count}/{score}/` pages still answer, for links already posted.
- **The daily result** is shared as its own message: the name and date, the score with five squares, the streak, and `https://geo.logfn.io/#d`. It never names a place. Its preview page is `/s/d/{date}/{score}/`.
- **WhatsApp:** pre-filled text via a `wa.me` link, which opens the app on a phone and offers the desktop app (falling back to WhatsApp Web) on a computer.
- **Facebook and LinkedIn:** they only accept a URL and build the post from that page's preview. The API Worker writes one share page per score (0 to 100), for each question count, for all of Pakistan and for each of the six regions, at `https://geo.logfn.io/s/{region}/{count}/{score}/`, where `{region}` is `all` or a region slug. Each page has its own Urdu preview title and description. Preview images are static files, per score only (101 images, shared by every region and count); the region and count appear in the text. Preview image URLs must be absolute. A visitor who opens a share page is offered the game.
- **Phones:** also offer the native share sheet (Web Share API) with the text and a score-card image. Render the image to a canvas as soon as the results screen appears (after the font has loaded), so it is ready before the player taps share. Fall back to text only where file sharing is unsupported.
- Example message: `میں نے سفرِ پاکستان میں 10 سوالات میں 100 میں سے 82 اسکور حاصل کیا۔ https://geo.logfn.io/s/all/10/82/`
- Example for one region: `میں نے سفرِ پاکستان میں پنجاب کے 10 سوالات میں 100 میں سے 82 اسکور حاصل کیا۔`
- The message ends with a challenge line, کیا آپ اس سے بہتر کر سکتے ہیں؟, and the link. The wording and the preview page itself live in `libs/share/src/index.ts`, which the game, the API Worker and the share-page script all use, so they cannot drift apart. Once a percentile is known the message also says "میرا اسکور N% کھلاڑیوں سے بہتر ہے۔".
- **Sharing is prominent**: the results screen leads with the score card and the three share buttons, then the system share sheet, copy link and save image. The home screen has the same buttons to invite friends to the game itself.
- `tools/pipeline/build-share-pages.mjs` writes the preview images (101 scores plus one for the home page), the icons and the share pages' font files into the built game. It writes no pages. Images are drawn with `@resvg/resvg-js`, with the Urdu font converted from WOFF2 by `wawoff2`.

## Workspace

The repository is an **Nx workspace**. Each concern is its own project so the map can be improved independently of the game.

```
apps/
  map-lab/      React app that renders only the map; used to iterate on rendering
  game/         the actual game (React, Urdu, RTL)
  api/          the Cloudflare Worker: score percentiles and share previews
libs/
  map/          canvas renderer, projection, pan and zoom; plain TypeScript, no React
  data/         map geometry and the curated location list, plus typed loaders
  geo-core/     distance and scoring functions, and question selection; pure TypeScript
  share/        the share messages and the preview page; one self-contained TypeScript file
tools/
  pipeline/     Node and shell scripts that build map data, photos and share pages
```

| Project | May depend on | Must not import |
|---|---|---|
| `libs/geo-core` | nothing | React, DOM, `libs/map` |
| `libs/data` | nothing | React, `libs/map` |
| `libs/map` | `d3-geo`, `d3-zoom`, types from `libs/data` | React, game logic |
| `apps/map-lab` | `libs/map`, `libs/data` | `libs/geo-core` scoring, game UI |
| `libs/share` | types from `libs/geo-core` | React, DOM, anything that survives type-stripping (Node build scripts load the file directly) |
| `apps/game` | all four libraries | — |
| `apps/api` | `libs/geo-core`, `libs/share` | React, `libs/map`, `libs/data` |

Projects carry tags for these boundaries. The Nx module-boundary lint rule is not set up yet; until it is, keep to the table by hand.

Commands:

| Command | What it does |
|---|---|
| `npm run map-lab` | Serves the map lab at `http://localhost:4200` |
| `npm run game` | Serves the game at `http://localhost:4201` |
| `npm run api` | Runs the Worker at `http://localhost:8787` with a local D1 database; the game's dev server calls it |
| `npm run build` | Builds the game into `dist/apps/game`: credits list, the app, then the share preview images and icons |
| `npm run typecheck` / `npm test` | Type-checks and tests every project |
| `npm run data:candidates` | Rebuilds the candidate lists |
| `npm run data:elevation` | Downloads elevation tiles (once) and builds the raw band polygons; run before `data:map` |
| `npm run data:map` | Rebuilds `libs/data/assets/map/pakistan.topo.json` |
| `npm run data:cities` | Rebuilds the city, district, mountain and mountain range lists the map lab labels |
| `npm run data:lines` | Checks the river and motorway label points against the drawn lines and writes `libs/data/assets/map/line-names.json` |
| `npm run data:locations` | Compiles the candidate lists into `libs/data/assets/locations/locations.json`, the list the game loads |
| `npm run data:credits` | Rebuilds the list of runtime libraries and licences, and the photo credits, for the credits screen |
| `npm run data:photos` | Downloads the place photos from Wikimedia Commons (cached; about 10 minutes the first time), writes the WebP files, the report and the review file, then rebuilds the location list and credits |
| `npm run data:explore:fetch` | Downloads each entry's Urdu and English Wikipedia article into `libs/data/raw/wikipedia/` (cached; about 20 minutes the first time) |
| `npm run data:explore:plan` | Chooses the article each entry uses and writes the English texts still waiting for translation to `libs/data/candidates/explore-translate-todo/` |
| `npm run data:explore` | Checks the translations and writes one card per entry to `libs/data/assets/explore/`, plus `libs/data/candidates/explore-report.csv` |

Workspace notes:

- Libraries are consumed as TypeScript source through the `@pkgeo/data`, `@pkgeo/map` and `@pkgeo/geo-core` path aliases (`tsconfig.base.json`, mirrored in each app's Vite `resolve.alias`). They are not built separately.
- `typecheck` and `test` are explicit targets in each `project.json`.

### Game app

`apps/game` is a small React app with six screens: home (daily challenge, standard game settings, explore, invite), a friend's challenge card, play, results, exploration and credits. There is no router; every game URL is the site root.

- `App.tsx` loads the map file and the location list once, behind a progress bar, and owns the screen state.
- `Play.tsx` mounts the map from `libs/map` and never draws on it. It uses three things the map library offers for the game: `onTap` (a tap that was not a pan or pinch), `setMarks` (the pin, and after an answer the real circle or district outline with a line between them) and `focus` (fit a region, or the pin and the answer).
- Scoring and selection come from `libs/geo-core`. District polygons are read from the map file in `geometry.ts` and passed to the distance function.
- All player-visible text is in `strings.ts` and `libs/share`. It was written by a model and needs a native reader before release.
- **Icon:** `apps/game/src/assets/icon.svg` (a green pin with a cream outline on a green terrain tile) is the favicon, the mark at the top of the home screen and the mark in the top-right corner of the play screen. `icon-maskable.svg` is the full-bleed version for home-screen icons. The build writes `favicon.ico`, `apple-touch-icon.png` and `share/icon.svg` from them.
- `scorecard.ts` draws the share image on a canvas; it is the only canvas text in the product.
- **River and motorway names.** `libs/data/sources/river-names.csv` and `motorways.csv` hold the Urdu names and hand-placed label points; `tools/pipeline/build-line-names.mjs` refuses a point more than 3 km from a drawn river of that name or a drawn major highway, and a river point less than 15 km from a city or place (the two names would collide). `Play.tsx` passes them to the map as labels (`LINE_NAME_STYLE`, `LINE_NAME_MIN_ZOOM` in the game's config). A name is hidden when its own layer (rivers or roads) is off, and the "names" switch hides them all. The current road data draws only M-2, the Pindi Bhattian to Faisalabad part of M-4, and M-9, so only those are named; the other motorways are listed in the file as not drawn. Motorway names ("ایم 2") are model-written and unverified. If the file fails to load the game plays without names.
- **Exploration mode** (`Explore.tsx`, `explore-labels.ts`, `PlaceCard.tsx`) is the only screen that shows place names. It labels cities, peaks, other places, mountain ranges, rivers and motorways by tier as the player zooms, using the tier tables and `tapTargetAt` that `libs/map/src/place-labels.ts` shares with the map lab; "اضلاع" switches district lines and names on. The search box uses the shared search module and shows Urdu results only. Tapping a name or choosing a result pins the place and opens its card: a dialog on a wide screen and, under 640 px (`PHONE_QUERY`), a panel at the bottom of the map. The panel opens collapsed, showing the name and two facts with no backdrop, so the map stays in use and a tap on another name swaps its content; the map slides the tapped place out from under it (`reveal` in `libs/map`, `PEEK_HEIGHT_PX`). A tap on its header or a drag up expands it to the full card; a drag down collapses it and then closes it. A touch screen sends a click after the tap that opened the card, which is dropped (`GHOST_CLICK_MS`). The card has the facts, the district the place lies in, the description, nearby places within `NEARBY_KM` (for a district, the cities and places inside its boundary) and the source line with the unverified note. A tap within `LINE_TAP_TOLERANCE_PX` of a river or motorway name opens the line's card; otherwise the best-known place in reach wins. River cards (`explore/river-*.json`) carry length, source and mouth from `river-names.csv` and the Urdu Wikipedia text; motorway cards (`explore/motorway-*.json`) carry the two ends and the length from `motorways.csv` and no prose. Those river and motorway facts were entered by hand or by a model and are not checked. Mountain ranges are named but have no card.
- **The API is an extra.** `api.ts` owns every call: one try, a 4-second timeout (`API_TIMEOUT_MS`), any failure returns null. `App.tsx` reports a finished game from the play screen's finish handler (never from an effect, which would report twice in development) and only when the game ran its full length. `percentileOf` in `libs/geo-core` turns the answer into a whole percent, or null below `PERCENTILE_MIN_GAMES` (5). The results screen shows the score at once and adds the percentile line when it arrives. `API_URL` is `http://localhost:8787` in development and `https://geo-api.logfn.io` in a build (`VITE_API_URL` overrides it). The credits screen carries the privacy note.
- The Line of Control is drawn in the game for now; see "Open questions".

### Map lab

`apps/map-lab` renders only the map, with switches for each layer, a zoom and span readout, and the cursor's latitude and longitude. Its own interface is in English because it is a development tool and is never deployed.

- **It shows city and mountain names; the game never does.** Names are passed to the map as labels, which is an option of `libs/map` that `apps/game` must not use for cities (hard rule 3).
- **Names appear by tier as you zoom in.** `TIER_MIN_ZOOM` in `apps/map-lab/src/lab-config.ts` sets the zoom at which each tier starts to appear (tier 1 at 1x, tier 2 at 1.8x, tier 3 at 3.5x, tier 4 at 6x). Where two names would overlap, the better-known city (lower tier, then larger population) keeps its name and the other shows only a dot.
- **Clicking a name opens its exploration card** (`PlaceCard.tsx`): a dialog on a wide screen and a bottom sheet under 640 px, with the facts, the Urdu description, nearby places and the source line. It is the working draft of the game's exploration card, so its text is Urdu. Only names that can appear at the current zoom are clickable, and the better-known place wins where several are in reach. The panel's search box finds any of the 659 entries by English or Urdu name, using the shared search module (see "Search" below): arrow keys and Enter choose a result, `/` jumps to the box, and a chosen place is brought into view, pinned and opened. The cursor becomes a pointer over a clickable name. "Other places" names the forts, mosques, lakes and parks (`PLACE_TIER_MIN_ZOOM`).
- **`#photos` is the photo review page** (`PhotoReview.tsx`, with `photo-review-plugin.ts` in the dev server, which reads and writes only `libs/data/sources/photo-review.csv`). See "Photos".
- **Districts can be switched on**: "District lines" draws the boundaries and "Districts" writes the names (small, grey-brown, lowest priority, from 2x by tier: `DISTRICT_TIER_MIN_ZOOM`). Both start off.
- **Mountains are named too**, with a triangle marker and a brown label. They use `MOUNTAIN_TIER_MIN_ZOOM` (1x, 2.5x, 5x, 8x) and yield to a city of the same tier. There are 61 peaks.
- **Mountain ranges are named as areas.** The 18 ranges in `libs/data/sources/mountain-ranges.csv` are hand-placed: the point is only where the name is written, not a location to score. Their names are larger, green, centred on the point, and have no marker. They appear by tier (`RANGE_TIER_MIN_ZOOM`: 1x, 2x, 4x), yield to a city of the same tier but beat a single peak, and disappear past `RANGE_MAX_ZOOM` (12x), where an area name no longer points at anything. Seven of the Urdu range names are marked `ai` in that file and need review.

### Elevation rendering

Elevation is a hint, not a feature: the player should be able to tell where the high ground is without it competing with rivers and borders.

- Each band is the area at or above its threshold, so bands nest. The renderer paints them lowest first, each in its own shade of green, from light green at 500 m to darker green above 4,500 m. Land below 500 m keeps the plain land colour.
- The shades are `elevationBands` in the map style (`libs/map/src/config.ts`), one per band. Keep them pale: labels, rivers and borders must stay readable on the darkest one. Thresholds are `ELEVATION_THRESHOLDS_M` in `tools/pipeline/build-elevation.mjs`.
- Nested bands overlap, and mapshaper's clean step removes overlaps within a layer, so the pipeline processes each band as its own layer and merges them afterwards.

### Current state of the map data (provisional)

| Layer | Now | Target |
|---|---|---|
| Outline | Union of the UN OCHA units: Pakistan plus all of Jammu and Kashmir. Not yet checked against the Survey of Pakistan map; no Junagadh, no Sir Creek correction; islands under 60 km² dropped | Corrected official outline |
| Province and district lines | UN OCHA districts, simplified to 12% of vertices. Provinces are the districts dissolved, so both sets of lines share the same arcs | Same source, checked against the current district list |
| Line of Control | Drawn dashed, as the line between administered and non-administered units; can be switched off | Decide whether the game shows it |
| Rivers, lakes, roads | Natural Earth 10m (7 rivers, 4 lakes, sparse roads), because `osmium` is not installed | OpenStreetMap extracts |
| Elevation bands | Five nested bands (at or above 500, 1,000, 2,000, 3,000 and 4,500 m) built from open Terrain Tiles at about 1.1 km per pixel, blurred and simplified. Built in Node with `d3-contour`, so GDAL is not needed | Decide whether to keep this source or switch to Copernicus; at this scale the result is the same |

Layout inside `libs/data`:

```
libs/data/
  sources/      small hand-maintained inputs: census populations, extra cities, Urdu names, coordinate fixes, dropped items, kept name qualifiers, district items, mountain ranges (committed)
  candidates/   generated review lists with an issues column (committed)
  locations/    curated YAML, one file per category (source of truth)
  raw/          large downloaded sources (not committed)
  assets/map/   generated TopoJSON layers (one file, every layer)
  assets/locations/  generated city list for the map lab
  assets/img/   place photos (WebP)
  src/          types and loaders
```

Both apps copy `libs/data/assets` into their build output. Share pages are generated into the game app's output under `s/`.

### Build order

0. **Refine the location data** (in progress): candidate lists, issue review, curated YAML.
1. **`libs/map` and `apps/map-lab` come first among the code.** The first thing that runs is an otherwise empty page showing the map. Map work continues there without touching game code.
2. National outline, verified against the Survey of Pakistan map. Everything else is clipped to it.
3. Province lines, then rivers, lakes, roads and elevation bands.
4. `libs/geo-core` with tests.
5. Photos and the compiled location list in `libs/data`.
6. `apps/game`, then share pages.

## Stack

### Runtime (browser)

| Concern | Choice |
|---|---|
| Workspace | Nx |
| Build | Vite |
| Language | TypeScript (strict) |
| Interface | React |
| Map rendering | One 2D canvas; every layer is vector, cached as `Path2D` |
| Projection | `d3-geo`, conic conformal centred on Pakistan; `projection.invert` turns a tap into latitude and longitude |
| Pan and zoom | `d3-zoom` with `scaleExtent` and `translateExtent`, both computed from the zoom limits above |
| Geometry maths | Plain TypeScript: great-circle distance and distance to a circle; point-in-polygon only to reject taps outside the border |
| Offline and install | `vite-plugin-pwa` (precache map data; runtime-cache photos with a size limit) |
| Font | Noto Nastaliq Urdu, self-hosted and subset |
| Tests | Vitest, mainly for scoring and question selection |

Interface notes:

- The document is `lang="ur"` and `dir="rtl"`.
- Urdu text is rendered in normal DOM elements positioned over the canvas, not drawn with canvas text calls. This includes the four neighbour labels. The score-card image for sharing is the one place canvas text is used.
- Handle `devicePixelRatio` on the canvas. Pan and zoom by changing the canvas transform; do not re-project geometry per frame. Keep line widths constant on screen by dividing by the zoom factor.
- The question card needs a state for "no photo" (none exists, or the player is offline).

### Build pipeline (run locally; output is static files)

| Step | Tool |
|---|---|
| Filter OpenStreetMap to major rivers, lakes above a size threshold, motorways and highways | `osmium` |
| Elevation bands: nested polygons at five elevation thresholds | Node with `pngjs`, `d3-array` (blur) and `d3-contour`; no GDAL |
| Clip all vectors to the border, simplify, write TopoJSON at two or three detail levels | `mapshaper` |
| Compile location YAML to JSON, download and resize photos to WebP, generate share preview images, collect library licences | Node scripts with `sharp` |

### Source data

| Layer | Source |
|---|---|
| National outline | Natural Earth Pakistan point-of-view boundary, manually checked and corrected against the Survey of Pakistan map |
| Province lines | UN OCHA administrative boundaries for Pakistan, snapped to the national outline |
| Rivers, lakes, roads | OpenStreetMap extracts (Pakistan, plus India for the claimed areas inside the border) |
| Elevation bands | Terrain Tiles on AWS Open Data (Mapzen; Terrarium encoding), zoom 7. Originally planned as Copernicus 90 m |
| City populations | 2023 census (Pakistan Bureau of Statistics), cities above 50,000, in `libs/data/sources/census-2023-cities.csv` |
| Places and photos | Wikidata and Wikimedia Commons (`pkgeo-wikidata.json`) |

The national outline is the riskiest asset. No open dataset matches the Survey of Pakistan map exactly, so verify it by eye before building other layers on it. District polygons are used at build time only, to assign provinces.

## Location data

### `pkgeo-wikidata.json` (raw pull, 25,353 items)

- `det`: a list with one record per place. Fields: `item` (Wikidata URI), `en`, `ur`, `desc`, `c` (`Point(lon lat)`), `img` (Commons file URL), `pop`, `elev`, `len`, `osm` (relation ID), `cc` (Commons category), `adm` (parent area), `rng` (mountain range), `inc` (inception), `types` (comma-separated type IDs), `her` (heritage status IDs), `sl` (number of Wikipedia editions).
- `enwiki`, `urwiki`: article titles keyed by Wikidata ID.
- `types`: a list of `{t, l}` pairs giving the English label for each type ID.
- `cinfo`: per photo, keyed by file name: `w`, `h`, `mime`, `lic`, `licurl`, `artist`.

The pull has **no geometry**: each item has at most one point, and almost none link to an OpenStreetMap boundary. Its "city" type is unreliable (Karachi and Islamabad are typed "big city"; neighbourhoods and shrines are typed "city"), so it is never used to decide what a city is. Treat the file as read-only input; it is only read at build time, so there is no need to split it.

### Refinement pipeline

The game is only as good as this data, so the list is refined before any game code is written.

1. `tools/pipeline/build-candidates.mjs` reads the pull and the files in `libs/data/sources/`, validates every value, and writes `libs/data/candidates/cities.csv` and `places.csv`.
2. Each row has an `issues` column. A human clears the issues (fixes the source file or decides to drop the row).
3. The script assigns a province to every place by point-in-polygon against the UN OCHA first-level boundaries, and drops places outside administered territory (it prints the dropped names). The OCHA file also contains Indian-administered Jammu and Kashmir and the Siachen Glacier as separate units; points inside those are rejected. A point within 5 km outside a province (peaks and passes on the border) is kept and flagged `on-border`. For cities the census province is kept and compared with the boundaries; a disagreement is flagged `province-mismatch` and usually means the Wikidata coordinate is wrong.
4. Cleared rows move into the curated YAML, which is what the game is built from.

Inclusion rules for v1:

| Category | Rule | Current count |
|---|---|---|
| `city` | Listed in the 2023 census with a population above 50,000 (`census-2023-cities.csv`, 235 rows), **or** listed by hand in `extra-cities.csv` as well known but outside that list (43 rows: Gilgit-Baltistan and Azad Kashmir towns, hill stations, border and coastal towns, and the Balochistan district headquarters the census cut-off leaves out) | 276 after review drops, all in v1 |
| `district` | Every district in the UN OCHA boundary file that lies in administered territory and has a Wikidata district item (`district-wikidata.csv`). Left out: the six districts of Karachi, which are parts of one city, and Islamabad, which is already a city | 156, all in v1 |
| `place` | Has a heritage flag (`her`), **or** is a mountain, pass, glacier, valley, lake, dam, park, desert, island, fort, mosque, shrine, archaeological site or monument with at least 10 Wikipedia editions | 227, all in v1 |

- **Districts.** The script writes `libs/data/candidates/districts.csv` from `pak_admin3.geojson` (unzip it from the same download into `libs/data/raw/ocha/`). `libs/data/sources/district-wikidata.csv` ties each boundary district to its Wikidata item, which supplies the Urdu name; 26 were matched by hand because the spellings differ and carry a note. A district's tier is that of the city it is named after, otherwise 3 or 4 by Wikipedia editions. The `label_lat`/`label_lon` point is only where the name is written. Districts are created and split often: check the list against the current official one before release.
- **Balochistan** had 23 cities because most of its district headquarters are below 50,000. Fifteen headquarters and four other well-known towns (Bela, Gadani, Mach, Nok Kundi) were added as extras, giving 42. Four headquarters are not in the Wikidata pull and are still missing: Duki, Killa Abdullah, Kohlu and Sherani.
- The boundary file is not committed. Download `pak_admin_boundaries.geojson.zip` from the "Pakistan - Subnational Administrative Boundaries" dataset on the Humanitarian Data Exchange (`data.humdata.org/dataset/cod-ab-pak`, licence CC BY-IGO) and unzip `pak_admin1.geojson` into `libs/data/raw/ocha/`. Without it the script warns, uses a bounding box and leaves the province of places blank. In this dataset level 2 is divisions and level 3 is districts.
- A reviewer removes an entry by adding its Wikidata ID and a reason to `libs/data/sources/dropped.csv`; the script then leaves it out of both lists. The census file itself stays faithful to its source. Dropped so far: Gujranwala Cantonment and Taxila Cantonment, whose circles overlap their parent cities. Wah Cantonment is a city in its own right and stays.
- Wrong or missing Wikidata coordinates are corrected in `libs/data/sources/coordinate-fixes.csv` (`wikidata`, `lat`, `lon`, `reason`), which the script applies to cities and places alike. Never edit coordinates in the generated candidate files.
- Each census row is tied to a Wikidata item by ID, which supplies the coordinates, Urdu name and photo. The census supplies the population and province.
- The census has no city figures for Gilgit-Baltistan and only two cities for Azad Kashmir, which is why the extras file exists. Extras have no census population and get the 25 km minimum city radius.
- **Version 1 uses all four tiers** for both cities and places. Tier 4 cities are the 95 census towns of 50,000 to 100,000 that are not otherwise well known. Hand-picked extras are never lower than tier 3. The `release` column in `cities.csv` exists so tiers can be held back later (`V1_MAX_CITY_TIER` in the script).
- **Clusters are kept, not merged.** A place within 10 km of a better-known place is flagged in the `near_better_known` column (87 rows: the Lahore monuments, the Gasherbrum peaks, the Taxila sites). All of them are questions in v1; their circles overlap, which is fine because only the asked location is scored. A reviewer may still drop a row that is not worth asking (a wetland-register entry, a museum inside a famous site).
- Places that fall inside a city's circle are flagged with `inside_city` so a reviewer can decide whether they add anything.
- Known issue codes: `urdu-name-ai-unverified`, `urdu-name-missing`, `urdu-name-not-urdu`, `urdu-name-has-qualifier` (a label such as "حب، بلوچستان" that needs trimming), `duplicate-urdu-name`, `no-photo`, `photo-not-a-photograph-format`, `photo-licence-gfdl`, `no-coordinates`, `no-wikidata-item`, `no-census-population`, `province-mismatch`, `on-border`, `coordinates-outside-administered-territory`, and `source:` notes on census rows whose Wikidata item is the wrong kind of thing.

### Curated list (source of truth: YAML, compiled to JSON at build time)

Schema for one entry:

```yaml
- id: city-multan              # stable slug, ASCII
  category: city               # city | place | district (a district has `pcode` and `area_km2` instead of `radius_km`)
  kind: city                   # city | district | mountain | pass | glacier | valley | lake | dam | park | desert | island | fort | mosque | shrine | archaeological | monument | heritage
  name_ur: ملتان
  name_ur_source: wikidata     # wikidata | ai
  name_en: Multan              # development reference only; never shown to players
  province: punjab
  lat: 30.1978
  lon: 71.4711
  radius_km: 25                # cities: derived from population_2023, at least 25; places: 10 by default
  population_2023: 2215381     # cities only
  tier: 1                      # 1 (easy) to 4 (expert); derived, can be overridden
  wikidata: Q185453
  image:
    file: city-multan.webp
    license: CC BY-SA 4.0
    author: "..."
    source: "https://commons.wikimedia.org/wiki/File:..."
```

### Exploration text (Revision 1)

`tools/pipeline/build-explore.mjs` collects the description each place shows in exploration mode.

- An entry uses its Urdu Wikipedia article when the usable text (the lead plus sections such as history, geography and economy) is at least 600 characters. Otherwise its English article is translated by a model. Current split: 313 Urdu, 331 translated, 15 with no text.
- Translations live in `libs/data/sources/explore-translations/`, one file per batch, keyed by entry and article revision, so a changed English article is queued again. The prompt is `libs/data/candidates/explore-translate-prompt.md`; `node tools/pipeline/build-explore.mjs verify batch-NNN` checks a batch's shape, script and digits.
- **Every card is unverified** (`source.verified: false`), the Urdu Wikipedia ones included. No person has read them. Never set the flag on a model's behalf.
- `libs/data/sources/explore-rejected.csv` lists entries whose linked article is about something else; they get no text.
- The report flags `thin` (under 600 characters), `numbers-not-in-source`, `name-not-mentioned`, `first-sentence-names-something-else`, `no-text` and `wrong-article`.
- Facts on a card (population, area, elevation, founding year) come from the census and Wikidata, never from the prose.
- Wikipedia throttles clients that do not identify themselves, so the script's User-Agent names this public repository.
- `nameEn` in `locations.json` exists for search only and is never rendered.

### Search (Revision 1; in the map lab and the game's exploration mode)

`libs/data/src/search.ts` is the one search over the location list, for the map lab now and the game's exploration mode later. It is pure TypeScript with no DOM.

- `buildSearchIndex(locations)` once, then `searchLocations(index, query)`: at most `SEARCH_MAX_RESULTS` (8) matches, from `SEARCH_MIN_CHARS` (2) typed characters.
- Urdu text is matched against Urdu names, anything else against English names.
- **English:** case, accents, spaces, hyphens, apostrophes and doubled letters are ignored. A query may be the starts of consecutive words ("dg khan"). The last resort ignores vowels and h and levels q/k, w/v, y/i and ph/f ("faislabad", "moenjodaro").
- **Urdu:** diacritics and joiners are stripped; Arabic forms of ی and ک, every form of ہ, and alif with madda or hamza are levelled. The word ضلع is ignored when matching, and typing it limits the results to districts.
- **Order:** exact name, start of the name, start of a later word, word starts, inside the name, vowel-less. Within each: lower tier, then city, district, place, then the dataset's order.
- The tests run against the real `locations.json` and require every entry to be found by its own English and Urdu name.
- The game must show Urdu results only; the lab shows the English name and tier beside them because it is a development tool.

### Urdu names

- Use the Wikidata Urdu label when it exists. Of the current candidates, 12 cities and 38 places have none, and 19 labels carry a qualifier that must be trimmed.
- Where it is missing or carries a qualifier, the script lists the row in `libs/data/candidates/urdu-names-todo.yaml`. That file is translated by a model and the results are stored in `libs/data/sources/urdu-names.csv` (`wikidata`, `name_ur`, `confidence`, `verified`). The same file is used to correct a wrong Wikidata label (Wikidata had Abbottabad labelled as مانسہرہ).
- Names from that file get `name_ur_source: ai` and the issue `urdu-name-ai-unverified` until a person sets `verified` to `yes`. Place-name transliteration is error-prone; never set that flag on a model's behalf.
- Wikidata labels can be wrong too. Every v1 name is read by a person before release.

### Photos

- `npm run data:photos` (`tools/pipeline/build-photos.mjs`) downloads from Wikimedia Commons at build time, one file at a time with a pause between requests and a User-Agent naming this public repository. Originals are cached in `libs/data/raw/commons/` (not committed), so a second run downloads nothing. Each becomes `libs/data/assets/img/{id}.webp`, longest side 960 px. The script then rebuilds the location list and the credits.
- **The set must stay under 40 MB** (`MAX_TOTAL_BYTES`); the script stops with a message if it does not.
- `libs/data/candidates/photos-report.csv` records, per entry, whether a photo was kept and why not, with its file, licence, author and source.
- **Review:** `libs/data/sources/photo-review.csv` has one row per photo: `id`, `file`, `use`, `photo_mode`, `note`. `use` = `no` hides the photo everywhere. `photo_mode` = `yes` allows it in photo-only games. **Only a person sets these two columns**; a script or a model never does on its own. The first review, on 2026-12-24, was done by a model at the owner's explicit request: 32 photos that show the place's name (a name board, lettering, a watermark, or labels written on the picture) are `no` for both, the other 350 are `yes` for both, and every row the model has a remark on says so in `note`. The owner can overturn any row on the review page. An empty `use` shows the photo beside its name; an empty `photo_mode` keeps it out of photo-only games. The map lab has a page for filling the file: `http://localhost:4200/#photos`. Run `npm run data:locations` afterwards.
- **Photo-only games** draw from approved photos of places and of cities in tiers 1 and 2, never districts (`photoPool`, `PHOTO_QUOTAS`, `PHOTO_MAX_CITY_TIER`). They are offered only when the pool has at least `PHOTO_MODE_MIN_POOL` (60) entries; the game types `photo-5` and `photo-10` are added to the API's list at the same moment. A photo that fails to load is replaced by the next seeded question and is not scored.
- The game loads one per question.
- Exclude maps, logos, flags, signboards and anything else that gives the answer away or is not a photo of the place. The script already drops SVG, PNG, GIF and TIFF files (almost always maps or logos) and GFDL-only photos (the licence requires reproducing its full text).
- Keep licence and author for every photo.

## Credits and attribution

A credits screen is mandatory. Headings and sentences are Urdu; proper names follow the exception in hard rule 2. It has three sections:

1. **Photos:** author, licence and source for every photo the game shows, generated from `photos-report.csv` into `apps/game/src/generated/photo-credits.json` by `npm run data:credits`. The build fails if a shown photo has no licence or source.
2. **Data:** OpenStreetMap contributors (ODbL), Wikidata, Natural Earth, the Terrain Tiles elevation sources (check its attribution list before release), UN OCHA boundaries.
3. **Libraries:** every runtime library with its licence, generated at build time from the installed packages so it cannot go stale.

## Hosting

- Served at `https://geo.logfn.io` by the existing Azure Front Door profile and the existing storage account that already host the logfn.io team website. Nothing runs in Dokploy.
- A storage account has a single `$web` container, so the game lives in a subfolder of it: `$web/geo/`. The team website's files in the same container must never be touched.
- Use the static website endpoint, not the plain blob endpoint, so folder paths resolve to `index.html` (the share pages depend on this).
- Front Door: add `geo.logfn.io` as a custom domain with its own route, origin path `/geo`, and the origin host header set to the storage web endpoint. The browser sees the game at the domain root, so all asset and share URLs are root-relative.
- The static website's 404 document is shared with the team website. Do not rely on it; every game URL must resolve to a real file.
- Pre-compress map data at build time and upload with the correct `Content-Encoding`, because Front Door only compresses certain types and sizes.
- Hashed asset file names with long cache lifetimes; short lifetime for `index.html` and the service worker.
- **Deploy:** `.github/workflows/deploy-game.yml` builds on every pull request and every push to `main`, and deploys only when a tag named `prod-*` is pushed (for example `prod-2026-12-20`), once the setup in `deploy/azure-setup.md` is done. The same tag deploys the API when that is switched on. The `production` environment must allow `prod-*` tags. It gzips the map data and location lists itself and uploads them with `Content-Encoding: gzip`.
- **This repository is public and the team website's is private.** Never commit the real names or IDs of the Azure resources: they are secrets of the GitHub `production` environment, and the docs use placeholders.
- The team website's own deploy deletes files it does not know; it must exclude `geo/` (see the setup guide, step 1).
- Deploys are scoped to the `geo/` prefix. Any step that deletes stale files must be limited to that prefix. Only `apps/game` is deployed; `apps/map-lab` is a development tool.

### The API (Revision 1)

- One Cloudflare Worker with a D1 database, at `geo-api.logfn.io`, deployed by its own GitHub workflow on a `prod-*` tag (`.github/workflows/deploy-api.yml`, switched on by the `DEPLOY_API_ENABLED` variable). Setup: `deploy/cloudflare-setup.md`. First deployed with `prod-0.2` on 2026-12-20.
- `apps/api/src/index.ts` is the whole Worker: `POST /api/scores` (answers `{ games, lower }`), `GET /api/health`, and the preview pages at `/s/{region}/{count}/{score}/`, `/s/c/{v}/{prompt}/{region}/{count}/{seed}/{score}/` and `/s/d/{date}/{score}/` (Revision 2); any other path gets a 404 page with a play link. Refusals are the codes `invalid`, `busy` and `not-found`. One table, `score_counts` (`apps/api/migrations/`).
- The accepted game types are `apps/api/src/generated/game-types.json`, written by `npm run data:locations`; a test holds the list equal to what the home screen offers. `daily-{date}` is accepted by rule, for today and yesterday in Pakistan time, so the table grows by at most 101 rows a day.
- **A challenge page is a different URL for every seed**, so Front Door's cache helps only when the same link is fetched again. Each new shared link costs the Worker a few requests (one per crawler and Front Door location that fetches it). At the Workers Free allowance of 100,000 requests a day that is room for well over 10,000 newly shared links a day beside the score reports; see `deploy/cloudflare-setup.md`.
- Tests run the bundled Worker in Miniflare with a real D1 database and the real rate-limit binding. The Workers Vitest pool is not used because it does not support Vitest 5 yet.
- **There are no static share pages.** Front Door serves `/s/*` from the Worker. The `prod-0.3` release deleted the old copies from storage, and the page loop and its `SHARE_PAGES` switch were then removed from the build. If the Worker is down, share links fail; the game does not.
- Wrangler's telemetry is off (`send_metrics = false`, and `WRANGLER_SEND_METRICS` in the workflow).
- The browser calls `https://geo-api.logfn.io/api/*` directly. Front Door forwards `/s/*` on `geo.logfn.io` to the Worker, with health probes off and caching on.
- The Cloudflare account ID, database ID and API token are never committed. The Worker has no secrets of its own.

## Working conventions

- Do not add a dependency that makes a network request at runtime.
- Do not introduce English strings into the UI, including placeholders, alt text, error messages and page titles (credits exception aside).
- Do not add labels to the play screen's map beyond the four neighbours and the river and motorway names.
- Do not add a raster layer to the map.
- Keep scoring constants, selection quotas, zoom limits and question counts in config, not scattered through components.
- Respect the project dependency table; map code never imports game code.
- Data from Wikidata, OpenStreetMap and Commons is untrusted input: validate coordinates, escape text, and never execute anything from it.

## Open questions (not decided; ask before building)

- Whether the game draws the Line of Control. It is drawn at present, as in the map lab.
- The maximum-zoom value (50 km visible span) is a starting point to confirm on a phone once the map renders. It does not block building.
