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

Invoke l-make-release on clean current main with complete history and tags. Ordinary qualified releases have standing authorization. No individual version approval, per-release variable or manual workflow dispatch is required. Verify origin/main, run `python3 -B tools/vectors_release.py status` and inspect the previous publication and any consumed attempts. The original 0.1.0 attempt is frozen. Follow the recovery requirements below before preparing its successor.

1. Create a dedicated topic branch from origin/main. Commit only notes/X.Y.Z.md with headings `## English` and `## 日本語`, the changes and supplemental raster FAIL 8/18 disclosure.
2. Run the pinned prerequisites and tests above, then `python3 -B tools/rehearse_release.py --prepare X.Y.Z`. It checks the notes-only commit, generates CHANGELOG.md as a newest-first index and writes contract/releases/X.Y.Z.json exclusively. Commit these two generated files together. A measurement-only run with `--measure X.Y.Z` creates no review files.
3. Review the schema in tools/release_spec.py. Each record binds the unchanged main base, prior version, notes, policy, private baseline, package identity, hashes, byte lengths and inventory. Run `python3 -B tools/rehearse_release.py --active` again at the exact candidate commit. Open a release PR against main containing exactly the three paths.
4. Obtain an independent review of the exact proposed head, including a clean active rehearsal, tests, consumer, byte inventory and known discrepancies. Record the two premerge comments below. If the base, head or evidence changes, stop and open a fresh release PR after investigation.
5. Use a normal owner-account merge commit with the reviewed head as the expected SHA in the merge request. Confirm the unchanged main base immediately before merging. Both parents and the unchanged tree are checked again after merge. Code-only pushes stay on HOLD. A qualified merge automatically starts publication after the main contract run.

## Review and admission

Moya records the independent review result and manager admission under the Takazudo account. This is an explicit manager attestation of independent work. A shared account cannot prove a second human identity. A GitHub approval or arbitrary comment alone grants no authority.

Post the independent review record as a single line beginning with `vectors-release review ` followed by compact, sorted JSON as encoded by `canonical` in tools/vectors_release.py. Use the independent reviewer’s actual results. Include exactly these fields.

- `repo`, `repositoryId`, `pr`, `package`, `version`, `base`, `head`, `tree`, `manifest` (SHA-256 of the manifest file) and `integrity` as defined by `context` in tools/release_evidence.py.
- `sha256` and `inventory` from the independently reproduced package, and `rehearsal` as SHA-256 of the independent reviewer’s exact-head evidence/rehearsal.json.
- `independent` set to true, `verdict`, `tests` and `consumer` each set to `PASS`, and `disclosure` set to `FAIL 8/18`.

After the first-attempt vector-contract, site-checks, firefox-checks and webkit-checks jobs succeed, run the following on the clean reviewed head with its own active rehearsal and read access to GitHub.

```sh
python3 -B tools/vectors_release.py admission PR_NUMBER
```

Check the output and post it unchanged as the second comment. It records ADMIT, the report ID, URL, creation time and body digest, and exact workflow, run, attempt and job IDs. Neither comment may be edited. Record any withdrawal as `vectors-release withdraw`. Missing, conflicting, duplicate, stale or withdrawn records freeze the release. The manager must stop on any unresolved objection. The gate compares direct IDs with the discussion, checks executed steps and timestamps, and reproduces the review digest from main evidence with only the commit ID adjusted for the merge.

## One attempt

Prepare verifies the successful first main Vector contracts run, executed job, artifact, workflow IDs, owner merge, admission, protected policy and independent reproduction. Every subsequent stage checks the same binding digest. Claim writes protected annotated attempt and version tags and creates a draft.

Only submit receives OIDC. It has read-only repository access and rebuilds the pinned tarball. Its readiness step waits for the sibling witness. Pending and queued states qualify for waiting only before a start, completion or conclusion. An active readiness step lets the witness check the exact draft ID, revision, assets, tag, claim, main and release list. GitHub requires push access to see drafts, so the witness has contents write permission but its API client allows only reads. It has no OIDC.

The separate publication step reads the same attempt once more. It requires the successful rebuild, successful readiness step and the exact successful witness job. The witness must have started its draft check during readiness and completed by the end of that step. After rechecking main, submit enforces the 90-second limit from the start of the draft check and invokes npm once with GitHub API credentials excluded. Any failure of this publication step freezes the attempt, even if npm appears empty.

Verify checks npm signatures against TUF keys, Sigstore transparency and exact workflow provenance, downloaded bytes, metadata and installed consumer. Finalize rechecks the verified binding, tags and unchanged draft, sends one explicit PATCH by ID and checks the response, timestamps, direct ID, lists and public tag. Only then does it record an annotated `zudo-vectors-attempt/X.Y.Z/verified` completion tag.

## Recovery and predecessor checks

Never retry a write or rerun a release workflow. A missing list entry or exact previous snapshot only permits bounded readback. Any uncertain outcome freezes successors pending owner investigation. Never delete, reuse or retarget a claim or version. Missing historical evidence, including expired Actions history, freezes the chain.

For every predecessor the gate rechecks the original manifest introduction, accepted owner merge, review, protected annotated tags, original first-attempt CI and publisher runs and job execution. Published predecessors require a successful completed operation, the exact finalized release and completion tag, and fresh signature, provenance and byte verification tied to that operation. Registry integrity alone is insufficient.

