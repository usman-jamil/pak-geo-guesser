# Setting up the API in Cloudflare

Revision 1 adds a small API: public lists, score percentiles and share previews. It is one Cloudflare Worker with one D1 database, at `geo-api.logfn.io`. The game itself stays on Azure (`deploy/azure-setup.md`).

```
Browser ──https://geo.logfn.io──▶ Azure Front Door
                                     ├─ /*            ▶ Azure Storage (the game, static)
                                     └─ /s/*, /l/*    ▶ Worker (share previews)

Browser ──https://geo-api.logfn.io/api/*──▶ Worker ──▶ D1 database
                                               └─ checks Turnstile tokens with Cloudflare
```

**Status:** written before the Worker exists. `apps/api` and its `wrangler.toml` are created in Revision 1 (`revisions/revision-1.md`, Phase C); steps 3 to 6 can only be done after that. None of the commands here has been run for this project. Correct this file as you go.

**This repository is public.** The account ID, the database ID, the API token and the Turnstile secret must never be committed. They live in Cloudflare and in GitHub environment secrets. The Turnstile **site key** is public by design and may be committed.

**What it costs:** nothing on the Workers Free plan, which allows 100,000 Worker requests a day. D1 and Turnstile have free allowances well above what this game needs. If the daily request allowance runs out, the API and the share previews stop until the next day (UTC); the game itself keeps working.

## What you need first

