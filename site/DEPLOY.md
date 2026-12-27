# Canonical site deployment

The site starts on HOLD. This procedure supersedes the rehearsal-only site paragraph in the root release notes. Package publication remains on HOLD.

## Operator preflight

1. Keep the repository variable `VECTORS_SITE_AUTODEPLOY` unset during review and the framework merge. Only a subsequent, ordinary first-attempt push to main can deploy. Pull requests and reruns have no deployment path.
2. Independently verify the dedicated assets-only Worker `zudo-vectors` in the intended account. Require an approved active deployment serving one version at 100%, no bindings, schedules or Worker routes, and only the enabled production custom domain `zudo-vectors.zudolab.dev`. Verify TLS, ownership and DNS separately. Disable workers.dev, version URLs and domain previews. Check for competing zone routes. Record the known good deployment and version privately. If anything is unknown, stop.
3. Preconfigure the GitHub environment `site-production` for main only. Set environment variables `CLOUDFLARE_ACCOUNT_ID`, `VECTORS_SITE_WORKER_ID` (immutable Worker ID), `VECTORS_SITE_DOMAIN_ID` (custom domain ID), and `VECTORS_SITE_INITIAL_DEPLOYMENT_ID` (approved deployment ID, distinct from its version ID). Store `CLOUDFLARE_API_TOKEN` only as an environment secret. Restrict it to Workers Scripts Edit on the intended account and Workers Routes Read on the intended zone. Verify read access to Worker details, domains, triggers, versions and deployments. Never put values in issues or logs.
4. After independent approval, the operator may set the repository variable `VECTORS_SITE_AUTODEPLOY` to exactly `true`. Keep concurrent dashboard or CLI writers off this Worker. The provider API does not offer an atomic transaction spanning the last target check and activation.

## Required provider responses

The deployment history request uses `page=1&per_page=1`. Cloudflare documents the first deployment as active. Require first-page metadata and exactly one record before upload, before activation and after activation. Older pages are irrelevant to the active version. Domains, routes and bindings still require complete lists.

Verify matching string arrays for the Worker's `tags` and the service's `default_environment.script.tags` in production. Empty arrays are valid. Missing or inconsistent data and any `cf:service=` or `cf:environment=` tag stop promotion. The standalone build declares no grouped environments. With grouping tags present, cf 1.1.0 can issue a `PATCH` to `script-settings` during version upload. Stop for operator review on a conflict.

The tag check cannot prevent concurrent edits between inspection and the CLI's own reads. A dry run or mock cannot establish the actual provider response shape or prove that a live CLI invocation never writes settings. Keep the opt-in off until the operator has verified these readbacks and exclusive access.

## Verification and recovery

The verification job builds on the repository toolchain. It installs cf 1.1.0 separately under Node 24.22.0 with strict engine checks. To reproduce offline after installation and admission, set `VECTORS_CF_CLI` to the absolute path of `node_modules/cf/bin/cf` in that separate installation and run `node site/deploy.js --dry-run` with Node 24.22.0. No account credentials are needed. The PR workflow retains the legacy cache-only smoke check.

The production job verifies the same-run receipt digest, commit, tree, 259 asset files and CLI build output. It uploads a version without changing traffic, checks the target and current main again, and activates only that version. It never uses force or provisions routes. After checking canonical hashes, headers and compression, a credential-free job records a digest of the target IDs, commit, deployment and version. A later main push checks that exact digest against the successful ancestor run.

On failure, disable opt-in and inspect the active version before any new push. A failed run can leave an unactivated version or a live version awaiting verification. Coordinate any rollback separately using the recorded prior version. Manual deployments, failed prior runs and unavailable run history require a new independent preflight before changing the approved deployment ID. Never retry a deployment job or override a conflict.