An unpublished claim is eligible for recovery only when the original operation failed or was cancelled after a successful claim, the upload step explicitly shows skipped, verify and finalize were skipped, and there is no registry history or completion marker. If the upload step started, freeze even if the registry appears empty.

After investigation, authorize consumption in a separate normal owner-merged PR adding only contract/release-outcomes/X.Y.Z.json. Use canonical JSON plus one newline, containing exactly `outcome` set to `CONSUMED_WITHOUT_UPLOAD`, `version`, `marker` (publish tag object SHA), `source` (original merge SHA), `run` (numeric publisher ID), `manifest` (SHA-256) and `receipt` (SHA-256 of the original canonical binding string in that marker). The recovery merge must follow the completed operation. Only then prepare a new version, passing `--consumed PREVIOUS` to `--prepare` for an unchanged candidate.

### Frozen 0.1.0 predecessor

[Run 53023375302](https://github.com/Takazudo/zudo-vectors/actions/runs/53023375302), attempt 1, used the old combined wait and publish step. Preserve both protected tags and the unpublished draft. Never rerun or reuse 0.1.0. Only this specific failure can qualify through the historical check in [release_010.py](tools/release_010.py). The check pins the original merge and claim, all seven jobs with their steps and times, and the timestamped exception traces through runner exit. The submit trace ends at the failed witness check on line 696 before the only publish invocation on line 699. Missing logs, any drift, a different combined-step failure or an uncertain result must stop recovery.

Before the separate outcome PR, independently recheck the protected objects, draft ID and revision, zero assets, original logs, unchanged full registry reservation, absence of the version and attestation, and absence of any pending npm submission. The registry document cannot attest the private queue. The owner must inspect that queue directly, retain the evidence privately and repeat the check immediately before the successor merge. Freeze on any change, concurrent activity or uncertainty. Never approve a placeholder.

For this run alone the owner-merged outcome must also include `pendingSubmission` set to `NONE`, numeric `draft` and string `revision` matching the frozen pins. This is an explicit owner attestation. No new registry access is granted to Actions. Both claim and witness recheck the frozen draft by ID and list with their existing access. The immediate successor is restricted to 0.1.1 with the original reservation. This tooling change does not record an outcome or authorize a candidate.

The site has independent deployment controls. This package workflow grants no deployment authority.

## Optional first-release verification

Historical procedure only. The first attempt has been consumed. Do not use this workflow for the successor.

The separate [verification workflow](.github/workflows/release-rehearsal.yml) can check the first 0.1.0 preparation and independently reproduce a submitted candidate. It cannot grant release authority. Ordinary releases still require no manual dispatch. Use this optional check only with coordinator authorization after the infrastructure has been independently reviewed and merged. Preserve the owner's site-first order and the separate one-shot site controls.

Start with the provider, tag policy and predecessor checks above on the new current main. Stop if any tag, previous release, claim, consumed attempt, changed pin or unresolved objection exists. Review the bilingual notes and supplemental strict Chromium raster **FAIL 8/18** disclosure. Use a fresh topic named `release/0.1.0-<notes>`, where `<notes>` is the full notes-only commit SHA. Its sole parent must be main. The assigned preparer pushes the reviewed notes commit to that topic. Keep prior drafts and their evidence separate.

Each check requires a distinct first-attempt run on main under the owner account. Supply `base` (current main), `notes`, `head` (current topic tip) and `tree` (tip tree) as full lowercase Git IDs. Use only public object IDs and digests. Omit unused inputs.

| Role | Topic tip | Additional SHA-256 inputs | Required result |
| --- | --- | --- | --- |
| `prepare` | Notes commit | None | Run the offline checks and `--prepare 0.1.0`. Verify the two generated files. The preparation report stays on HOLD. |
| `preparer` | Candidate | `manifest` from preparation | Run `--active` before opening the fresh PR. Record the exact rehearsal digest. |
| `reviewer` | Same candidate | Same `manifest` and preparer's active `rehearsal` | Independently reproduce and compare the exact evidence. |
| `manager` | Same candidate | Same `manifest` and independently confirmed active `rehearsal` | Reproduce the same evidence before the separate admission procedure. |

**Private handoff stays closed.** This repository is public. Generated files, logs of the offline checks, raw evidence and package archives stay on the disposable runner. Only identities, results and hashes are reported. This workflow has no file export path. Before any private transfer, require separate owner authorization for the exact run, recipient, path allowlist, digests and private channel. Do not paste files into logs or use a public artifact. Without an approved handoff, the preparer must reproduce the files in a qualified checkout using the documented commands or stop. Never reconstruct a manifest from printed hashes.

Compare the canonical files and digests before committing only `CHANGELOG.md` and `contract/releases/0.1.0.json` together as the direct child of the notes commit. Review the full inventory, consumer and byte measurements. The candidate must still match the admitted private package pin. Push only the checked commit to the same topic. Stop on stale refs, unexpected files, mismatched evidence, unavailable browser or any missing prerequisite.

Moya must separately verify distinct run IDs, the reviewed workflow and source identities, successful executed steps and matching hashes. Role labels and a shared account cannot establish independent review. Require the assigned independent reviewer's own clean active rehearsal, tests, consumer and inventory review. Preserve all four first-attempt PR jobs, the manager's clean exact-head rehearsal and both canonical comments described above. A digest alone cannot supply the local evidence required by the admission command. Any change to the base, head or evidence invalidates the review.
