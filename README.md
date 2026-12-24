<p align="center">
  <img src="apps/game/src/assets/icon.svg" width="112" height="112" alt="سفرِ پاکستان">
</p>

<h1 align="center">سفرِ پاکستان (Pakistan Geography Game)</h1>

<p align="center">
  <a href="https://github.com/usman-jamil/pak-geo-guesser/tags"><img alt="Release" src="https://img.shields.io/github/v/tag/usman-jamil/pak-geo-guesser?filter=prod-*&label=release&color=2e7d32"></a>
  <a href="revisions/revision-1.md"><img alt="Revision 1: complete" src="https://img.shields.io/badge/revision_1-complete-2e7d32"></a>
  <a href="revisions/revision-2.md"><img alt="Revision 2: built, not released" src="https://img.shields.io/badge/revision_2-built-b7791f"></a>
  <a href="https://geo.logfn.io"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fgeo.logfn.io&label=geo.logfn.io"></a>
  <a href="https://github.com/usman-jamil/pak-geo-guesser/actions/workflows/deploy-game.yml"><img alt="Game checks" src="https://github.com/usman-jamil/pak-geo-guesser/actions/workflows/deploy-game.yml/badge.svg"></a>
  <a href="https://github.com/usman-jamil/pak-geo-guesser/actions/workflows/deploy-api.yml"><img alt="API checks" src="https://github.com/usman-jamil/pak-geo-guesser/actions/workflows/deploy-api.yml/badge.svg"></a>
  <img alt="Last commit" src="https://img.shields.io/github/last-commit/usman-jamil/pak-geo-guesser">
</p>

<p align="center">
  <img alt="Interface: Urdu" src="https://img.shields.io/badge/interface-Urdu-2e7d32">
  <img alt="659 locations" src="https://img.shields.io/badge/locations-659-2e7d32">
  <img alt="Node 24" src="https://img.shields.io/badge/node-24-5fa04e?logo=nodedotjs&logoColor=white">
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white">
  <img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white">
  <img alt="Nx 24" src="https://img.shields.io/badge/Nx-24-143055?logo=nx&logoColor=white">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/API-Cloudflare_Workers-f38020?logo=cloudflare&logoColor=white">
</p>

