# Revision 2

This is the brief for the second revision. It is written as a prompt: hand it to Claude Code in this repository and work through it phase by phase. Read `CLAUDE.md` and `revisions/revision-1.md` first; their rules apply to everything here unless this brief says otherwise.

**Goal:** give players reasons to come back and to bring someone else, without collecting anything about them. Three features:

| Feature | In one line |
|---|---|
| Daily challenge | The same five places for everyone each day, an emoji result to share, a streak kept on the device |
| Beat my score, as the standard way to share | Every shared result is an invitation to attempt the identical game: same questions, same order |
| Photo-only mode | Guess the place from its photo, with no name shown; the photos are collected from Wikimedia Commons in this revision |

**Not in this revision:** pass-the-phone play and journeys (both planned for a later revision), photos taken or uploaded by players, accounts, named leaderboards, offline and install support, the curated YAML, difficulty levels.

## What was checked in the repository before writing this (2026-12-24)

- `selectQuestions` in `libs/geo-core/src/selection.ts` already takes a `random` function, so seeded games need a generator, not a rewrite.
- The game has no URL handling and no browser storage today (`App.tsx` holds a `Screen` in state).
- **No photo is built yet.** None of the 659 entries in `locations.json` has an `image`, and there is no `libs/data/assets/img/`. The candidate lists do carry `image_file`, `image_license` and `image_author`. Photo-only mode therefore includes building the photo pipeline (Phase D).
- Front Door forwards only `/s/*` to the Worker. Every new preview page in this brief lives under `/s/`, so **no Front Door change is needed**.

## Decisions

- **No player data, still.** Streaks, daily results and settings live in the browser's `localStorage` and are never sent.
- **What the API receives does not grow in kind:** a finished game still sends a game type and a score, nothing else. New game types are added (below).
- **Every game is seeded.** A standard game draws a random seed when it starts; the daily challenge derives its seed from the date. The same seed on the same location list always returns the same questions in the same order.
- **Beat my score is the standard share.** There is no separate "challenge a friend" action. Every share of a standard game, on every platform, carries an attempt message and a link that opens the identical game.
- **Deep links use the URL fragment on `/`** (`https://geo.logfn.io/#...`), because every game URL must resolve to a real file and the fragment is never sent to a server.
- **Facebook and LinkedIn previews stay with the Worker, under `/s/`.**
- **Seeded links are tied to a data version.** The same seed gives the same questions only on the same location list, so every challenge link carries a short data version and the game checks it.
- **Percentiles stay percentiles.** Nothing here becomes a ranking or a record. Scores remain unverifiable; do not add anything that pretends otherwise.
- **The open question "a dedicated picture mode" in `CLAUDE.md` is now decided: build it** (Phase D).

## Ground rules for the work

- Everything in "Ground rules" of Revision 1 still holds: the game plays end to end without the API; every visible string is Urdu and lives in `apps/game/src/strings.ts` or `libs/share`; no secret or resource name in a committed file; external data is untrusted; constants live in config; every rule has a Vitest test; commit or push only when asked.
- All new Urdu text is model-written. List it for a native reader and never mark it verified. Suggested wording in this brief is a draft too.
- Western digits everywhere, dates included.
- `localStorage` access goes through one module (`apps/game/src/storage.ts`): keys prefixed `pkgeo:`, a version number in each stored value, every read and write wrapped in `try`/`catch`, and stored values validated on read. When storage is unavailable the feature works for the session and says nothing.
- All rules that can be pure go in `libs/geo-core` (seeded random, the Pakistan date, daily selection, streak arithmetic, bands, challenge codes), with tests. Components stay thin.
- Do not add a runtime dependency for any of this.
- The play screen's map still shows no names beyond the four neighbours and the river and motorway names.

## Phase A: foundations

### A1. Seeded random

- Add a small seeded generator to `libs/geo-core` (mulberry32 or similar) and a string hash (FNV-1a, 32 bit) to turn a text key into a seed.
- A seed is an unsigned 32-bit integer, written in base 36 in links.
- Tests: the same seed and the same list give the same questions in the same order; a different seed gives a different game; selection quotas still hold for seeded games.

### A2. Data version

- `tools/pipeline/build-locations.mjs` writes a `dataVersion`: the first 6 base-36 characters of a hash over every entry's `id`, `category`, `tier`, `province` and `pairKey`, in file order, plus whether the entry is approved for photo mode (D2). Anything that can change selection must feed the hash; a spelling fix to a name must not.
- Expose it from `libs/data` and write it into `apps/api/src/generated/` beside the game types.
- Test: reordering or re-tiering an entry changes the version; changing `nameUr` does not.

