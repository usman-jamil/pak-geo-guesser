# Deploying the game to Azure

The game is served at `https://geo.logfn.io` from the `geo/` folder of an existing Azure Storage static website, through an existing Azure Front Door profile. Both already serve another website. GitHub Actions checks and builds the game on every push to `main`, and publishes it when a tag named `prod-*` is pushed.

```
Player ──DNS──▶ geo.logfn.io
       ──HTTPS──▶ Azure Front Door (existing profile and endpoint)
                    │ new route for geo.logfn.io, origin path /geo
                    ▼
                  Storage static website, $web container
                    ├── (the other website's files: never touched)
                    └── geo/   ← the game
                    ▲
GitHub Actions ─────┘ build → upload into geo/ → purge geo.logfn.io
```

**This repository is public.** Do not commit the real names or IDs of the Azure resources. This guide uses placeholders; the real values go into GitHub as secrets (step 5). Workflow logs of a public repository are public too, which is why even the resource names are stored as secrets: GitHub masks secrets in logs.

Nothing in this guide creates a storage account or a Front Door profile. It adds a custom domain, a route, a DNS record and a deploy identity to what is already there.

Run the Azure steps in [Azure Cloud Shell](https://shell.azure.com) or locally after `az login`. The Front Door commands use the syntax of the CLI's `cdn` extension 1.0 (list options in square brackets). **These commands were written from the existing site's setup and have not been run for the game yet**; check each result as you go.

## 0. Names used below

Fill these in from the existing website's setup. Keep them in your shell only.

```bash
SUBSCRIPTION_ID="<subscription id>"        # az account show --query id -o tsv
RG="<resource group of the existing site>"
STORAGE="<existing storage account>"
AFD_PROFILE="<existing Front Door profile>"
AFD_ENDPOINT="<existing Front Door endpoint>"
ORIGIN_GROUP="<existing origin group that points at the storage website>"
GAME_HOST="geo.logfn.io"
GITHUB_REPO="usman-jamil/pak-geo-guesser"

az account set --subscription "$SUBSCRIPTION_ID"
```

To look up the endpoint and origin group names, and to confirm none of the variables is empty before going on:

```bash
az afd endpoint list --resource-group "$RG" --profile-name "$AFD_PROFILE" --query "[].name" -o tsv
az afd origin-group list --resource-group "$RG" --profile-name "$AFD_PROFILE" --query "[].name" -o tsv
echo "$RG / $STORAGE / $AFD_PROFILE / $AFD_ENDPOINT / $ORIGIN_GROUP"
```

An empty variable makes later commands fail with errors such as `Property id '' ... is invalid`.

## 1. Before anything else: protect `geo/` from the other website's deploy

The two websites share one container, so each deploy must leave the other's files alone.

- **This repository's workflow** only writes and deletes under `geo/`, and its identity is limited to that folder (step 4).
- **The other website's workflow must be changed first.** Its clean-up step deletes every file in `$web` that is not part of that website. Unchanged, it would delete the whole game on its next run. In its "remove files" step, exclude the folder from the list of remote files:

  ```bash
  az storage blob list ... --query "[].name" -o tsv --num-results "*" --only-show-errors \
    | grep -v '^geo/' | sort > remote.txt
  ```

Make that change before the first game deploy.

## 2. Front Door: custom domain and route

### Custom domain with a managed certificate

```bash
az afd custom-domain create --resource-group "$RG" --profile-name "$AFD_PROFILE" \
  --custom-domain-name geo --host-name "$GAME_HOST" \
  --certificate-type ManagedCertificate --minimum-tls-version TLS12

# The token for the DNS TXT record in step 3
az afd custom-domain show --resource-group "$RG" --profile-name "$AFD_PROFILE" \
  --custom-domain-name geo --query "validationProperties.validationToken" -o tsv
```

### Route

The route sends `geo.logfn.io` to the same storage origin, but under the `/geo` folder, so the browser sees the game at the domain root.

```bash
GEO_ID=$(az afd custom-domain show --resource-group "$RG" --profile-name "$AFD_PROFILE" \
  --custom-domain-name geo --query id -o tsv)

az afd route create --resource-group "$RG" --profile-name "$AFD_PROFILE" --endpoint-name "$AFD_ENDPOINT" \
  --route-name geo --origin-group "$ORIGIN_GROUP" --origin-path /geo \
  --formatted-custom-domains "[{id:$GEO_ID}]" --link-to-default-domain Disabled \
  --supported-protocols "[Http,Https]" --https-redirect Enabled --forwarding-protocol HttpsOnly \
  --patterns-to-match "[/*]" --enabled-state Enabled \
  --cache-configuration "{query-string-caching-behavior:IgnoreQueryString,compression-settings:{is-compression-enabled:true,content-types-to-compress:[text/html,text/css,application/javascript,text/javascript,application/json,image/svg+xml]}}"
```

Points to check:

- **`--link-to-default-domain Disabled`.** The existing route already answers on the endpoint's own `*.azurefd.net` host name for `/*`. Two routes cannot share a host name and pattern, so this route answers on `geo.logfn.io` only.
- **The origin must be the storage account's static website endpoint** (`<account>.z<N>.web.core.windows.net`), with the origin host header set to the same name. The existing origin already is. The plain blob endpoint would not resolve `/s/all/10/82/` to its `index.html`, and the share pages depend on that.
- **Query strings are ignored for caching**, which suits a site where every URL is a file.

### What gets cached for how long

Front Door follows the `Cache-Control` headers the workflow sets on upload:

| Files | Cache | Why |
|---|---|---|
| `assets/` (script, styles, fonts) | 1 year, immutable | Names include a hash of the content |
| `map/*.json`, `locations/*.json` | 5 minutes | Fixed names; stored gzipped with `Content-Encoding: gzip` |
| `index.html`, share pages, share images | 5 minutes | Fixed names |

Every deploy also purges `geo.logfn.io/*`.

## 3. DNS

Get the endpoint's host name:

```bash
az afd endpoint show --resource-group "$RG" --profile-name "$AFD_PROFILE" \
  --endpoint-name "$AFD_ENDPOINT" --query hostName -o tsv
```

Add two records for `logfn.io` at the DNS provider:

| Type | Name | Content | Proxy |
|---|---|---|---|
| TXT | `_dnsauth.geo` | the validation token from step 2 | (n/a) |
| CNAME | `geo` | the endpoint host name (`….azurefd.net`) | **DNS only**, if the provider offers a proxy |

- If the provider's own proxy is switched on for the record, Front Door cannot validate the domain or issue its certificate.
- Keep the `_dnsauth.geo` record afterwards; Front Door uses it when it renews the certificate.
- The token expires after about a week. A new one: `az afd custom-domain regenerate-validation-token --resource-group "$RG" --profile-name "$AFD_PROFILE" --custom-domain-name geo`.

Check progress (it usually takes from a few minutes to an hour); the domain should reach `Approved`:

```bash
az afd custom-domain show --resource-group "$RG" --profile-name "$AFD_PROFILE" --custom-domain-name geo \
  --query "{host:hostName, validation:domainValidationState, provisioning:provisioningState}" -o table
```

## 4. A deploy identity for this repository

GitHub signs in to Azure with OpenID Connect, so no password or storage key is stored anywhere. The game gets **its own identity**, separate from the other website's, because this repository is public:

- Azure only accepts tokens issued for this repository's `production` environment, which GitHub limits to tags named `prod-*`. A pull request from a fork cannot get one.
- The identity can only read, write and delete blobs under `geo/` in `$web`.
- On Front Door it can only purge the cache.

### GitHub environment

```bash
gh api -X PUT "repos/${GITHUB_REPO}/environments/production" \
  -F "deployment_branch_policy[protected_branches]=false" \
  -F "deployment_branch_policy[custom_branch_policies]=true"
gh api -X POST "repos/${GITHUB_REPO}/environments/production/deployment-branch-policies" \
  -f name='prod-*' -f type=tag
```

Or in the repository: **Settings → Environments → New environment**, name `production`, then **Deployment branches and tags → Selected branches and tags → Add rule → Tag → `prod-*`**.

If the environment was set up earlier with a rule for the `main` branch, add the tag rule and remove the branch one: deploys no longer run from the branch.

### App registration and trust

```bash
# The subject GitHub puts in its tokens. Newer repositories use a format that
# includes owner and repository IDs, so read the prefix from GitHub.
SUB_PREFIX=$(gh api "repos/${GITHUB_REPO}/actions/oidc/customization/sub" --jq '.sub_claim_prefix // empty')
SUB_PREFIX=${SUB_PREFIX:-repo:${GITHUB_REPO}}
echo "${SUB_PREFIX}:environment:production"

APP_ID=$(az ad app create --display-name "github-geo-game-deploy" --query appId -o tsv)
az ad sp create --id "$APP_ID"

az ad app federated-credential create --id "$APP_ID" --parameters "{
  \"name\": \"github-production\",
  \"issuer\": \"https://token.actions.githubusercontent.com\",
  \"subject\": \"${SUB_PREFIX}:environment:production\",
  \"audiences\": [\"api://AzureADTokenExchange\"]
}"
```

If the deploy fails at the Azure sign-in with `AADSTS700213: No matching federated identity record`, the log shows the subject GitHub presented; make the credential's subject match it exactly.

### Storage: the `geo/` folder only

The role is assigned on the `$web` container with a condition, so blob reads, writes and deletes are only allowed where the path starts with `geo/`. Listing is left open, since the workflow lists the folder to find stale files.

```bash
STORAGE_ID=$(az storage account show --name "$STORAGE" --resource-group "$RG" --query id -o tsv)

cat > condition.txt <<'EOF'
(
 (
  !(ActionMatches{'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read'} AND NOT SubOperationMatches{'Blob.List'})
  AND
  !(ActionMatches{'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write'})
  AND
  !(ActionMatches{'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/add/action'})
  AND
  !(ActionMatches{'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/delete'})
 )
 OR
 (
  @Resource[Microsoft.Storage/storageAccounts/blobServices/containers:name] StringEquals '$web'
  AND
  @Resource[Microsoft.Storage/storageAccounts/blobServices/containers/blobs:path] StringStartsWith 'geo/'
 )
)
EOF

az role assignment create --assignee "$APP_ID" --role "Storage Blob Data Contributor" \
  --scope "${STORAGE_ID}/blobServices/default/containers/\$web" \
  --condition "$(cat condition.txt)" --condition-version "2.0"
```

Read the assignment back and confirm the condition is stored: `az role assignment list --assignee "$APP_ID" --all -o json`.

### Front Door: purge only

A built-in role that can purge (CDN Profile Contributor) can also change every route in the profile, including the other website's. A small custom role avoids giving a public repository that much:

```bash
AFD_ID=$(az afd profile show --resource-group "$RG" --profile-name "$AFD_PROFILE" --query id -o tsv)

cat > purge-role.json <<EOF
{
  "Name": "Front Door Cache Purger",
  "Description": "Can purge the cache of Front Door endpoints, nothing else.",
  "Actions": [
    "Microsoft.Cdn/profiles/read",
    "Microsoft.Cdn/profiles/afdEndpoints/read",
    "Microsoft.Cdn/profiles/afdEndpoints/purge/action",
    "Microsoft.Cdn/operationresults/*/read"
  ],
  "AssignableScopes": ["$AFD_ID"]
}
EOF
az role definition create --role-definition purge-role.json

az role assignment create --assignee "$APP_ID" --role "Front Door Cache Purger" --scope "$AFD_ID"
```

If the purge step is refused with this role, the log names the missing action; add it to the role (`az role definition update`). As a fallback, assign CDN Profile Contributor on the profile and accept the wider access.

Delete `condition.txt` and `purge-role.json` afterwards; the second contains a resource ID.

## 5. GitHub secrets and variable

All seven values are **secrets of the `production` environment** (Settings → Environments → production → Environment secrets). None is a password, but they must not appear in public logs.

| Secret | Value | Where it comes from |
|---|---|---|
| `AZURE_CLIENT_ID` | The new app's client (application) ID | `echo $APP_ID` |
| `AZURE_TENANT_ID` | Microsoft Entra tenant ID | `az account show --query tenantId -o tsv` |
| `AZURE_SUBSCRIPTION_ID` | Subscription holding the resources | `echo $SUBSCRIPTION_ID` |
| `AZURE_STORAGE_ACCOUNT` | Storage account name | `echo $STORAGE` |
| `AZURE_RESOURCE_GROUP` | Resource group name | `echo $RG` |
| `AZURE_FRONTDOOR_PROFILE` | Front Door profile name | `echo $AFD_PROFILE` |
| `AZURE_FRONTDOOR_ENDPOINT` | Front Door endpoint name | `echo $AFD_ENDPOINT` |

One **repository variable** (Settings → Secrets and variables → Actions → Variables) switches deploys on:

| Variable | Value |
|---|---|
| `DEPLOY_ENABLED` | `true` |

Until it is set, the workflow builds and tests but skips the deploy.

With the GitHub CLI, from the same shell:

```bash
gh secret set AZURE_CLIENT_ID          --repo "$GITHUB_REPO" --env production --body "$APP_ID"
gh secret set AZURE_TENANT_ID          --repo "$GITHUB_REPO" --env production --body "$(az account show --query tenantId -o tsv)"
gh secret set AZURE_SUBSCRIPTION_ID    --repo "$GITHUB_REPO" --env production --body "$SUBSCRIPTION_ID"
gh secret set AZURE_STORAGE_ACCOUNT    --repo "$GITHUB_REPO" --env production --body "$STORAGE"
gh secret set AZURE_RESOURCE_GROUP     --repo "$GITHUB_REPO" --env production --body "$RG"
gh secret set AZURE_FRONTDOOR_PROFILE  --repo "$GITHUB_REPO" --env production --body "$AFD_PROFILE"
gh secret set AZURE_FRONTDOOR_ENDPOINT --repo "$GITHUB_REPO" --env production --body "$AFD_ENDPOINT"
gh variable set DEPLOY_ENABLED         --repo "$GITHUB_REPO" --body "true"
```

### Repository settings worth checking (public repository)

- **Settings → Actions → General → Fork pull request workflows:** require approval for all outside collaborators. A fork's pull request gets no secrets and cannot reach the deploy job either way; this stops strangers from using build minutes.
- **Settings → Actions → General → Workflow permissions:** read repository contents only.
- **Protect `main`** (Settings → Branches or Rules), so only you can push to it.
- **Protect `prod-*` tags** (Settings → Rules → Rulesets → New tag ruleset, target `prod-*`, restrict creations, updates and deletions), so only you can create the tag that deploys.

## 6. First deploy and checks

1. Confirm step 1 is done in the other website's repository.
2. Push a release tag: `git tag prod-2026-12-20 && git push origin prod-2026-12-20`. Any name starting with `prod-` works; use a new name for each release.
3. Storage, directly: `https://<storage web host>/geo/` should show the game's page (its files are root-relative, so it will not fully load there; you are checking that the files arrived). `https://<storage web host>/` must still show the other website.
4. Once the domain shows `Approved`: `https://geo.logfn.io/` should load the game and `https://geo.logfn.io/s/all/10/82/` a share page.
5. Headers:

   ```bash
   curl -sI https://geo.logfn.io/ | grep -i -E 'cache-control|x-cache'
   curl -sI -H 'Accept-Encoding: gzip' https://geo.logfn.io/map/pakistan.topo.json | grep -i -E 'content-encoding|content-type|cache-control'
   ```

   The map file should report `content-encoding: gzip`.
6. Paste a share link into the [Facebook sharing debugger](https://developers.facebook.com/tools/debug/) and the [LinkedIn post inspector](https://www.linkedin.com/post-inspector/) to see the preview.

## How the workflow behaves

`.github/workflows/deploy-game.yml`:

- **On a pull request:** type-checks, tests and builds. Nothing is deployed and no secret is available.
- **On a push to `main`** (other than changes to Markdown files, the map lab or the API): type-checks, tests and builds. Nothing is deployed.
- **On a pushed tag named `prod-*`** (whatever files changed):
  1. type-checks, tests and builds the game, the share pages and the preview images;
  2. uploads the versioned assets, then the gzipped map data, then the pages;
  3. deletes files under `geo/` that are no longer part of the game;
  4. purges `geo.logfn.io/*` from Front Door.
- **Manually:** from the Actions tab. It deploys only when the chosen ref is a `prod-*` tag, which is how a release is run again.

The same tag also starts the `Deploy API` workflow, which deploys only once `DEPLOY_API_ENABLED` is `true`.

The actions it uses are pinned to commit IDs, so a changed tag cannot alter what runs with the deploy identity. Update the IDs deliberately when moving to a new release.

## Known limits

- **The 404 page is the other website's.** A wrong URL under `geo.logfn.io` shows whatever the storage account's error document is. Every game URL is a real file, so players should not meet it.
- **The storage website endpoint stays public.** The game can also be fetched from the storage host under `/geo/`, as the other website can from its root.
