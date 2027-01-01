---
name: l-release-audit
description: Audit zudo-vectors release coverage and evidence without writes.
---
Read RELEASE.md. Make no writes of any kind. Do not install, generate, stage, commit, post or dispatch.

Compare the requested PR or frozen SHA with its actual base, the last published npm version and the last deployed site commit. Inspect commits, changed files, manifests and existing receipts.

1. For each affected export, subject ID, family, date, type, default and gallery behavior, give the file and line, user impact, tests, gaps and suggested correction.
2. Check README, the package README, site guides in both languages, bilingual notes, CHANGELOG.md, the candidate pin, the manifest chain and the release outcomes. Mark surfaces that do not apply, with the reason.
3. Confirm that a changed checker file has a matching catalog admission. AGENTS.md lists those files.
4. Check that the version fits the greatest compatibility impact, the version is unused, and the reviews and CI runs belong to the current base and head.
5. Report a ship or skip decision for npm and for the site, plus missing approvals and stale evidence. Treat an unavailable registry or GitHub response as unknown and recommend HOLD.

Repeat after edits and at the final head.