### A3. Game modes in the app

`App.tsx` assumes one kind of game. Introduce a mode description that the play and results screens read, so each feature below is a mode and not a set of scattered conditions:

| Field | Values |
|---|---|
| `kind` | `standard` or `daily`. Nothing else in this revision |
| `prompt` | `name` (today's behaviour) or `photo` |
| `seed` | always present |
| `challenge` | the sender's score, when the game was opened from a shared link |
| `gameType` | what is reported to the API |

Allowed combinations:

| Kind | Photo prompt | Opened from a shared link | Percentile |
|---|---|---|---|
| Standard | yes | yes | yes, as today |
| Daily | no | no; `#d` simply opens today's challenge | yes, per day |

### A4. Fragment routes

One module parses and builds fragments. Unknown or malformed fragments fall back to the home screen without an error. Routes are defined in Phases B and C. After a route is consumed, clear the fragment with `history.replaceState` so a reload does not restart it.

**Done when:** type-check and tests pass, and a standard game plays exactly as before.

## Phase B: daily challenge

### B1. Rules

- **Five questions, all of Pakistan, the same for every player on the same day.**
- **The day is the calendar date in Pakistan, on every device.** Compute it from UTC with a fixed offset of +5 hours (Pakistan has no daylight saving). Never use the device's local date or time zone. One pure function owns this, and everything that needs "today" calls it.
- **The seed comes from that date alone**, so the selection function always returns the same set of questions for a given date on any device.
- **Selection** has its own config block `DAILY` in `libs/geo-core/src/config.ts`: 2 cities, 2 places, 1 district; tiers 2 easy, 2 medium, 1 hard; at most 2 per province. No expert question.
- **No place repeats within 30 days.** Suggested method: for each category-and-tier bucket, one fixed seeded shuffle of the bucket; the day number (days since a fixed epoch date in config) indexes into it and wraps. Any method is fine if it is deterministic from the date and the location list alone and passes the tests.
- **One scored attempt per device per day.** Answers are saved as they are confirmed, so a reload resumes at the next question instead of restarting. After finishing, the home screen shows today's result and a countdown to the next challenge (midnight in Pakistan) in place of the play button.
- The province hint is available with its usual cap.
- A data release changes the list and so may change that day's set for players who have not played yet. That is accepted; do not add machinery for it. The saved result stores the place ids it was played with.

Tests: the Pakistan date at 18:59 and 19:00 UTC, and with the device set to several time zones; the same date gives the same five on any device; 365 simulated days obey the quotas and the 30-day rule.

### B2. Streak and history (device only)

- Stored under `pkgeo:daily`: the last date played, the current streak, the best streak, and the last 30 results (date, score, the five point values).
- The streak grows by one when yesterday (Pakistan date) was also completed, otherwise it restarts at 1. It is shown on the home screen and on the daily results screen. A missed day ends it; say so plainly, without scolding.
- Tests for the streak arithmetic across a missed day, a month end and a year end.

### B3. The result to share

- One square per question, by points, with the thresholds in config (`DAILY_BANDS`): 🟩 90 to 100, 🟨 60 to 89, 🟧 30 to 59, 🟥 0 to 29.
- The message never names a place, so it cannot spoil the day for a friend.
- Draft message (three lines, then the link):

  ```
  سفرِ پاکستان، روزانہ چیلنج، 24 دسمبر
  82/100 🟩🟩🟨🟧🟥
  سلسلہ: 5 دن
  https://geo.logfn.io/#d
  ```

- The squares sit inside right-to-left text. Check on a real WhatsApp chat which end question 1 lands on, and make the results screen show the squares in the same order.
- WhatsApp, the native share sheet and copy use this text. `#d` opens the daily challenge.
- Facebook and LinkedIn use a Worker page: `GET /s/d/{YYYY-MM-DD}/{score}/`, with an Urdu title and description that state the date and the score, the existing per-score preview image, and a play button to `/#d`. Validate the date strictly (a real date, not in the future, not before the epoch) and the score.
- The score-card image for the share sheet gains the squares and the date.

### B4. Percentile per day

- Game type `daily-{YYYY-MM-DD}`. The Worker computes the Pakistan date the same way and accepts the type only when the date is today or yesterday; anything else is refused with `invalid`.
- The game reports only the first completion of a day (it already knows from storage).
- The five-game rule applies per day, so early players see their score alone. Wording under the score: "آج آپ کا اسکور N% کھلاڑیوں سے بہتر ہے".
- No schema change: `score_counts` gains at most 101 rows a day. Update the generated game-type check so the daily pattern is validated by rule, not by listing dates.

### B5. Home screen

The daily challenge is the first thing on the home screen: its button before it is played, the result with streak and countdown after.

**Done when:** two devices in different time zones get the same five places; a reload mid-game resumes; a second attempt the same day is not offered; the streak survives a browser restart; with the API off the daily still plays and shares.

## Phase C: beat my score, as the standard share

From this revision, sharing a standard game always invites the reader to attempt the same game. The plain score share of Revision 1 is replaced, not kept beside it.

### C1. The link

- Game link: `https://geo.logfn.io/#c/{v}/{prompt}/{region}/{count}/{seed}/{score}`
  - `v`: the data version (A2). `prompt`: `n` (name) or `p` (photo). `region`: `all` or a region slug. `count`: 5, 10 or 20. `seed`: base 36. `score`: 0 to 100.
- Preview page for Facebook and LinkedIn: `GET /s/c/{v}/{prompt}/{region}/{count}/{seed}/{score}/` on the Worker, with the same strict validation as the existing share path. `v` and `seed` are checked by pattern only. Its play button opens the game link.
- The link carries a score and nothing about the sender.
- **Old links keep working.** `/s/{region}/{count}/{score}/` stays in the Worker exactly as it is, because links shared before this release are still out there. The game simply stops producing them.

### C2. The share card and message, on every platform

Every share of a finished standard game states the score and invites an attempt:

| Platform | What the reader sees | Where a tap leads |
|---|---|---|
| WhatsApp | The Urdu message with the score, the attempt line and the game link | Straight into the identical game |
| Native share sheet | The same message, plus the score-card image | Straight into the identical game |
| Copy link | The game link | Straight into the identical game |
| Facebook, LinkedIn | The Worker's preview: score image, a title such as "100 میں سے 82: کیا آپ یہ اسکور توڑ سکتے ہیں؟", a description naming the question count and the region | The preview page, whose play button opens the identical game |

- The score-card image gains an attempt line under the score (draft: "یہی سوالات آزمائیں").
- The message still states the question count, the region when there is one, and the percentile when known, as `CLAUDE.md` requires.
- The home screen's invite buttons are unchanged: they invite to the game itself, with no seed.
- Wording lives in `libs/share`, used by the game and the Worker, as now.

### C3. Playing from a shared link

- Opening the link shows a short card before the game starts: the friend's score, the number of questions, the region if any, name or photo questions, and a start button.
- The questions are the identical set in the identical order.
- **If the data version differs** from the running game's, the identical game cannot be rebuilt. Say so in one Urdu sentence and offer a fresh game with the same settings. Do not show a comparison against a different set of questions.
- Results show both scores side by side and who did better, with a draw stated as a draw.
- Sharing from those results works like any other share: it carries the new player's score on the same seed, so the chain continues.
- The finished game is reported to the API under its ordinary game type (`all-10`, and so on), exactly like any other game.
- A game cut short by a small pool is shared and replayed like any other; the seed reproduces it.

Tests: a challenge code round-trips through build and parse; malformed codes are rejected; the same code yields the same questions; a version mismatch is detected; the old share path still answers.

**Done when:** a result shared from one phone, on each of the four routes above, opens the identical questions on another; the comparison is right for a win, a loss and a draw; a link from an older data version is refused politely; a Revision 1 share link still shows its preview.

## Phase D: photos and photo-only mode

This is the largest phase because the photos themselves do not exist yet. It also completes the Version 1 item "each question shows a photo when one exists".

### D1. Collecting the photos from Wikimedia Commons

- New script `tools/pipeline/build-photos.mjs` (`npm run data:photos`). It reads `image_file`, `image_license` and `image_author` from `libs/data/candidates/cities.csv` and `places.csv`.
- Downloads from Wikimedia Commons **at build time only**, politely: a descriptive user agent, a low request rate, a local cache folder that is git-ignored, and resumable runs.
- Output: WebP, longest side 960 px, metadata stripped, one file per entry at `libs/data/assets/img/{id}.webp`. Report the count and the total size before committing anything. **If the total exceeds 40 MB, stop and ask** (see "Owner decisions").
- Sets `image` on the entry in `locations.json`.
- Feeds the credits screen: author, licence and source link per photo, as `CLAUDE.md` already requires. `build-credits.mjs` owns the output.
- Keeps the existing exclusions (no SVG, PNG, GIF or TIFF; no GFDL-only files). Treat file names, authors and licence strings as untrusted text.
- Write a report (`libs/data/candidates/photos-report.csv`): each entry, whether a photo was collected, and why not when it was not.

### D2. Review

A photo that shows a signboard, a caption, a map or a famous inscription gives the answer away. In the standard game that is harmless, because the name is shown anyway. In photo-only mode it ruins the question.

- `libs/data/sources/photo-review.csv`: `id`, `file`, `use` (`yes`, `no`, blank), `photo_mode` (`yes`, `no`, blank), `note`.
- A local review page in `apps/map-lab` shows every photo with its name so the owner can fill the file quickly.
- A model may pre-fill a `note` with what it sees (visible text, a sign, not a photograph of the place). **Only a person sets `use` and `photo_mode`.**
- Standard game: every photo not marked `use: no` is shown.
- Photo-only mode: **only photos marked `photo_mode: yes`**.

### D3. Photos in the standard game

- The question card shows the photo above the name when one exists, loaded on demand, with the "no photo" state `CLAUDE.md` describes. The Urdu name is the image's text alternative.
- Tapping the photo enlarges it.

### D4. Photo-only mode

- A switch on the home screen between "name" and "photo" questions. It is offered only when at least `PHOTO_MODE_MIN_POOL` approved photos exist (config; start at 60). Until then the switch is absent, not disabled.
- The card shows the photo and **no name**, and the image carries no text alternative that names the place. After the pin is confirmed, the reveal shows the name with the usual line and distance.
- Pool: places first; cities only from tiers 1 and 2; never districts. Its own quota row in config. Question counts 5 and 10.
- The province hint is available with its usual cap.
- Game types `photo-5` and `photo-10` for the percentile. Regions are not offered in photo mode in this revision.
- If a photo fails to load, replace the question with the next one the same seed would give, and do not score the failed one.
- A photo game is shared like any other (Phase C), with prompt `p`.

**Done when:** `npm run data:photos` runs twice without downloading anything the second time; the credits screen lists every photo with author and licence; with no approvals the photo switch is absent and the standard game shows photos; with approvals a photo game plays without a name appearing before the reveal, and its shared link reproduces the same photos in the same order.

## The home screen

Propose a layout before building it, in this order of prominence: the daily challenge; a standard game with its settings (name or photo, count, region); exploration mode; invite and credits. Keep it usable one-handed on a small phone.

## API summary (all in `apps/api/src/index.ts`)

| Change | Detail |
|---|---|
| New game types | `daily-{date}` (today or yesterday, Pakistan time), `photo-5`, `photo-10` |
| New preview pages | `/s/d/{date}/{score}/` and `/s/c/{v}/{prompt}/{region}/{count}/{seed}/{score}/` |
| Unchanged | The table, the rate limit, CORS, the error codes, the cache headers, and `/s/{region}/{count}/{score}/` for old links |

- Every new path is validated as strictly as the existing one, every value written into HTML is escaped, and anything else gets the existing 404 page.
- Challenge pages are many distinct URLs. Confirm the Front Door cache rule covers them and estimate the worst case against the Workers Free plan's daily request allowance; report the figure.
- Wording for the new pages lives in `libs/share`. Miniflare tests cover each new route and each refusal.

## Documentation and privacy

- Update the privacy note on the credits screen: results and streaks are kept on this device and can be cleared by clearing site data; a finished game sends a game type and a score; a daily game type contains the date; a shared link contains a score and the code of a question set, and nothing about the person who shared it.
- Update `CLAUDE.md`: a "Revision 2" section, hard rule 1 and the game rules where they say nothing is stored or sent, the sharing section (the challenge link replaces the plain score link), the photo section, and remove the picture-mode open question. Record pass-the-phone and journeys as planned for a later revision. Update `README.md` to say what is built.

## Owner decisions (defaults apply unless the owner says otherwise)

| Question | Default |
|---|---|
| Are photos committed to this repository? | Yes, at 960 px, if the total stays under 40 MB; otherwise stop and ask |
| Daily challenge size | 5 questions |
| May a daily be replayed for practice after the scored attempt? | No |
| Photo mode before any photo is reviewed | Hidden |

## Order and hand-off

1. Phase A.
2. Phase B (daily challenge), then release: it is the feature that brings players back.
3. Phase C (beat my score as the standard share).
4. Phase D (photos, then photo-only mode). D1 to D3 can ship before the review is finished; D4 waits for it.

Deploy the Worker before any game release whose links depend on a new `/s/` page.

After each phase: run type-check, tests and the build; play the affected flow in the browser at phone width; update `CLAUDE.md` and `README.md`; list every new Urdu string for review; and report plainly what was not done or not verified.
