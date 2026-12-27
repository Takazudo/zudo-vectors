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

Only after separate authorization, start on the exact reviewed main base. Run `python3 -B tools/rehearse_release.py --measure X.Y.Z` there. This measures bytes without writing a manifest or granting release authority. The proposed first version is 0.1.0. Prepare exactly two additions in one commit.

- `notes/X.Y.Z.md` contains the reviewed changes and explicit supplemental raster FAIL 8/18 disclosure.
- `contract/releases/X.Y.Z.json` uses the exact fields in tools/release_spec.py and its manifest_bytes serializer (sorted, two-space JSON, trailing newline). Use schema 1, the exact base commit, package name, version, previous (null for the first, otherwise the immediately preceding manifest version), notes path, notesSha256 and policy (SHA-256 of the policy file). Copy candidate, sha256, integrity, packed, installed, files, exports and inventory from the measurement. Inventory binds the sorted per-file byte lengths and hashes. Never copy historical approvals or release records.

Open a same-repository release PR against main. Require current full CI and independent review. The owner must post exactly one unedited PR comment before merging, replacing each field with its literal value.

```text
vectors-release approve X.Y.Z HEAD_SHA MANIFEST_SHA256
```

Moya must separately confirm trusted publishing and pin the exact PR head in the repository variable `VECTORS_NPM_APPROVED_HEAD`. A stale approval cannot carry over. Use an owner merge commit with the unchanged reviewed base as first parent and PR head as second parent. No squash, rebase or unrelated changes. Remove the approval variable after the operation.

## One attempt

The publisher validates the successful first main Vector contracts run and its artifact, fresh checkout, workflow IDs, owner, provider pin and policy. Prepare reproduces the offline proof. Claim writes an immutable attempt marker, release tag and draft. Only submit has OIDC permission. It has read-only repository access and publishes the independently rebuilt tarball once. Verify checks npm signatures against TUF keys, Sigstore transparency and exact workflow provenance, downloaded bytes, metadata and installed consumer. Finalize rechecks the verified binding, tags and unchanged draft, then sends one explicit PATCH by ID and checks the response, direct ID, lists and public tag.

Never retry a write or rerun a release workflow. A missing list entry or exact previous snapshot only permits bounded readback. Any uncertain outcome requires owner investigation. A claimed version is consumed even if no package appears. A successor must use a new version and name the consumed predecessor. No automatic cleanup or retagging.

The site has independent deployment controls. This package workflow grants no deployment authority.
