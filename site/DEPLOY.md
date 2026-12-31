# Hosting and deployment

The only public target is `https://zudo-vectors.zudolab.dev` on the dedicated
`zudo-vectors` static assets Worker. [Pull requests](../.github/workflows/site.yml)
verify the site and dry-run deployment without provider credentials. Use the
[site commands](README.md) for local previews. [npm releases](../RELEASE.md)
have a separate manifest and OIDC workflow. They do not provision the site.

## One-time production setup

Check for competing Pages projects, redirects and Git integrations. Keep HTML
rewriting and analytics injection off this hostname so the served bytes match
the receipt.

- **No Worker or domain yet.** Keep automatic deployment on HOLD. Both
  [first-site attempts](#first-site-only) are consumed. A single successor
  requires separate owner execution approval. Do not create a Worker or
  attach a domain by hand. Stop if only part of the target exists.
- **Existing, verified site.** Skip bootstrap. Complete the operator preflight
  before enabling [Canonical site](../.github/workflows/main-deploy.yml).

After opt-in, ordinary pushes to `main` build, verify and deploy automatically
through `site-production`. Leave the initial deployment ID pinned. Subsequent
pushes verify the previous activation proof without another bootstrap, manual
upload or npm release.

## Operator preflight

1. Keep the repository variable `VECTORS_SITE_AUTODEPLOY` unset during review and the framework merge. Only a subsequent, ordinary first-attempt push to main can deploy. Pull requests and reruns have no deployment path.
2. Independently verify the dedicated assets-only Worker `zudo-vectors` in the intended account. Require an approved active deployment serving one version at 100%, no bindings, schedules or Worker routes, and only the enabled production custom domain `zudo-vectors.zudolab.dev`. Verify TLS, ownership and DNS separately. Disable workers.dev, version URLs and domain previews. Check for competing zone routes. Record the known good deployment and version privately. If anything is unknown, stop.
3. Protect the GitHub environment `site-production` for main only. Use environment secrets in `site-production` for `CLOUDFLARE_ACCOUNT_ID`, `VECTORS_SITE_WORKER_ID` (immutable Worker ID), `VECTORS_SITE_DOMAIN_ID` (custom domain ID), `VECTORS_SITE_INITIAL_DEPLOYMENT_ID` (approved deployment ID, distinct from its version ID) and `CLOUDFLARE_API_TOKEN`. Restrict the token to Workers Scripts Edit on the intended account and Workers Routes Read on the intended zone. Verify read access to Worker details, domains, triggers, versions and deployments. Never put values in issues or logs.
4. While on HOLD, verify the four IDs privately against the approved target. Retire any previous ordinary variables containing those IDs. Leave same-named repository and organization secrets unset. The final promotion step alone receives these secrets. Keep debug tracing disabled. Never echo the values or pass them through job outputs or artifacts. The activation proof contains only a digest.
5. After independent approval, the operator may set the repository variable `VECTORS_SITE_AUTODEPLOY` to exactly `true`. Keep concurrent dashboard or CLI writers off this Worker. The provider API does not offer an atomic transaction spanning the last target check and activation.

## Required provider responses

The deployment history request uses `page=1&per_page=1`. Cloudflare documents the first deployment as active. Require first-page metadata and exactly one record before upload, before activation and after activation. Older pages are irrelevant to the active version. Domains, routes and bindings still require complete lists.

Verify matching string arrays for the Worker's `tags` and the service's `default_environment.script.tags` in production. Empty arrays are valid. Missing or inconsistent data and any `cf:service=` or `cf:environment=` tag stop promotion. The standalone build declares no grouped environments. With grouping tags present, cf 1.1.0 can issue a `PATCH` to `script-settings` during version upload. Stop for operator review on a conflict.

The tag check cannot prevent concurrent edits between inspection and the CLI's own reads. A dry run or mock cannot establish the actual provider response shape or prove that a live CLI invocation never writes settings. Keep the opt-in off until the operator has verified these readbacks and exclusive access.

## Verification and recovery

The verification job builds on the repository toolchain. It installs cf 1.1.0 separately under Node 24.22.0 with strict engine checks. To reproduce offline after installation and admission, set `VECTORS_CF_CLI` to the absolute path of `node_modules/cf/bin/cf` in that separate installation and run `node site/deploy.js --dry-run` with Node 24.22.0. No account credentials are needed. The PR workflow retains the legacy cache-only smoke check.

The production job verifies the same-run receipt digest, commit, tree, 259 asset files and CLI build output. It uploads a version without changing traffic, checks the target and current main again, and activates only that version. It never uses force or provisions routes. After checking canonical hashes, headers and compression, a credential-free job records a digest of the target IDs, commit, deployment and version. A later main push checks that exact digest against the successful ancestor run.

On failure, disable opt-in and inspect the active version before any new push. A failed run can leave an unactivated version or a live version awaiting verification. Coordinate any rollback separately using the recorded prior version. Manual deployments, failed prior runs and unavailable run history require a new independent preflight before changing the approved deployment ID. Never retry a deployment job or override a conflict.

## First site only

**HOLD.** [Run 52255195071](https://github.com/Takazudo/zudo-vectors/actions/runs/52255195071)
consumed run 1, attempt 1. Verification passed and provisioning stopped.
The provider audit recorded five successful GETs ending with the service
domain lookup and no provisioning write. The historical response body is
unavailable. Replaying the current empty response reproduces a stop at that
lookup, but cannot establish the exact historical cause.

[Run 52957088535](https://github.com/Takazudo/zudo-vectors/actions/runs/52957088535)
consumed run 2, attempt 1. Verification job `163960632902` passed. Provisioning
job `163963367603` stopped at step 6 with `Stage=worker-inventory check=envelope`
and `provider-write-attempted=no`. Replaying the measured Worker response below
against the original validator reproduces this stop. The historical body is
unavailable, so the exact cause remains unconfirmed.

**Both slots are permanently consumed.** Preserve both records. Never rerun
either attempt. Engineering approval and a merge do not authorize execution.
Keep temporary access retired until a separate owner decision on the exact
evidence below. Leave `VECTORS_SITE_AUTODEPLOY` unset.

### Diagnosing a stop

A controlled failure reports a fixed stage and check, without exception
text, URLs, credentials, identifiers or response bodies. The stage indicates
the last operation being checked. For example, `hostname-dns` with `metadata`
means the DNS list failed its completeness checks. `access` means an HTTP
401 or 403. Check the intended permissions privately without widening scope.

`provider-write-attempted=no` means this invocation had not reached its first
provider write. The flag changes to `yes` immediately before sending and
stays set, including after a conflict or a lost reply. It cannot prove that
a request reached the provider or succeeded. Treat missing diagnostics,
cancellation or any uncertainty as an unknown outcome.

### Single successor subject to execution approval

Only run **3**, attempt **1** of workflow `470303294` can qualify. Before
dispatch require exactly two historical records across all branches, events
and statuses. Match each to its direct run and both original attempt 1 jobs.
Both runs must have completed with failure, with successful verification
and a failed provisioning step 6. Retain the original receipts and private
reconciliation evidence.

| Consumed run | Commit | Successful verify | Failed provision |
| --- | --- | --- | --- |
| 1 · `52255195071` | `a5d49e03822ca8a96f479ccad2b61412f04cfa7e` | `161595526525` | `161598220088` |
| 2 · `52957088535` | `96e60b452d4e4ebea792d64668763c78bcd6da8d` | `163960632902` | `163963367603` |

After dispatch each unfiltered history read must return exactly those two
failures and the sole in-progress successor. The guard requests four rows
and checks the list twice around the job evidence. All three runs must
match their direct records, with distinct IDs, the same owner and repository,
owner actor and triggering actor, workflow path and manual dispatch on main.
The successor must match the reviewed current main SHA. Stop on missing,
expired or additional records, a rerun, cancellation or disagreement.
Never reset the counter. Run 4 and later runs are ineligible.

### Publication scope

The normal workflow cannot provision a missing Worker. The separate
`bootstrap-site.yml` workflow accepts only a manual dispatch on reviewed main.
Keep `VECTORS_SITE_AUTODEPLOY` unset throughout this procedure. A merge or PR
cannot start the bootstrap. Never use this procedure to repair or replace a site.

The **First canonical site** workflow allows one successor. Its two
stages require one operator. No cross-resource transaction is available or
required. Keep other dashboard, CLI and automation writers off these targets
until verification finishes.

- **Create the private site.** After checking the approved build and Worker
  inventory, repeat the account, zone, exact and wildcard DNS, route and
  custom domain checks. Use Cloudflare’s [Create Worker](https://developers.cloudflare.com/api/resources/workers/subresources/beta/subresources/workers/methods/create/)
  operation for `zudo-vectors`. A name conflict ends the run. Never adopt an
  existing Worker. Verify its returned ID and empty version list before
  uploading the approved assets. Confirm the first version is active at
  100% with no public subdomain, previews, bindings or routes.
- **Connect the hostname.** Check the proposed addition, Worker ID and active
  version again. Recheck ownership and absence immediately before requesting
  only `zudo-vectors.zudolab.dev` with all overrides off. Check both domain
  lookups and the active deployment before and after public HTTPS verification.
  Confirm DNS, TLS, served bytes and the identity digest before handoff.

A concurrent change can still occur between a read and a write. On conflict,
a lost response or an uncertain outcome, stop at that stage. An HTTP 202 only
acknowledges an intermediate upload bucket. Never retry a write, switch to
another provisioning method or delete a partial site. Record the last
confirmed state privately and freeze further action for independent review.

### Operator steps after independent review

1. Require independent review of the exact successor PR head and all four
   ordinary PR checks passing on attempt one before merge. Obtain independent
   acceptance of the private reconciliation of both failed attempts. Verify
   fresh merged-main evidence as described below. Obtain explicit owner
   execution approval covering the exact main SHA, tree, both push run IDs,
   receipt, temporary minimum access, this single slot, the approval deadline
   and mandatory cleanup.
   A reviewed merge alone grants no permission to execute. Maintain exclusive
   control of the account target, zone, repository settings and main.
   Independently verify account ownership, the active zudolab.dev zone, absence
   of the Worker, exact hostname, wildcard DNS and conflicting Worker routes.
   Stop on any ambiguity. Confirm certificate issuance is available.
2. Verify **First canonical site** has workflow ID `470303294`, the expected
   path `.github/workflows/bootstrap-site.yml` and only the two pinned predecessors
   and jobs above. GitHub assigns each
   [workflow run number](https://docs.github.com/en/actions/reference/workflows-and-actions/variables)
   before jobs start. Reserve only run **3**, attempt **1**
   of this workflow. A new dispatch increments the run number. A rerun keeps
   that number and increments the attempt. Either consumes the opportunity,
   even if a job was skipped. Never test by dispatching.
3. Require successful first-attempt contract and canonical push runs on the
   reviewed main SHA. Check the canonical HOLD step succeeded and deployment
   and activation were skipped. Verify the exact git tree and the I07 receipt
   SHA-256 printed by that canonical run against a clean rebuild. The operator
   must check that log independently. The bootstrap checks the successful
   jobs and reproduces the pinned receipt without downloading job logs.
4. Protect a separate GitHub environment `site-bootstrap` for the `main`
   **branch only**, excluding tags. No pending reviewer or timer is needed.
   Leave existing protections intact. Audit every workflow on main for
   access to this environment and keep the owner in control of all writers.
   A branch restriction alone cannot restrict access to one workflow.
   Store the approved `CLOUDFLARE_ACCOUNT_ID`, `VECTORS_ZONE_ID` and dedicated
   short-lived `VECTORS_BOOTSTRAP_TOKEN` as **environment secrets** only in
   `site-bootstrap`. Leave same-named repository and organization secrets unset.
   GitHub can show ordinary step environment variables in public logs. Never
   pass these IDs in dispatch inputs, variables, outputs, summaries or artifacts.
   Only the final approved step receives them. Keep debug tracing disabled.
   Scope Workers Scripts Edit to that account and Zone Read, DNS Read
   and Workers Routes Read to that zone. Require Worker, version, deployment,
   domain, service and schedule reads and Worker creation, assets upload,
   version creation and custom-domain attachment. No DNS Edit, route writes,
   global key, npm or repository write token. If the provider requires additional
   privileges, stop for independent review. GitHub's job token uses only
   contents and Actions read. Keep provider IDs and credentials out of logs and PRs.
5. Immediately before dispatch, set the **repository variable**
   `VECTORS_BOOTSTRAP_APPROVAL` to this single line. Substitute the full
   lowercase commit, tree, decimal GitHub run IDs from the two push run URLs
   in that order, lowercase I07 digest and the approved expiry as ten decimal
   Unix seconds (UTC). Use single spaces. This public
   authorization contains no account IDs, zone IDs or secrets. Do not set
   same-named environment or organization variables.

   ```text
   CREATE zudo-vectors.zudolab.dev 470303294/3/1 AFTER-52255195071-52957088535 <sha> <tree> <contract-run-id> <canonical-run-id> <receipt> EXPIRES-<unix-seconds>
   ```

   Set the deadline at most one hour ahead, before the temporary token expires.
   The guard requires a matching GitHub creation time on both history reads
   and the direct record. The deadline must be within one hour of that time.
   Queuing and setup count against this window. At or after expiry, stop.
   Never extend the deadline in flight. Neither earlier approval format
   qualifies.

6. Immediately repeat the exclusive-control, clean-target and predecessor
   checks. Stop on any change or uncertainty. The repository owner
   `Takazudo` alone may now dispatch **First canonical
   site** once on `main` with that `sha`, `receipt` and `confirm` set to
   `CREATE zudo-vectors.zudolab.dev`. The operator selects the unique run
   before dispatch. There is no run ID to guess or variable to change while
   the workflow executes. The first job has no provider secrets. It checks
   the signed-in actor, current main, exact rebuild, approval and
   [workflow history](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow).
   Only the matching in-progress successor can pass its GitHub run ID to the
   production step. This is the ID assigned by GitHub to the selected run,
   distinct from its workflow-local number. Verification also passes the
   SHA-256 of the complete public approval line (UTF-8, no newline). The
   final step checks the handoff, approval digest, deadline and evidence
   before provider access, every write and the final proof. An additional
   visible run, changed main, cancellation or uncertain response stops
   progress. Keep exclusive control throughout.
   Treat the approval as fixed for that run. Changing a variable does not
   reliably revoke an in-flight job. Cancel and revoke the temporary token
   if approval is withdrawn. Neither revocation nor expiry can recall a request
   already sent. Freeze and reconcile any partial or uncertain result.
7. Remove the approval variable, temporary environment secrets and temporary
   bootstrap access and revoke the short-lived token after **any** outcome,
   including a skipped job, cancellation or failed setup. Confirm removal.
   Never automatically delete, adopt or replay a partial deployment. Freeze
   uncertain state for independent reconciliation. On success,
   check the job summary against fresh private provider reads.
   Require the new Worker ID, only the approved domain ID, the first active
   deployment ID and its single 100% version ID. Recompute the lowercase
   SHA-256 of UTF-8 `JSON.stringify([accountId, workerId, domainId, sha, deploymentId, versionId])`
   and match the activation digest. Independently verify DNS, TLS and site
   contents, including all 259 files, both localized 404s, headers and
   compression. Confirm all five domain reads agree, the first version
   holds 100% of traffic and no other routes, bindings, schedules, subdomain
   or previews are active. Preserve domain ID case and length in the proof.
   Only then pass the verified IDs to the normal operator preflight above,
   using the deployment ID for `VECTORS_SITE_INITIAL_DEPLOYMENT_ID`.
   Normal opt-in remains a separate approval.

### Bootstrap response checks

Require an explicit successful bootstrap response, a result field and an empty
error array. Any messages must also be an empty array. Only the documented
Direct Uploads manifest session and the narrowly defined Worker inventory
and domain reads below allow both `errors` and `messages` to be explicitly null.
Stop on missing errors, mixed nulls, unknown fields or malformed values.
Only the four changeset categories `added`, `removed`, `updated` and
`conflicting` are recognized. Additional categories stop domain attachment.

Use the account's [List Workers](https://developers.cloudflare.com/api/workers/methods/list/)
endpoint. It supports numbered pages starting at one, up to 100 Workers per
page, and ascending name order. Read the unfiltered inventory twice using
`per_page=100&order_by=name&order=asc`. Each pass must return the same ordered
Worker IDs and names. For example, 165 Workers require pages of 100 and 65
in each pass. Pages applications do not count toward the Worker inventory.

The published schema describes arrays. A measured first page instead had
both fields explicitly null, 100 rows, `total_count=172` and no `total_pages`.
Only the private inventory reader may accept this variant on an HTTP 200
GET of `/workers/workers?page=N&per_page=100&order_by=name&order=asc` under
the approved account. Require exactly `success` (true), `result` (a nonempty
array), `result_info` (the complete metadata below), `errors` and `messages`.
The returned page must match the requested number. An empty inventory still
requires the ordinary array envelope. No other endpoint or write inherits
this exception.

The bootstrap accepts at most three pages per pass (300 Workers). Require
`page`, `per_page`, `count` and `total_count` on every Worker page. List Workers
may omit `total_pages` from pagination metadata. Compute the page count as
`ceil(total_count / per_page)` after verifying an integer total from 0 to 300
and a page size of 100. Any reported `total_pages` must agree. For an empty
inventory, read page one and accept zero or one reported page. Require exact
row counts, stable totals, unique immutable IDs and case-insensitively unique
names. Stop before creation on any target collision, missing identity,
inconsistent pagination, cursor, inventory change or exceeded limit. Never
infer absence from a partial list. Two reads cannot lock the account. Keep
exclusive access and the create-only request in place.

[List Domains](https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/list/)
has no page controls. Query `service=zudo-vectors` and
`hostname=zudo-vectors.zudolab.dev` separately. For these exact queries,
require an array and a `result_info` object with exactly four fields. Require
`page` to equal 1 and `per_page`, `count` and `total_count` each to equal the
array length. Require zero rows before attachment and one matching domain
afterwards. Missing metadata, extra keys (including `total_pages` or a
cursor), contradictory counts and multiple rows stop the bootstrap.

Both exact filtered GETs returned HTTP 200 with `success: true`, `result: []`,
`errors: null` and `messages: null` on the empty target. Before attachment,
require the complete zero counts above. Any existing domain stops the run.

Read-only checks of an existing domain also found paired nulls on one-row
responses to both filters. The target's own attached response is still
unknown. Only after the single no-override attachment PUT succeeds may the
bootstrap accept a one-row null pair. Require an exact filtered GET, HTTP
200, explicit success and all four metadata values equal to one. The row
must contain exactly `id`, `cert_id`, `zone_id`, `zone_name`, `service`,
`environment`, `hostname`, `enabled` and `previews_enabled`. Require the
approved zone and service, production environment, exact canonical host,
enabled domain and disabled previews.

The [domain ID](https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/list/)
is an immutable string. For a one-row null pair require the observed 40
hexadecimal characters and a certificate ID in lowercase UUID form. Reject
all-zero IDs. An ordinary array response can also use the legacy 32-character
hexadecimal domain ID, for which the certificate field may be absent.
Account, zone and Worker IDs retain their 32-character rules.

Pin the complete first service row provisionally. Both service and hostname
must return the identical fields and values before and after HTTPS checks.
Preserve ID case and length in every comparison and in the activation digest.
Any drift, missing evidence or uncertain attachment stops verification.
Keep HOLD and preserve both consumed attempts.

[List Worker Versions](https://developers.cloudflare.com/api/resources/workers/subresources/beta/subresources/workers/subresources/versions/methods/list/)
uses the newly created Worker’s immutable ID and exactly `page=1&per_page=2`.
Require both values in the response and require `count` and `total_count`
to match the array length. Only `total_pages` may be omitted. If present,
it must be one for a single version and zero or one for an empty list. Reject any extra field,
cursor, partial result or second version. Require zero versions before upload
and again before activation. Afterwards require exactly version number one
with the ID returned by creation and verified in the active deployment.

Deployment and DNS lists must provide complete first-page
metadata. The requested page size, returned count, total count and total pages
must agree with the actual rows. An empty list can report zero or one page.
Single-page route, binding and schedule reads may omit pagination.
Reject partial metadata, cursor signals and additional pages. Before and after
HTTPS checks, verify the approved account and active zone again. Both Worker
and hostname lookups must identify that exact zone and domain.

The credentialed step uses create-only Worker POST with both public subdomain
flags off and [Direct Uploads](https://developers.cloudflare.com/workers/static-assets/direct-upload/).
It requires a verified Worker inventory, no versions, all unique assets
requested, 258 files plus the checked `_headers` module, and a first version
on the returned immutable Worker ID. It attaches no domain until that assets-only
version is active and verified. In unattended mode cf 1.1.0 can enable conflict
overrides. The bootstrap uses the [CLI domain changeset protocol](https://github.com/cloudflare/workers-sdk/blob/acc1aba9c1f0515ade1b228ed4c7f6ad8480c539/packages/deploy-helpers/src/triggers/publish-routes.ts)
with all overrides false. It requires exactly one addition and no removals,
updates or conflicts. These CLI-specific endpoints and beta response shapes
require operator verification. Mocks cannot establish live compatibility.
There is no fallback to an unconditional domain update.

Every write is single-attempt. Only public DNS, certificate and stale edge
reads have bounded waits. HTTPS verification checks all successful paths,
localized 404s, headers, bytes and compression. A failure can leave an
unrouted Worker, a staged upload, an active private version or a public domain
pending verification. Freeze further dispatches, revoke the temporary token
and inspect actual state before a separately reviewed recovery. Never rerun,
blindly delete resources or infer success from partial state.
