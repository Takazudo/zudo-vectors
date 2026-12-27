# Package release controls

**HOLD** without a new, reviewed manifest. The workbench and default generated package stay private. Admission of the 2,000 drawings is independent of publication. Supplemental strict Chromium raster comparisons remain **FAIL 8/18** (eight distinct differences across eighteen comparisons). Preserve this disclosure in release notes and review.

## Offline checks

Use a clean full checkout, the Linux versions in mise.toml and the Noto CJK and core font packages.

```sh
npm ci --ignore-scripts
npm exec -- playwright install chromium --only-shell
npm test
python3 -B tools/test_vectors_release.py
python3 -B tools/rehearse_release.py
```

The last command runs the synthetic guards and the existing private package checks, then packs a public-format rehearsal twice in temporary directories. It changes only package metadata and the README introduction, checks the entire inventory and runs isolated consumer, type and browser tree-shaking checks. It writes evidence/rehearsal.json. No registry calls are required after installing prerequisites. The private candidate pin in tools/rehearse_release.py is specific to this collection. Changing the collection requires a separate review and pin update.

## Separate prerequisites

Moya owns provider readiness, owner 2FA, branch protection, the trusted publisher and tag retention. Configure the publisher for Takazudo/zudo-vectors and publish-vectors.yml only. A registry 404 is a blocker. If npm reserves the name with 0.0.0-stage, do not approve a placeholder. Verify the actual reservation, maintainer and dist-tags before preparing a release. See [npm staged publishing](https://docs.npmjs.com/staged-publishing/).

Review a separate contract/release-tag-policy.json before creating the release branch. Its exact keys are `id` (positive repository ruleset ID), `updated_at` (inspected UTC revision) and `stageSha256` (SHA-256 over the reviewed full npm package document encoded by tools/vectors_release.py canonical as UTF-8). Absence, drift or an unrecognized reservation stops publication. Require an active repository tag ruleset for `refs/tags/v*` and `refs/tags/zudo-vectors-attempt/**/*` with update and deletion blocked, no exclusions or bypasses. Readers may not see bypass actors. The pinned revision requires separate administrative inspection. Main must enforce vector-contract from GitHub Actions for everyone.

## Dedicated release PR

Invoke l-make-release on clean current main with complete history and tags. Ordinary qualified releases have standing authorization. No individual version approval, per-release variable or manual workflow dispatch is required. Verify origin/main, run `python3 -B tools/vectors_release.py status` and inspect the previous publication and any consumed attempts. The proposed first version is 0.1.0.

1. Create a dedicated topic branch from origin/main. Commit only notes/X.Y.Z.md with headings `## English` and `## 日本語`, the changes and supplemental raster FAIL 8/18 disclosure.
2. Run the pinned prerequisites and tests above, then `python3 -B tools/rehearse_release.py --prepare X.Y.Z`. It checks the notes-only commit, generates CHANGELOG.md as a newest-first index and writes contract/releases/X.Y.Z.json exclusively. Commit these two generated files together. A measurement-only run with `--measure X.Y.Z` creates no review files.
3. Review the schema in tools/release_spec.py. Each record binds the unchanged main base, prior version, notes, policy, private baseline, package identity, hashes, byte lengths and inventory. Run `python3 -B tools/rehearse_release.py --active` again at the exact candidate commit. Open a release PR against main containing exactly the three paths.
4. Require all current checks and an independent exact-head review. A trusted non-author GitHub approval on that head qualifies. For independent agent review under the same owner account, Moya records the result on the PR in an unedited comment of the following form. The final field must identify the independent review evidence. This is a review receipt, not a request for another owner decision.

```text
vectors-release review PASS HEAD_SHA MANIFEST_SHA256 REVIEW_EVIDENCE
```

Use a normal owner-account merge commit with the unchanged main base and reviewed PR head as parents. No squash, rebase or unrelated changes. Code-only pushes stay on HOLD. A qualified release merge automatically starts publication after the main contract run.

## One attempt

The publisher validates the successful first main Vector contracts run and its artifact, fresh checkout, workflow IDs, owner merge, independent review and protected policy. Prepare reproduces the offline proof. Claim writes an immutable attempt marker, release tag and draft. Only submit has OIDC permission. It has read-only repository access and publishes the independently rebuilt tarball once. Verify checks npm signatures against TUF keys, Sigstore transparency and exact workflow provenance, downloaded bytes, metadata and installed consumer. Finalize rechecks the verified binding, tags and unchanged draft, then sends one explicit PATCH by ID and checks the response, direct ID, lists and public tag.

Never retry a write or rerun a release workflow. A missing list entry or exact previous snapshot only permits bounded readback. Any uncertain outcome requires owner investigation. A claimed version is consumed even if no package appears. After investigation a successor must use a new version. Pass `--consumed PREVIOUS` to `--prepare` only for an explicitly resolved consumed predecessor with the same candidate. CI requires its retained attempt marker and absence from registry history. No automatic cleanup or retagging.

The site has independent deployment controls. This package workflow grants no deployment authority.
