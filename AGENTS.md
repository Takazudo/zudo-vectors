# zudo-vectors

Follow [CONTRIBUTING.md](CONTRIBUTING.md) and [RELEASE.md](RELEASE.md). Keep the pinned sister project read-only. Preserve other contributors’ work and check branch, worktrees and changes before and after edits.

Use the assigned issue scope. Keep UI assets separate from the vector catalog. Never promote inherited examples into artwork or treat reference results as approvals. Preserve stable subject IDs, MIT attribution and the bundled Jost license and provenance.

## Branches and releases

Name the PR base explicitly. Once `develop` exists, development, dependency and sync PRs target it. Reviewed promotions and release PRs target `main`. Until then PRs target `main`. Keep `main` as the default branch, because automatic publication depends on it. See [branch routing](RELEASE.md#branch-routing-and-release-rounds).

- Merging a qualified release PR to `main` publishes to npm automatically. Never publish, dispatch, tag or rerun a release by hand.
- Any other merge to `main` invalidates an open release PR.
- `package.json`, `package-lock.json`, `contract/subjects.json`, `tools/contract/`, `tools/review/` and `tools/staged.py` form the catalog checker. Changing any of them requires a new catalog admission.
- Use npm 11.9.0 and `package-lock.json`. Do not add pnpm files.

## Local skills

Run skills that write only on explicit request. If a client does not discover them, read the source file directly. Claude and Grok entries are generated and forward to these sources. `l-make-release` is an alias of `l-release`.

- [l-release](.agents/skills/l-release/SKILL.md) prepares one round and its release PR.
- [l-release-audit](.agents/skills/l-release-audit/SKILL.md) checks coverage and evidence without writes.
- [l-release-recover](.agents/skills/l-release-recover/SKILL.md) finds and resumes only the unfinished steps.
- [l-zudo-bump](.agents/skills/l-zudo-bump/SKILL.md) plans first-party dependency updates.
- [l-deps-bump](.agents/skills/l-deps-bump/SKILL.md) combines that plan with third-party updates and advisories.

After editing a skill run `node scripts/agent-workflows/check.mjs --write`, then the entry checks in [CONTRIBUTING.md](CONTRIBUTING.md).
