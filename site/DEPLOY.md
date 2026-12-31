# Hosting and deployment

The only public target is `https://zudo-vectors.zudolab.dev` on the dedicated
`zudo-vectors` static assets Worker. [Pull requests](../.github/workflows/site.yml)
verify the site and dry-run deployment without provider credentials. Use the
[site commands](README.md) for local previews. [npm releases](../RELEASE.md)
have a separate manifest and OIDC workflow. They do not provision the site.

## Ordinary delivery from main

[Canonical site](../.github/workflows/main-deploy.yml) is the only delivery
workflow. Leave `VECTORS_SITE_AUTODEPLOY` unset until the owner has an
independently verified baseline and separately approves enabling delivery.
Verification still runs on main. With opt-in enabled, the next ordinary push
to main verifies and promotes the same build through `site-production`.
Leave the initial deployment ID pinned. Later pushes check the prior
activation proof. No manual dispatch or npm release is involved.

## Owner-managed baseline

**HOLD.** The [three consumed attempts](#retired-first-site-workflow) cannot
be used again. The operator observed a dedicated Worker without an active
deployment or custom domain after run 3. That observation cannot establish
an empty version inventory. Neither this change nor its merge authorizes
any provider action, access change or publication.

1. Obtain separate owner authority for the exact missing operations. Under
   exclusive control, reconcile the audit trail and fresh complete inventories
   against the intended account, immutable Worker ID, zone ID and hostname.
   Check versions including inactive ones, deployments, tags, bindings,
   schedules, routes, subdomain and previews. Require the same dedicated
   Worker. Stop on any unknown state or competing writer. Never create a
   replacement, adopt a different target or replay the retired script.
2. Pin the reviewed current main SHA and tree, first-attempt successful
   contracts and canonical verification runs and I07 receipt digest. Rebuild
   independently on the pinned toolchain and match all 259 delivery files.
   Check these pins and target state again before each change. Stop on drift.
3. If versions and deployments are both proven empty, use only documented
   [static asset upload](https://developers.cloudflare.com/workers/static-assets/direct-upload/)
   and Worker version controls on that existing Worker. Submit the 258
   assets and exact `_headers` policy with compatibility date `2026-12-17`,
   `force-trailing-slash` and `404-page` handling. Require assets only,
   no bindings, no public subdomain or previews. Verify the new inactive
   version and unchanged target before deploying only that version at 100%.
   Record the deployment and distinct version IDs privately. An existing
   version or deployment requires independent reconciliation before
   proceeding. Never overwrite or reactivate it by assumption.
4. Before attaching a missing domain, exclude exact and wildcard DNS
   conflicts, competing Pages projects, redirects, Git integrations, routes
   and other domain assignments. Check both service and hostname inventories.
   Use the existing Worker's **Settings → Domains & Routes** in the dashboard
   to add only the [Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
   `zudo-vectors.zudolab.dev` in the approved zone. Reject any override,
   replacement or extra route. Keep HTML rewriting and analytics injection off.
5. Independently verify DNS, TLS and the exact production identity by both
   hostname and service before and after HTTPS checks. Preserve ID case and
   length. Use [readback](readback.js) against the approved receipt to verify
   256 successful paths, both localized error pages through six 404 requests,
   response headers and compression. Verify the active version at 100% and
   record the baseline activation digest using `activationDigest` in
   [deploy.js](deploy.js). Retain the evidence privately.

If documented controls cannot preserve those constraints or a result is
partial or ambiguous, stop for owner review. No permission expansion,
automatic deletion, blind retry or speculative rollback. Retire temporary
access on every outcome. An already verified site needs only the ordinary
preflight below.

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

## Retired first-site workflow

All three runs of First canonical site (workflow `470303294`) consumed
attempt 1 permanently. Preserve their receipts and private reconciliation.
The workflow has been removed. Never rerun it, dispatch a fourth run or
restore its environment, token or approval. The historical module remains
for offline simulations only.

| Consumed run | Commit | Successful verify | Failed provision |
| --- | --- | --- | --- |
| [1 · 52255195071](https://github.com/Takazudo/zudo-vectors/actions/runs/52255195071) | `a5d49e03822ca8a96f479ccad2b61412f04cfa7e` | `161595526525` | `161598220088` |
| [2 · 52957088535](https://github.com/Takazudo/zudo-vectors/actions/runs/52957088535) | `96e60b452d4e4ebea792d64668763c78bcd6da8d` | `163960632902` | `163963367603` |
| [3 · 52997058523](https://github.com/Takazudo/zudo-vectors/actions/runs/52997058523) | `d7293fc92153a910043292a3a63cf5c6a36aa2e2` | `164093680948` | `164096656132` |

- Run 1 recorded five successful provider GETs through the service domain
  lookup and no observed provisioning write.
- Run 2 stopped at step 6 with `Stage=worker-inventory check=envelope provider-write-attempted=no`.
- Run 3 verified receipt `2710627b84543e0a2f99f5ae3a8326b0f50db6a167e81822dfc6977a3d9dec67`
  and stopped at step 6 with `Stage=version-inventory check=envelope provider-write-attempted=yes`.
  The flag was set before sending a write. It cannot prove which operations
  succeeded. Historical response bodies are unavailable. Do not infer an
  envelope shape or relax ordinary delivery checks from these diagnostics.
