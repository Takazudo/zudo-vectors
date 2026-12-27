---
name: l-make-release
description: Prepare and review a dedicated zudo-vectors package release PR. Never publish from a workstation.
---

Read AGENTS.md and RELEASE.md. Confirm a separate owner request for the exact version and verify the clean main SHA. Stop on unresolved earlier attempts, provider or tag policy gaps, or unreviewed package changes. Keep the workbench and default output private.

1. Rehearse offline from the approved base. Use the measurement command in RELEASE.md and compare the candidate digest and public inventory. Keep the 8/18 supplemental raster FAIL visible.
2. On a dedicated topic branch add exactly the canonical version manifest and reviewed notes described in RELEASE.md. Open an explicit release PR against main. Include base, head, package and manifest hashes, CI evidence and any unresolved discrepancies. Never include credentials, settings changes or unrelated package changes.
3. Require independent review, all current checks, exact owner approval and Moya's provider confirmation. Stop before merge unless separately authorized. Never create a tag, publish, approve a staged placeholder or dispatch a job manually.
4. After an authorized merge, inspect the exact main contract and publisher runs. Report any uncertain result immediately. Do not retry, delete, retarget or reuse an attempt. Leave recovery to the owner.
