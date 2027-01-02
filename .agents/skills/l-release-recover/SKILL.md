---
name: l-release-recover
description: Find and resume only the unfinished steps of an interrupted zudo-vectors release.
---
Read RELEASE.md including "Recovery and predecessor checks". Accept a PR, run or version. Start read-only.

Collect the owner, version, base, head and merge SHA, contract and publisher runs with every job and step, admission comments, attempt and version tags, draft ID and revision, registry version, integrity, provenance, `latest`, the completion tag, the site deployment and the sync into develop. Return a list of verified, unfinished and unknown steps.

- Resume only unfinished steps that RELEASE.md permits. If only the sync remains, resume only the sync PR.
- If the version is on npm, never submit it again. Verify the published bytes instead.
- If the upload step started, or any result is missing or contradictory, freeze and report. An empty registry response proves nothing.
- Never rerun a release workflow, dispatch, edit or delete a release, or move, delete or reuse a tag or version.
- A consumed version needs the separate outcome PR from RELEASE.md, merged by the owner, before a successor is prepared.
