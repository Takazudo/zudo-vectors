---
name: l-make-release
description: Prepare a verified zudo-vectors changelog, notes and release PR from main for automatic CI publication.
---

Read AGENTS.md, RELEASE.md and the latest owner instructions. Ordinary qualified releases have standing authorization. Do not ask for individual version approval. Never publish from a workstation.

1. Start on clean, current main with full history and tags. Fetch origin and verify the exact main SHA. Run `python3 -B tools/vectors_release.py status`. Review changes since the latest manifest, choose the appropriate next stable version, and check earlier attempts, provider readiness and protected policy. The proposed initial version is 0.1.0. First-package setup and human 2FA belong to Moya and the owner. Stop on any unresolved prior attempt or setup gap.
2. Branch from main. Commit only bilingual notes/X.Y.Z.md with English and Japanese sections and the supplemental strict raster FAIL 8/18 disclosure. Install the pinned prerequisites and run the tests in RELEASE.md. Run `python3 -B tools/rehearse_release.py --prepare X.Y.Z` to update CHANGELOG.md and generate the version manifest. Check the per-file inventory, release notes and hashes. Commit only those two generated files.
3. Run `python3 -B tools/rehearse_release.py --active` on the candidate. Open an explicit release PR against main. Include base, head, tree, manifest SHA-256, package SHA-256 and integrity, consumer results and any unresolved discrepancies. Require all four first-attempt PR jobs and independent exact-head review with its own active rehearsal. Have Moya record the canonical review with the independent evidence digest, then check and post the exact output of `python3 -B tools/vectors_release.py admission PR_NUMBER` as described in RELEASE.md. Stop on any changed or withdrawn evidence. Require the unchanged base, normal owner merge and expected reviewed head SHA. A qualified merge automatically runs CI and OIDC publication.
4. Report exact run and release evidence. Freeze on any ambiguous outcome. Never dispatch individual stages, retry publication, delete or retarget a tag, approve a placeholder, change provider settings or handle credentials.
