# Vector workflows

Both PR checks target main and the integration branch. Full Git history is needed to check the admission source and checker. The site checks use the submitted head. Contract checks also run on main pushes.

Package publication runs automatically after a qualified release PR merge and successful main contracts. Code-only changes and missing manifests stay on HOLD. See [release controls](../../RELEASE.md) for the exact review, admission, OIDC and recovery requirements.

## First-release verification stays read-only

[Verify first release offline](release-rehearsal.yml) is separate from the two PR workflows and the publisher. It accepts only an owner dispatch on main, attempt one. It has repository contents read access and runs on a fresh Ubuntu 24.04 runner without persisted checkout credentials, deployment environments, release authority or artifact uploads. Its name and trigger do not start the publisher. No change to the four mandatory PR jobs is intended.

The runner checks out the dispatch SHA with full history. Before switching to the topic it checks the current main and topic refs, the reviewed workflow SHA, exact parents, regular file modes, path additions and tree. It checks the remote refs again after verification. It installs the lockfile dependencies, Noto CJK and core fonts and the official Playwright 1.66.1 Linux headless shell in an empty directory. The expected revision is 1260 and the consumer must report Chromium 161.0.8219.4. The offline phase runs the existing tests and rehearsal with the pinned Node 24.19.0, npm 11.9.0 and Python 3.12.14.

Run `python3 -B tools/test_release_rehearsal.py` for isolated guard tests. The [operator procedure](../../RELEASE.md#optional-first-release-verification) describes the inputs, evidence limits and independent checks. A skipped, incomplete or failed job leaves the release on HOLD.
