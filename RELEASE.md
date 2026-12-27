# Release status

**HOLD**. The workbench and generated `@takazudo/zudo-vectors` candidate are private. Drawing admission does not authorize release.

From a clean full checkout with the pinned toolchain, run `npm ci --ignore-scripts`, `npm exec -- playwright install chromium --only-shell`, `npm test` and `python3 -B tools/rehearse_release.py`. The offline rehearsal checks for zero local tags and no release records in branch history. It generates and packs twice, compares every file, runs an isolated consumer and records the SHA, tree and package digest in `evidence/rehearsal.json`. It does not query the registry.

`publish-vectors.yml` accepts only a successful first-run main push through Vector contracts in Takazudo/zudo-vectors. The repository variable `VECTORS_CONTRACT_WORKFLOW_ID` must match the registered numeric workflow ID. An unset variable skips the gate. The read-only gate can only return HOLD or fail. The OIDC job is unconditionally disabled and contains no publisher.

`main-deploy.yml` automatically rehearses a main push against the admitted site receipt for Worker `zudo-vectors` and `zudo-vectors.zudolab.dev`. It uses a dummy account and offline CLI dry run. Setting `VECTORS_SITE_AUTODEPLOY` to true fails the job. No credentials or production environment are used.

First publication, live deployment, provider configuration and any future release implementation require separate authorization and review.