Play it at **[geo.logfn.io](https://geo.logfn.io)**.

A free browser game for learning the geography of Pakistan. The game names a city or a well-known place, sometimes with a photo, and you tap where you think it is on a blank map. The closer you are, the higher your score.

The game itself is entirely in Urdu. This README is for developers.

**Status:** the libraries, the map lab and the game exist, and the game is playable end to end. The map renders with provisional data (see CLAUDE.md, "Current state of the map data"). Offline support is not built yet. **Revision 1 is complete and live** as of release `prod-0.2` (20 December 2026). **Revision 2 is built and not yet released** (24 December 2026); see "Revision 2" below.

## Getting started

Use the Node version in `.nvmrc`.

```bash
npm install
```

```bash
npm run map-lab
```

The game itself:

```bash
npm run game     # development server at http://localhost:4201
npm run build    # static site and share preview images, in dist/apps/game
npm run api      # the API Worker at http://localhost:8787, with a local database
```

The map lab opens at `http://localhost:4200`. It shows the map with elevation bands, and city, mountain and mountain range names that appear by importance as you zoom in. Other commands: `npm test`, `npm run typecheck`, and `npm run data:candidates`, `data:elevation`, `data:map`, `data:cities`, `data:lines`, `data:locations` and `data:photos` to rebuild the generated data.

## Features

- Unlabelled vector map of Pakistan showing the border, province lines, rivers, lakes, roads and mountains as elevation bands. No raster or satellite imagery.
- Version 1 asks about 276 cities (from the 2023 census, plus hand-picked towns), 227 places and 156 districts, 659 entries in all: heritage sites, monuments, mountains, lakes, dams and national parks.
- Scoring by kilometres off. Every location is a circle, so a tap inside a city counts as 0 km.
- 10 questions per game by default (5 or 20 optional), chosen by quota across categories, difficulty tiers and provinces.
- A game covers all of Pakistan, or one region you want to improve in (Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, Gilgit-Baltistan, Azad Jammu and Kashmir).
- An optional hint reveals the province, at a cost (not offered in single-region games).
- Numbers are shown in Western digits.
- A daily challenge: 5 questions, the same for everyone, once a day, with a streak and a result you can share as coloured squares.
- Share your score to WhatsApp, Facebook or LinkedIn. The link opens the same questions, so a friend can try to beat you.
- A photo of the place above its name, where one exists; and, once enough photos are approved, games that show only the photo.
- Exploration mode: the map with names, a card for each place, and a search in English or Urdu.
- After a game, the share of recorded games you scored better than.
- No sign-in, no adverts, no tracking, no leaderboard. Your daily results and streak are kept in your own browser and nowhere else.

Not in version 1: rivers, roads, provinces and districts as questions, and towns below 50,000. A larger list is planned as extra difficulty levels in version 2.

## Revision 2

Built on 24 December 2026 from [revisions/revision-2.md](revisions/revision-2.md); not yet tagged for release.

| Feature | What changed |
|---|---|
| **Daily challenge** | One 5-question game a day for everyone, changing at midnight Pakistan time. One scored attempt per device, saved as you go, so a reload resumes. The result is five coloured squares and a streak; the share text never names a place. Link: `https://geo.logfn.io/#d` |
| **Beat my score** | Every game has a seed. The share link (`https://geo.logfn.io/#c/...`) carries it with your score, and opens the same questions in the same order. Your friend sees your score first, and both scores at the end |
| **Photos** | `npm run data:photos` downloads the Commons photos at build time (382 entries have one; 350 are shown after the first review). The game shows the photo above the name; tap to enlarge. The credits screen lists every photo's author, licence and source |
| **Photo-only games** | 5 or 10 questions that show only a photo. Offered while at least 60 photos are approved in `libs/data/sources/photo-review.csv`; 229 are after the first review |
| **Home screen** | Daily challenge first, then the standard game with its settings, exploration, invite and credits |

What it took underneath:

- `libs/geo-core`: a seeded random source, a data version, the game mode and link parser, the daily selection and streak rules, all with tests.
- `apps/game/src/storage.ts`: the only code that touches the browser's storage.
- `apps/api`: two more preview pages and three more kinds of game type. **No database migration and no new Cloudflare or Front Door configuration** (details in [deploy/cloudflare-setup.md](deploy/cloudflare-setup.md), "Revision 2").
- `apps/map-lab`: a photo review page at `http://localhost:4200/#photos`.

The first photo review was done by a model at the owner's request: 32 photos that show the place's name were hidden, and the rest approved; the reasons are in the file's `note` column. Before release, a person still has to: read the new Urdu text, and check on a real phone how WhatsApp orders the squares. Release the Worker before the game: one `prod-*` tag deploys both, so check that the API workflow has finished before sharing a link.

Left for later: pass-the-phone games and journeys.

### Reviewing the photos

```bash
npm run map-lab
```

Open `http://localhost:4200/#photos`. Each photo is shown with its name and two questions: **Use** (show it in the standard game) and **Photo-only** (it may be asked with no name; say no when a signboard or caption gives the answer away). Answers are saved to `libs/data/sources/photo-review.csv` as you click. Then:

```bash
npm run data:locations
```

Photo-only games stay on the home screen while at least 60 photos are approved.

## Principles

- **Static only.** The whole game is static files. Beside them runs one small API for score percentiles and share previews (Revision 1), and the game keeps working without it. Daily results and settings stay in the browser's own storage.
- **Urdu only.** Nothing the player sees is in English. The one exception is proper names on the credits screen (libraries, authors, licence identifiers).
- **Self-hosted.** Map data, fonts and photos are served with the site; no third-party requests at runtime.
- **Pure vector map.** Place photos are the only images, and they load one per question.
- **Bounded map.** Pakistan always stays in view and nothing is drawn outside the border except the names of the four neighbouring countries. You cannot zoom out past the whole country (including Junagadh) or in past a view about 50 km across.
- **Official border.** The outline follows the Survey of Pakistan map. Questions only cover territory Pakistan administers.

## How scoring works

Every location is a circle. The distance is 0 km if you tap inside it; otherwise it is measured to its edge. There are no city boundaries.

| Location | Circle |
|---|---|
| Cities | Sized from 2023 census population, 25 to 40 km (every city is 25 km with today's figures) |
| Places | 10 km; larger for national parks, big lakes and deserts |

- Each question is worth up to 100 points: full marks inside the circle, halving every 75 km, and nothing beyond 500 km.
- Using the hint caps that question at 70 points.
- The score is the average points per question, a whole number from 0 to 100. It is the only result; there is no separate accuracy figure.

You answer in two steps: tap to place a pin, then confirm.

## Workspace

The repository is an Nx workspace.

```
apps/
  map-lab/      React app that renders only the map, for iterating on rendering
  game/         the game itself
  api/          the Cloudflare Worker: score percentiles and share previews (see apps/api/README.md)
libs/
  map/          canvas map renderer, projection, pan and zoom (plain TypeScript, no React)
  data/         map geometry, source and candidate lists, curated location list (YAML), photos, typed loaders
  geo-core/     distance, shape, scoring and question-selection functions (pure TypeScript)
  share/        the share messages and the preview page, used by the game and the Worker
tools/
  pipeline/     scripts that build map data, photos and share pages
```

The map library never imports game code, so map rendering can be improved on its own in `map-lab`.

## Stack

**In the browser**

- Nx, Vite, TypeScript, React (interface only)
- 2D canvas map renderer in plain TypeScript, all layers vector
- `d3-geo` for the projection, `d3-zoom` for bounded pan and zoom
- Scoring maths in plain TypeScript
- `vite-plugin-pwa` for offline play (planned)
- Noto Nastaliq Urdu, self-hosted
- Vitest

**Build pipeline**

- `osmium` to filter OpenStreetMap
- Node (`pngjs`, `d3-contour`) to turn elevation tiles into vector elevation bands
- `mapshaper` to clip, simplify and export TopoJSON
- Node scripts with `sharp` for location data, photos, share pages and library licences

## Data sources

| Layer | Source |
|---|---|
| National outline | Natural Earth (Pakistan point of view), corrected against the Survey of Pakistan map |
| Province lines | UN OCHA administrative boundaries |
| Rivers, lakes, roads | OpenStreetMap |
| Elevation bands | Terrain Tiles on AWS Open Data (Mapzen), built into vector bands in Node |
| Places and photos | Wikidata and Wikimedia Commons |
| City populations | 2023 census, Pakistan Bureau of Statistics |

Place data starts from `pkgeo-wikidata.json`, a pull of 25,353 Wikidata items located in Pakistan. The pull has no geometry and its "city" type is unreliable, so cities come from the 2023 census list instead and are tied to Wikidata by ID.

Refining the data comes before any game code:

```bash
node tools/pipeline/build-candidates.mjs
```

It needs the UN OCHA province boundaries (`pak_admin1.geojson`, from the Humanitarian Data Exchange dataset `cod-ab-pak`) in `libs/data/raw/ocha/`, which is not committed; they are used to assign provinces and to drop places outside administered territory.

This writes `libs/data/candidates/cities.csv` and `places.csv`, each with an `issues` column to clear by hand. Cleared rows move into the curated YAML under `libs/data/locations/`, which is compiled to JSON at build time.

Where Wikidata has no Urdu name, one is generated with AI and flagged for human review.

## Build order

0. **Location data.** Refine the candidate lists into the curated list (in progress).
1. **Map first.** `libs/map` and `apps/map-lab`: an otherwise empty page that renders the map.
2. **National outline.** Build and verify it against the Survey of Pakistan map. Everything else is clipped to it.
3. **Other map layers.** Province lines, rivers, lakes, roads, elevation bands.
4. **Scoring library.** `libs/geo-core`, with tests.
5. **Photos.** Download, resize, record credits; compile the location list.
6. **Game.** `apps/game`: interface, question flow, sharing.
7. **Share pages.** One static page per score for each question count.

## Hosting

The game is served at `https://geo.logfn.io` by the same Azure Front Door profile and storage account as the logfn.io team website. It lives in the `geo/` subfolder of the `$web` container, with a Front Door route for the subdomain and origin path `/geo`.

- Deploys are scoped to the `geo/` prefix and never touch the team website's files.

- Use the storage account's static website endpoint as the Front Door origin so folder paths resolve to `index.html`.
- Map data is pre-compressed at build time and uploaded with its `Content-Encoding` header.
- Hashed assets are cached for a long time; `index.html` and the service worker for a short time.

Deploys run from GitHub Actions when a tag named `prod-*` is pushed, for example `git tag prod-2026-12-20 && git push origin prod-2026-12-20` (`.github/workflows/deploy-game.yml`). A push to `main` only checks and builds. The one-time Azure and GitHub setup is in [deploy/azure-setup.md](deploy/azure-setup.md).

## Sharing

- WhatsApp receives pre-filled Urdu text.
- Every share of a standard game is a challenge: the message ends with a link of the form `https://geo.logfn.io/#c/{version}/{prompt}/{region}/{count}/{seed}/{score}`, which opens the same questions. If the location data has changed since the link was made, the game says so and offers a fresh game.
- Facebook and LinkedIn only accept a link, so the API Worker writes a preview page for it: `/s/c/{version}/{prompt}/{region}/{count}/{seed}/{score}/` for a challenge and `/s/d/{date}/{score}/` for a daily result. The older `/s/{region}/{count}/{score}/` pages still answer. The preview images are static files, one per score.
- A daily result is shared as the date, the score, five coloured squares and the streak.
- The message states the score, the number of questions, and the region if the game was restricted to one.
- On phones, the native share sheet sends the text and a score-card image.

Scores are computed in the browser and cannot be verified. That is acceptable because there is no leaderboard.

## Credits and licences

The game includes a credits screen, in Urdu, with three sections:

- **Photos:** author, licence and source of every photo shown (Wikimedia Commons), generated from the download report
- **Data:** OpenStreetMap contributors (ODbL), Wikidata (CC0), Natural Earth (public domain), Terrain Tiles elevation sources, UN OCHA boundary data
- **Libraries:** every runtime library and its licence, generated at build time

Check each source's current licence terms before release.

## Revision 1 (complete)

The first revision after player feedback. All of it is built, deployed and live since release `prod-0.2` (20 December 2026):

- A 25 km city radius.
- River and motorway names on the map, in Urdu, with a switch (only the motorways the current road data draws are named).
- An exploration mode: the map with names, a card for each place with facts and text from Wikipedia, and a search that takes English or Urdu and covers the whole dataset.
- Score percentiles: the score shows as it does now, and once 5 games of a type (`all-10`, `punjab-5` and so on) are recorded, the results screen also says what share of them scored lower. No names and no leaderboard.
- A small Cloudflare Worker with one database, for the score counts and for the share preview pages (`/s/*`). The preview images and every other static asset stay as they are.

Public lists were considered and left out of this revision.

Still open after the revision: no person has read the Urdu text yet (the interface, the share messages and the exploration cards, which are marked unverified in the game), and the percentile only appears once 5 games of a type are recorded. The brief is [revisions/revision-1.md](revisions/revision-1.md); the Cloudflare setup is [deploy/cloudflare-setup.md](deploy/cloudflare-setup.md).

## Not decided yet

- A photo-only guessing mode (not part of version 1)
- The exact maximum zoom, to be confirmed on a phone once the map renders
