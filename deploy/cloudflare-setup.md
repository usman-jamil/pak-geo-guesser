# Setting up the API in Cloudflare

Revision 1 adds a small API: score percentiles and share previews. It is one Cloudflare Worker with one D1 database, at `geo-api.logfn.io`. The game itself stays on Azure (`deploy/azure-setup.md`).

```
Browser ──https://geo.logfn.io──▶ Azure Front Door
                                     ├─ /*      ▶ Azure Storage (the game, static)
                                     └─ /s/*    ▶ Worker (share previews)

Browser ──https://geo-api.logfn.io/api/*──▶ Worker ──▶ D1 database
```

**Status:** the Worker (`apps/api`) and its deploy workflow exist and pass their tests locally. **None of the commands here has been run for this project**, and the Worker has never been deployed. Correct this file as you go.

**This repository is public.** The account ID, the database ID and the API token must never be committed. They live in GitHub environment secrets. The Worker has no secrets of its own, and there is no Turnstile: the revision has no form to protect.

**What it costs:** nothing on the Workers Free plan, which allows 100,000 Worker requests a day. D1 has a free allowance well above what this game needs. If the daily request allowance runs out, the API and the share previews stop until the next day (UTC); the game itself keeps working.

## What you need first

- The `logfn.io` zone in Cloudflare (it is already there: Cloudflare runs the domain's DNS).
- Node and this repository's dependencies installed (`npm ci`).

## 1. Create an API token for GitHub Actions

1. Open **My Profile → API Tokens → Create Token**.
2. Start from the **Edit Cloudflare Workers** template.
3. Add one permission: **Account → D1 → Edit** (the workflow applies database migrations).
4. Limit **Account Resources** to your account and **Zone Resources** to `logfn.io`.
5. Create the token and copy it. It is shown once.

Your **Account ID** is on the right of the `logfn.io` overview page.

If you already have a token for another repository, create a separate one for this repository rather than reusing it: this repository is public, and a token of its own can be revoked alone.

## 2. Create the database

From the repository root:

```bash
cd apps/api
npx wrangler login          # opens the browser
npx wrangler d1 create pkgeo
```

The command prints a `database_id`. If Wrangler offers to add the database to `wrangler.toml` for you, answer **no**: the committed file keeps a placeholder, and the real ID goes into a GitHub secret in the next step. **Never commit the real ID.**

You do not create the table by hand. The deploy workflow applies the migrations in `apps/api/migrations/` before every deploy.

## 3. GitHub secrets and variable

Add these to the existing **`production` environment** (Settings → Environments → production → Environment secrets). Environment secrets are only available to jobs started by a `prod-*` tag (see "GitHub environment" in `deploy/azure-setup.md`).

| Secret | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | the token from step 1 |
| `CLOUDFLARE_ACCOUNT_ID` | your account ID |
| `D1_DATABASE_ID` | the `database_id` from step 2 |

The two IDs are not passwords. They are secrets so that they are masked in this public repository's workflow logs.

One repository variable switches the API deploy on:

| Variable | Value |
|---|---|
| `DEPLOY_API_ENABLED` | `true` |

With the GitHub CLI:

```bash
gh secret set CLOUDFLARE_API_TOKEN  --repo usman-jamil/pak-geo-guesser --env production
gh secret set CLOUDFLARE_ACCOUNT_ID --repo usman-jamil/pak-geo-guesser --env production
gh secret set D1_DATABASE_ID        --repo usman-jamil/pak-geo-guesser --env production
gh variable set DEPLOY_API_ENABLED  --repo usman-jamil/pak-geo-guesser --body "true"
```

Each `gh secret set` asks for the value, so it never appears in your shell history.

## 4. First deploy

Push a release tag. The same tag deploys the game too:

```bash
git tag prod-2026-12-21 && git push origin prod-2026-12-21
```

To run it again for a tag that already exists: `gh workflow run "Deploy API" --repo usman-jamil/pak-geo-guesser --ref prod-2026-12-21`.

It type-checks and tests the Worker, applies the database migrations, and deploys.

- The Worker's route is a **custom domain**, so Cloudflare creates the DNS record and the certificate for `geo-api.logfn.io` on the first deploy. You do not add a DNS record yourself. If the deploy is refused at this point, the token is missing a zone permission for `logfn.io` (step 1).
- The rate limit (10 requests per 10 seconds per address) is a binding declared in `wrangler.toml`. It needs no dashboard setup. Its period can only be 10 or 60 seconds.
- To deploy from your own machine instead, see `apps/api/README.md`.

Check it:

```bash
curl -s https://geo-api.logfn.io/api/health
curl -si -X OPTIONS https://geo-api.logfn.io/api/scores -H "Origin: https://geo.logfn.io" -H "Access-Control-Request-Method: POST" | head -5
curl -sI https://geo-api.logfn.io/s/all/10/82/ | head -5
```

The first answers `{"ok":true}`. The second should carry `access-control-allow-origin: https://geo.logfn.io`; with any other origin that header is absent. The third should return `200` with `content-type: text/html`. Opened directly on `geo-api.logfn.io`, a preview page shows a fallback font, because the font is served by the game's site; through `geo.logfn.io` (step 5) it shows the real one.

From this point the live game starts sending scores, and a percentile appears on the results screen once five games of a type are recorded.

## 5. Azure Front Door: send share links to the Worker

Share links stay on `geo.logfn.io`. Front Door forwards `/s/*` to the Worker and everything else to storage. This is the only Azure change; it uses the variables from `deploy/azure-setup.md`, step 0.

Do this **after** step 4 answers correctly and **before** step 6.

```bash
# An origin group for the Worker. Health probes are switched off on purpose:
# Front Door probes from all of its locations, which would use up the Worker's
# daily request allowance. With a single origin a probe decides nothing anyway.
# Leaving out every --probe-* option is what switches them off.
az afd origin-group create --resource-group "$RG" --profile-name "$AFD_PROFILE" \
  --origin-group-name geo-worker \
  --sample-size 4 --successful-samples-required 3 --additional-latency-in-milliseconds 50

az afd origin create --resource-group "$RG" --profile-name "$AFD_PROFILE" --origin-group-name geo-worker \
  --origin-name worker --host-name geo-api.logfn.io --origin-host-header geo-api.logfn.io \
  --http-port 80 --https-port 443 --priority 1 --weight 1000 --enabled-state Enabled

GEO_ID=$(az afd custom-domain show --resource-group "$RG" --profile-name "$AFD_PROFILE" \
  --custom-domain-name geo --query id -o tsv)

az afd route create --resource-group "$RG" --profile-name "$AFD_PROFILE" --endpoint-name "$AFD_ENDPOINT" \
  --route-name geo-previews --origin-group geo-worker \
  --formatted-custom-domains "[{id:$GEO_ID}]" --link-to-default-domain Disabled \
  --supported-protocols "[Http,Https]" --https-redirect Enabled --forwarding-protocol HttpsOnly \
  --patterns-to-match "[/s/*]" --enabled-state Enabled \
  --cache-configuration "{query-string-caching-behavior:IgnoreQueryString,compression-settings:{is-compression-enabled:true,content-types-to-compress:[text/html]}}"
```

Points to check:

- **No origin path** on this route. The Worker receives `/s/...` as it is.
- **The more specific pattern wins.** `/s/*` goes to the Worker; the existing `geo` route keeps `/*`.
- **The origin host header must be `geo-api.logfn.io`**, or Cloudflare will not know which Worker the request is for.
- **Caching is on.** The Worker marks a preview page as cacheable for a day, so a crawler or a visitor is usually answered by Front Door without reaching the Worker.
- The origin group command gives no `--probe-*` option, which is how this CLI leaves health probes off (checked against Azure CLI 2.91, which has no `--enable-health-probe` option). Confirm it: `az afd origin-group show --resource-group "$RG" --profile-name "$AFD_PROFILE" --origin-group-name geo-worker --query healthProbeSettings` should print nothing. If it prints settings, switch the probe off in the portal (origin group → Health probes → disabled).

A new route takes a few minutes to spread. Until then Front Door may show its "configuration not found" page for those paths.

Check:

```bash
curl -sI https://geo.logfn.io/s/all/10/82/ | grep -i -E 'HTTP|content-type|cache-control|x-cache'
curl -s  https://geo.logfn.io/s/all/10/82/ | grep -o '<meta property="og:[^>]*>' | head
curl -sI https://geo.logfn.io/ | head -1        # the game itself, still from storage
```

Then paste a share link into the [Facebook sharing debugger](https://developers.facebook.com/tools/debug/) and the [LinkedIn post inspector](https://www.linkedin.com/post-inspector/).

## 6. Stop shipping the static share pages

Until now the game deploy still uploads the 2,121 static share pages, and Front Door has been choosing the Worker over them since step 5. Once the checks in step 5 pass:

```bash
gh variable set SHARE_PAGES_FROM_WORKER --repo usman-jamil/pak-geo-guesser --body "true"
git tag prod-2026-12-22 && git push origin prod-2026-12-22
```

(Or run `Deploy game` again on the last release tag with `gh workflow run "Deploy game" --repo usman-jamil/pak-geo-guesser --ref <tag>`.)

That build leaves the pages out, and the deploy deletes the old copies under `geo/s/` from storage. Check a share link again afterwards. To go back, set the variable to `false` and run the game deploy again.

When this has run for a while, the page loop in `tools/pipeline/build-share-pages.mjs` and this variable can be removed from the code.

## Keeping the Worker available

- **Workers do not sleep.** There is nothing to keep warm and no ping to schedule; a request starts the Worker in a few milliseconds.
- **The real limit is the daily request allowance.** Three things protect it: Front Door caches preview pages for a day, health probes are off (step 5), and the rate limit stops a single address from flooding the API.
- **Watching it:** the dashboard shows requests and errors under **Workers & Pages → the Worker → Metrics**, and D1 usage under **Storage & Databases → D1**. If the game grows past the free allowance, the Workers Paid plan removes the daily cap.
- The Free plan includes one WAF rate-limiting rule per zone. If it is already used by another site on `logfn.io`, leave it; the Worker's own rate limit covers this API.

## Operating it

Look at the numbers:

```bash
cd apps/api
npx wrangler d1 execute pkgeo --remote --command "SELECT game_type, SUM(count) AS games FROM score_counts GROUP BY game_type ORDER BY games DESC LIMIT 20"
```

Reset the percentiles of one game type after abuse:

```bash
npx wrangler d1 execute pkgeo --remote --command "DELETE FROM score_counts WHERE game_type = 'all-10'"
```

Back up the database:

```bash
npx wrangler d1 export pkgeo --remote --output pkgeo-backup.sql
```

Keep backups out of the repository.

## Running it locally

```bash
npm run api
```

runs the Worker at `http://localhost:8787` with a local D1 database and needs no Cloudflare account. The game's dev server (`npm run game`) calls that address by itself. More in `apps/api/README.md`.
