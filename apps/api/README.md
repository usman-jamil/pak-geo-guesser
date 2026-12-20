# The API

One Cloudflare Worker with one D1 database, at `geo-api.logfn.io`. It counts scores for the percentile and writes the share preview pages. The game plays without it.

| Request | Answer |
|---|---|
| `POST /api/scores` with `{ "gameType": "all-10", "score": 82 }` | `{ "games": 213, "lower": 140 }`: games recorded for that type (this one included) and how many scored lower |
| `GET /api/health` | `{ "ok": true }` |
| `GET /s/{region}/{count}/{score}/` | the Urdu preview page for a share link |
| anything else outside `/api/` | a 404 page with a link to the game |

Refusals are JSON codes, never sentences: `invalid` (400, 405), `busy` (429 over the rate limit, 503 when the database fails), `not-found` (404).

- Every `/api/*` request is limited to 10 per 10 seconds per client address.
- Only `https://geo.logfn.io` (and, locally, `DEV_ORIGIN`) may read an answer from a browser.
- The table stores a count per game type and score. Nothing about a player is stored or logged.
- The accepted game types are `src/generated/game-types.json`, written by `npm run data:locations`.
- The wording of the preview page comes from `libs/share`, which the game uses too.

## Run it locally

```bash
npm run api
```

This creates a local D1 database under `apps/api/.wrangler/`, applies the migrations and serves the Worker at `http://localhost:8787`, allowing calls from the game's dev server (`http://localhost:4201`). No Cloudflare account is needed. The game's dev server (`npm run game`) calls this address by itself.

```bash
curl -s -X POST http://localhost:8787/api/scores -H 'Content-Type: application/json' -d '{"gameType":"all-10","score":82}'
```

```bash
curl -s http://localhost:8787/s/all/10/82/ | head -c 400
```

To start over with an empty database, delete `apps/api/.wrangler/`.

## Test it

```bash
npx nx test api
```

The tests bundle the Worker and run it in Miniflare, the local Workers runtime, with a real D1 database and the real rate-limit binding. (The Workers Vitest pool is not used: it does not support this repository's Vitest version yet.)

## Deploy it

The `Deploy API` workflow deploys when a tag named `prod-*` is pushed, once the setup in `deploy/cloudflare-setup.md` is done. The committed `wrangler.toml` has a placeholder for the database ID; the workflow fills it in from a secret.

To deploy from your own machine instead, put the real ID in a copy of the config that git ignores and point Wrangler at it:

```bash
sed "s/00000000-0000-0000-0000-000000000000/YOUR_DATABASE_ID/" wrangler.toml > .wrangler/wrangler.local.toml
```

```bash
npx wrangler deploy --config .wrangler/wrangler.local.toml
```

Never commit the real ID: this repository is public.