- The `logfn.io` zone in Cloudflare (it is already there: Cloudflare runs the domain's DNS).
- Node and this repository's dependencies installed (`npm ci`).

## 1. Create the Turnstile widget

1. In the Cloudflare dashboard, open **Turnstile → Add widget**.
2. Fill it in:
   - **Name:** something that identifies the game's list form
   - **Hostnames:** `geo.logfn.io` (add `localhost` only if you want to test the real widget locally; Cloudflare's published test keys are the better choice for local runs)
   - **Widget mode:** Managed
3. Copy the **site key**. It goes into the game's config in Revision 1 (it is public).
4. Keep the **secret key** for step 4.

The widget is only loaded when a player opens the create-list form.

## 2. Create an API token for GitHub Actions

1. Open **My Profile → API Tokens → Create Token**.
2. Start from the **Edit Cloudflare Workers** template.
3. Add one permission: **Account → D1 → Edit** (the workflow applies database migrations).
4. Limit **Account Resources** to your account and **Zone Resources** to `logfn.io`.
5. Create the token and copy it. It is shown once.

Your **Account ID** is on the right of the `logfn.io` overview page.

If you already have a token for another repository, create a separate one for this repository rather than reusing it: this repository is public, and a token of its own can be revoked alone.

## 3. Create the database

From the repository root, once `apps/api` exists:

```bash
cd apps/api
npx wrangler login          # opens the browser
npx wrangler d1 create pkgeo
```

The command prints a `database_id`. **Do not paste it into the committed `wrangler.toml`.** The committed file carries a placeholder; keep the real ID for step 5 and, for your own local deploys, in an untracked copy or an environment variable as the Worker project's README describes.

Create the tables:

```bash
npx wrangler d1 migrations apply pkgeo --remote
```

## 4. First deploy and the secret

```bash
npx wrangler deploy                         # creates the Worker and geo-api.logfn.io
npx wrangler secret put TURNSTILE_SECRET    # paste the secret key from step 1
```

- The Worker's route is a **custom domain**, so Cloudflare creates the DNS record and the certificate for `geo-api.logfn.io` on the first deploy. You do not add a DNS record yourself.
- Secrets are stored encrypted in Cloudflare and kept across deploys.
- The rate limit (10 requests per 10 seconds per address) is a binding declared in `wrangler.toml`. It needs no dashboard setup. Its period can only be 10 or 60 seconds.

Check it:

```bash
curl -s https://geo-api.logfn.io/api/health
curl -si -X OPTIONS https://geo-api.logfn.io/api/lists -H "Origin: https://geo.logfn.io" -H "Access-Control-Request-Method: POST" | head -5
curl -sI https://geo-api.logfn.io/s/all/10/82/ | head -5
```

The second should allow `https://geo.logfn.io` and refuse any other origin. The third should return `200` with `content-type: text/html`.

## 5. GitHub secrets and variable

Add these to the existing **`production` environment** (Settings → Environments → production → Environment secrets). Environment secrets are only available to jobs on `main`.

| Secret | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | the token from step 2 |
| `CLOUDFLARE_ACCOUNT_ID` | your account ID |
| `D1_DATABASE_ID` | the `database_id` from step 3 |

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

`TURNSTILE_SECRET` is **not** a GitHub secret. It lives only in Cloudflare (step 4).

## 6. Azure Front Door: send share links to the Worker

Share links stay on `geo.logfn.io`. Front Door forwards `/s/*` and `/l/*` to the Worker and everything else to storage. This is the only Azure change; it uses the variables from `deploy/azure-setup.md`, step 0.

Do this **after** step 4 answers correctly and **before** the game deploy that stops shipping the static share pages.

```bash
# An origin group for the Worker. Health probes are switched off on purpose:
# Front Door probes from all of its locations, which would use up the Worker's
# daily request allowance. With a single origin a probe decides nothing anyway.
az afd origin-group create --resource-group "$RG" --profile-name "$AFD_PROFILE" \
  --origin-group-name geo-worker --enable-health-probe false \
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
  --patterns-to-match "[/s/*,/l/*]" --enabled-state Enabled \
  --cache-configuration "{query-string-caching-behavior:IgnoreQueryString,compression-settings:{is-compression-enabled:true,content-types-to-compress:[text/html]}}"
```

Points to check:

- **No origin path** on this route. The Worker receives `/s/...` and `/l/...` as they are.
- **The more specific pattern wins.** `/s/*` and `/l/*` go to the Worker; the existing `geo` route keeps `/*`.
- **The origin host header must be `geo-api.logfn.io`**, or Cloudflare will not know which Worker the request is for.
- **Caching is on.** The Worker marks a preview page as cacheable for a day, so a crawler or a visitor is usually answered by Front Door without reaching the Worker.
- If `--enable-health-probe` is refused by your CLI version, create the group with the probe options from `deploy/azure-setup.md` and then switch the probe off in the portal (origin group → Health probes → disabled).

A new route takes a few minutes to spread. Until then Front Door may show its "configuration not found" page for those paths.

Check:

```bash
curl -sI https://geo.logfn.io/s/all/10/82/ | grep -i -E 'HTTP|content-type|cache-control|x-cache'
curl -s  https://geo.logfn.io/s/all/10/82/ | grep -o '<meta property="og:[^>]*>' | head
curl -sI https://geo.logfn.io/ | head -1        # the game itself, still from storage
```

Then paste a share link into the [Facebook sharing debugger](https://developers.facebook.com/tools/debug/) and the [LinkedIn post inspector](https://www.linkedin.com/post-inspector/).

## Keeping the Worker available

- **Workers do not sleep.** There is nothing to keep warm and no ping to schedule; a request starts the Worker in a few milliseconds.
- **The real limit is the daily request allowance.** Three things protect it: Front Door caches preview pages for a day, health probes are off (step 6), and the rate limit stops a single address from flooding the API.
- **Watching it:** the dashboard shows requests and errors under **Workers & Pages → the Worker → Metrics**, and D1 usage under **Storage & Databases → D1**. If the game grows past the free allowance, the Workers Paid plan removes the daily cap.
- The Free plan includes one WAF rate-limiting rule per zone. If it is already used by another site on `logfn.io`, leave it; the Worker's own rate limit covers this API.

## Operating it

Remove a list (for example at someone's request). Find its id in the list's link (`/l/{id}/`):

```bash
cd apps/api
npx wrangler d1 execute pkgeo --remote --command "DELETE FROM lists WHERE id = '<id>'"
npx wrangler d1 execute pkgeo --remote --command "DELETE FROM score_counts WHERE game_type = 'list-<id>'"
```

Its preview page may stay in Front Door's cache for up to a day; purge `/l/<id>/*` on `geo.logfn.io` to remove it at once.

Look at the numbers:

```bash
npx wrangler d1 execute pkgeo --remote --command "SELECT COUNT(*) FROM lists"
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

`wrangler dev` runs the Worker with a local D1 database and needs no Cloudflare account. Use Turnstile's published always-pass test keys in an untracked `.dev.vars` file, and point the game at the local API through its dev configuration. The exact commands are written into the Worker project's README in Revision 1.
