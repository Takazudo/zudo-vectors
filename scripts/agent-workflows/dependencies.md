# Dependency review

Use the mise.toml pins from a clean root. This repository has one npm lock. Do not add pnpm files.

```sh
node scripts/agent-workflows/resolve-bumps.mjs [all | @takazudo/name ...] [--composite] [--json] [--dry-run]
```

The command only plans unless `--apply` is given. `--dry-run` overrides `--apply`. `--composite` adds `npm audit` and third-party patch and minor updates to the same plan. First-party packages follow their current channel. A prerelease stays on its own line until someone decides to move it to stable. An npm alias belongs to the owner of its target package, is reported with that target and matches a filter for either name. Workspace, alias, file, Git and tag specs are preserved, and peers are reported for separate review. First-party ownership alone is never a reason to stop.

**Applying a plan changes the catalog checker.** `tools/staged.py` binds the admitted catalog to the last commit that touched `package.json` or `package-lock.json`. Any dependency change therefore needs a new catalog admission, and with a release PR open it must wait.

1. Review the plan, including no-op rows, peers, overrides and stale tags. Get a decision for major updates, minor updates of 0.x packages, prerelease graduation and missing metadata.
2. In composite mode separate audit transport errors from findings. Never force audit fixes, hide findings or add blanket overrides.
3. Compare release notes and package contents for changed defaults, APIs and rendering. ZFB, resvg, esbuild, fontkit and Playwright can change generated or tested output.
4. After approval repeat the same command with `--apply <reviewed-digest>`. It edits package.json only and stops if anything changed since review. Run `npm install --ignore-scripts --no-audit` once to refresh the lock, review it, then run `npm ci --ignore-scripts`.
5. Complete the catalog admission, run the checks in CONTRIBUTING.md and compare a fresh `npm audit --json` with the baseline. Report versions, impact, tests and unresolved findings. This never starts a release.
