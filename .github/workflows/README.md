# Vector workflows

Both PR checks target main, develop and the integration branch. Only pushes to main publish or deploy. Keep main as the default branch, because the publisher runs from the default branch and stops when it is not main. See [branch routing](../../RELEASE.md#branch-routing-and-release-rounds). Full Git history is needed to check the admission source and checker. The site checks use the submitted head. Contract checks also run on main pushes.

Package publication runs automatically after a qualified release PR merge and successful main contracts. Code-only changes and missing manifests stay on HOLD. See [release controls](../../RELEASE.md) for the exact review, admission, OIDC and recovery requirements.

## Optional 0.1.1 verification

[Verify 0.1.1 successor offline](release-rehearsal.yml) accepts only an owner dispatch on main, attempt one. It has read-only repository contents access and runs on fresh Ubuntu 24.04 without persisted checkout credentials, deployment environments, OIDC or artifact uploads. It cannot start the publisher. All four mandatory PR jobs remain separate.

Before leaving the dispatch SHA, the runner checks full history, current main and topic refs, the frozen 0.1.0 tag objects, the isolated recovery merge and the exact data-only changes. The notes commit adds one bilingual file. Its child modifies the changelog and adds the 0.1.1 manifest. Before installing dependencies the runner checks the detached checkout. It rechecks the refs after verification. Missing recovery evidence stops the run.

The runner installs locked dependencies, Noto CJK and core fonts, and official Playwright 1.66.1 tools in an empty browser directory. It checks the executable digests for Linux Chromium headless shell 1260 and FFmpeg 1013 before and after the tests. The consumer must report Chromium 161.0.8219.4. The offline phase uses Node 24.19.0, npm 11.9.0 and Python 3.12.14. It runs the existing tests and either `--prepare 0.1.1 --consumed 0.1.0` on the notes commit or `--active` on the candidate.

Run `python3 -B tools/test_release_rehearsal.py` for isolated guard tests. The [operator procedure](../../RELEASE.md#optional-011-verification) explains the separate runs and evidence limits. A skipped, incomplete or failed job leaves the release on HOLD.
