# Package release controls

**HOLD** without a new, reviewed manifest. The workbench and default generated package stay private. Admission of the 2,000 drawings is independent of publication. The [pre-fix Chromium strip comparison](https://github.com/Takazudo/zudo-vectors/issues/151#issuecomment-8286748129) recorded **FAIL 8/18** (eight distinct differences across eighteen comparisons). Keep this historical disclosure in release notes and review. Report the corrected renderer’s results separately.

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

## Branch routing and release rounds

Publication stays automatic. Merging a qualified release PR to main starts the main contract run, and its success starts the publisher. Do not add a second request, dispatch or local publish.

**Default branch hold.** Keep main as the default branch. [workflow_run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run) uses the workflow file, ref and last commit of the default branch. With another default the publisher's `head_sha == github.sha` condition is false for a release merge, and the later checks require `refs/heads/main`. Publication would then stop without an error. Do not weaken those checks. Changing the default needs a separately reviewed publisher design first. The canonical site runs on main pushes and does not depend on the default branch.

After migration, `develop` is created from main and protected. Development and sync PRs target it. They run the contract and site checks and cannot publish or deploy. On PRs to develop the rehearsal validates the release records but always stays on HOLD, so a sync PR passes even when develop has moved on.

1. Search issues, open and merged PRs, branches, workflow runs, tags, drafts and the registry first. Resume matching work with l-release-recover. Record the scope, owner, main and develop SHAs, last verified npm version and deployed site commit in one round issue. Never start a round while another release PR is open or an earlier attempt is unresolved.
2. Freeze a develop SHA. On a temporary branch from main merge only that SHA with `git merge --no-ff <frozen-sha>`. Later develop commits wait for the next round. Compare the packed files with the last published version, check documentation in both languages and choose the version by the greatest compatibility impact. Use l-release-audit before and after repairs.
3. Open the promotion PR to main without notes or a manifest. Require current successful checks on the exact head, independent review and a normal owner merge. Any new commit, including one from a bot, makes earlier evidence stale. Expect HOLD from the publisher. Every main push also runs the canonical site workflow, which deploys when its opt-in variable is set.
4. If the packed files changed, prepare the separate three-file release PR from the accepted main as described below. A site-only round ends without a new version. Never open a second PR with the release head, because admission requires exactly one run of each PR workflow for that commit.
5. Verify the npm version, integrity, provenance, tags, GitHub Release and canonical site. Then open a sync PR from a `sync/` branch at the accepted main into develop and merge it with history preserved. Record skipped or unfinished targets in the round issue.

A merge to main during an open release PR changes its base. Under the rules below that release PR must then be prepared again, so hold promotions and other main merges until the release completes.

## Dedicated release PR

Invoke l-release (l-make-release is an alias) on clean current main with complete history and tags. Ordinary qualified releases have standing authorization. No individual version approval, per-release variable or manual workflow dispatch is required. Verify origin/main, run `python3 -B tools/vectors_release.py status` and inspect the previous publication and any consumed attempts. The original 0.1.0 attempt is frozen. For 0.1.1 use the specific preparation command below. Follow the recovery requirements below before preparing its successor.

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

Claim confirms the draft by ID and release list, checks its revision and empty assets and passes a digest of that snapshot to submit. GitHub requires push access to see drafts. Only claim and finalize have that access. Leave the draft untouched throughout publication. A change after claim can be detected at finalization after npm has accepted the package. In that case freeze and investigate.

Only submit receives OIDC. It has read-only repository access and rebuilds the pinned tarball without job credentials. After a successful claim and rebuild, submit checks the protected tags, draft proof, admission, registry history, exact bytes and current main. It invokes npm once with provenance and without GitHub API credentials. There is no parallel witness or elapsed-time condition. Any failure of the publication step freezes the attempt, even if npm appears empty.

Verify checks npm signatures against TUF keys, Sigstore transparency and exact workflow provenance, downloaded bytes, metadata and installed consumer. Finalize rechecks the verified binding, tags and unchanged draft, sends one explicit PATCH by ID and checks the response, timestamps, direct ID, lists and public tag. Only then does it record an annotated `zudo-vectors-attempt/X.Y.Z/verified` completion tag.

## Recovery and predecessor checks

Never retry a write or rerun a release workflow. A missing list entry or exact previous snapshot only permits bounded readback. Any uncertain outcome freezes successors pending owner investigation. Never delete, reuse or retarget a claim or version. Missing historical evidence, including expired Actions history, freezes the chain.

For every predecessor the gate rechecks the original manifest introduction, accepted owner merge, review, protected annotated tags, original first-attempt CI and publisher runs and job execution. Published predecessors require a successful completed operation, the exact finalized release and completion tag, and fresh signature, provenance and byte verification tied to that operation. Registry integrity alone is insufficient.

Only 0.1.2 has a split verification record. Publisher 53126193364 attempt 1 submitted successfully, failed verification and skipped finalization. Read-only run 53156131565 attempt 1 independently verified the published archive and installed consumer. The historical audit requires both exact records, the original claim and tags, a later publication of the original draft 506367439, the canonical completion tag with the reviewed digest, and fresh registry verification against the original publisher. Until these checks pass, successors remain frozen. This change authorizes no writes.

Outside the two pinned historical failures below, an unpublished claim is eligible for recovery only when the original operation failed or was cancelled after a successful claim, the upload step explicitly shows skipped, verify and finalize were skipped, and there is no registry history or completion marker. If the upload step started, freeze even if the registry appears empty.

After investigation, authorize consumption in a separate normal owner-merged PR adding only contract/release-outcomes/X.Y.Z.json. Use canonical JSON plus one newline, containing exactly `outcome` set to `CONSUMED_WITHOUT_UPLOAD`, `version`, `marker` (publish tag object SHA), `source` (original merge SHA), `run` (numeric publisher ID), `manifest` (SHA-256) and `receipt` (SHA-256 of the original canonical binding string in that marker). The recovery merge must follow the completed operation. Only then prepare a new version, passing `--consumed PREVIOUS` to `--prepare` for an unchanged candidate.

### Frozen 0.1.3 before npm invocation

[Run 53255019053](https://github.com/Takazudo/zudo-vectors/actions/runs/53255019053), attempt 1, started the publication step. The timestamped exception in submit job 164923716914 reached the old witness check at line 784 before the only npm publish invocation at line 787. Keep the claim, version tag and unpublished draft 507287511 unchanged. Never rerun or reuse 0.1.3.

Only this exact operation qualifies through [release_013.py](tools/release_013.py). Check its original source, binding, seven jobs with ordered steps, protected objects, draft and submit trace. Use the same restricted log reader as for 0.1.0. Missing or changed evidence, any public version or attestation, a completion marker or uncertain registry state stops recovery. Retain the original review and historical FAIL 8/18 disclosure.

Before the separate seven-field outcome PR above, the owner or authorized coordinator must inspect the full signed-in npm queue read-only. Check that the only pending entry for this package is the unchanged historical 0.0.1 reservation identified below. Repeat immediately before the 0.1.4 merge. Keep both observations private, including observer and UTC time. Any uncertainty or other pending entry stops recovery. Never approve, reject or delete the reservation.

The owner merge of the outcome attests the first check. Only then prepare the immediate successor with `python3 -B tools/rehearse_release.py --prepare 0.1.4 --consumed 0.1.3`. Follow the normal independent review, admission and automatic OIDC publication process. The latest published predecessor remains 0.1.2 until the successor publishes.

### Frozen 0.1.1 before claim

The 0.1.1 publisher stopped in prepare before claim. Do not rerun it or create a marker. The seven-field claimed recovery above cannot describe this failure. Follow the [separate pre-claim checks](docs/preclaim-proposal.md) for this operation only. Preparation and publication of 0.1.2 remain on HOLD without the original verified evidence and a separate owner-merged decision. Preserve all earlier frozen checks and the untouched historical reservation.

### Frozen 0.1.0 predecessor

[Run 53023375302](https://github.com/Takazudo/zudo-vectors/actions/runs/53023375302), attempt 1, used the old combined wait and publish step. Preserve both protected tags and the unpublished draft. Never rerun or reuse 0.1.0. Only this specific failure can qualify through the historical check in [release_010.py](tools/release_010.py). The check pins the original merge and claim, all seven jobs with their steps and times, and the timestamped exception traces through runner exit. The submit trace ends at the failed witness check on line 696 before the only publish invocation on line 699. Missing logs, any drift, a different combined-step failure or an uncertain result must stop recovery.

For 0.1.0 the publisher reads only the two pinned legacy job logs through the GitHub Actions job logs API. Each request permits one HTTPS 302 to a signed productionresultssa numbered Azure blob host. Only the GitHub origin receives authentication. The two reads share a 45-second deadline. Each log requires a declared length of at most 16 MiB, strict UTF-8 and consistent LF or CRLF. Only an initial BOM and line endings are normalized for comparison. Runner colour codes and tabs are allowed only outside the pinned trace. A missing or ambiguous boundary, an unsupported response or a digest mismatch stops the check. Never print the body or redirect, disable CLI safeguards, retry or substitute archived excerpts.

Before the separate outcome PR, independently recheck the protected objects, draft ID and revision, zero assets, original logs, unchanged full public registry reservation, and absence of the version and attestation. Preserve the historical 0.0.1 entry unchanged. Never approve, reject or delete it. The public `0.0.0-stage` document cannot establish private queue state.

The owner must personally inspect the complete signed-in npm queue for this package before the outcome PR. Immediately before merging the 0.1.1 successor, the owner or a coordinator explicitly authorized to use the owner’s existing signed-in npm account must repeat that full inspection read-only. This delegation applies only to the second check.

Retain both observations privately. For the second, record the actual observer, UTC timestamp, exact package, version, SHA-1 and staging time below, provenance verified against the original reservation evidence, and zero other pending entries for this package. Stop if the identity or provenance is uncertain, any evidence is missing, 0.1.0 or 0.1.1 is pending, or anything else is present or changes. Never infer current queue state from a prior observation, approval or successful CI.

Only for frozen run 53023375302 attempt 1 and its immediate 0.1.1 successor, keep the seven outcome fields above and add exactly three top-level fields. Use numeric `draft` and string `revision` matching the frozen pins, plus a `pendingSubmission` object with exactly the following fields. Do not use `NONE`.

| Field | Required value |
| --- | --- |
| `status` | `ONLY_IDENTIFIED_RESERVATION` |
| `package` | `@takazudo/zudo-vectors` |
| `version` | `0.0.1` |
| `sha1` | `8c8ec9341d83c4bfa27783a28aecb73baced44d7` |
| `stagedAt` | `2026-12-27T10:40Z` at the displayed UTC minute precision |
| `ownerInspectedAt` | Actual first personal inspection time in UTC, `YYYY-MM-DDTHH:MM:SSZ`, after the failed operation and before the outcome merge |
| `otherPending` | Integer `0` |

The separate owner merge attests the first observation. Keep the second check separate from that immutable record. Actions receives no additional registry access. Claim rechecks the frozen draft by ID and list with its existing access. The historical record never authorizes another attempt at 0.1.0. The shared validator checks the statement and timing only. This tooling change does not record an outcome or authorize a candidate.

The site has independent deployment controls. This package workflow grants no deployment authority.

## Optional 0.1.1 verification

The [verification workflow](.github/workflows/release-rehearsal.yml) reproduces only the immediate successor to the frozen 0.1.0 attempt. It cannot approve recovery, write release files to the repository, publish a package or start deployment. Ordinary releases still require no manual dispatch. Use this check only with coordinator authorization after the verifier change has been independently reviewed and merged.

### Before preparing the successor

1. Complete the [frozen predecessor checks](#frozen-010-predecessor), including the owner's private queue inspection. A public registry response cannot identify the sole permitted queue entry. Preserve the prior draft and both protected annotated tags. Missing evidence or an unresolved objection keeps the release on HOLD.
2. Use a separate reviewed recovery PR with one commit directly on current main adding only the canonical ten-field outcome above. Require a normal owner merge with an unchanged topic tree. The verifier checks the first-parent history, the outcome bytes, both local and remote tag sets, the annotated objects and claim, the original manifest and the pinned policy. It cannot verify a private queue, owner merge authority or live provider state. The coordinator must verify those separately. The publisher retains its own checks.
3. On the resulting reviewed main, create the notes commit N adding only `notes/0.1.1.md`. Use `## English` and `## 日本語` in this order, with **FAIL 8/18** in each section. Review the exact text. For hosted verification the assigned preparer pushes N to `release/0.1.1-<N>` using its full lowercase commit ID. Keep prior drafts and evidence separate.
4. Run the pinned offline checks above and `python3 -B tools/rehearse_release.py --prepare 0.1.1 --consumed 0.1.0` on clean N. Expect only the unstaged change to `CHANGELOG.md` and the new untracked `contract/releases/0.1.1.json`. Review those canonical files and the full inventory, then commit just those files as N's sole direct successor C. Keep the original manifest and private baseline unchanged. Push only the checked C to that same topic. Run `python3 -B tools/rehearse_release.py --active` on clean C.

### Separate verification runs

For each hosted check, use a distinct first-attempt run on main under the owner account. Supply `base` (current main), `notes` (N), `head` (current topic tip) and `tree` (tip tree) as full lowercase Git IDs. Use only public object IDs and digests. Omit unused inputs. Run the optional generation check while the topic still points to N.

| Role | Topic tip | Additional SHA-256 inputs | Required result |
| --- | --- | --- | --- |
| `prepare` | N | None | Reproduce the two generated files using the exact preparation command. The report stays on HOLD. |
| `preparer` | C | `manifest` from preparation | Rehearse the active candidate before opening the fresh PR. Record the exact evidence digest. |
| `reviewer` | C | Same `manifest` and preparer's active `rehearsal` | Independently reproduce and compare the exact evidence. |
| `manager` | C | Same `manifest` and independently confirmed active `rehearsal` | Reproduce the same evidence before the separate admission procedure. |

**Private handoff stays closed.** This repository is public. Generated files, offline logs, raw evidence and package archives stay on the disposable runner. Only identities, results, measurements and hashes are reported. This workflow has no file export path. Before any private transfer require separate owner authorization for the exact run, recipient, path allowlist, digests and private channel. Without an approved handoff, reproduce the files in a qualified checkout or stop. Never reconstruct a manifest from printed hashes.

Moya must verify each distinct run ID, role, workflow and source identity, successful executed steps and matching hashes. A shared account or role label cannot establish independent review. Require the independent reviewer's own clean active rehearsal, tests, consumer and inventory review. Preserve all four first-attempt PR jobs, the manager's clean exact-head rehearsal and both canonical comments. A digest alone cannot supply the local evidence required by the admission command. Stop on a changed base, head or evidence, a missing runtime or a failed or incomplete job. Repeat the private queue check before the successor merge.
