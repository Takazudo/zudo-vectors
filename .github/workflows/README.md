# Vector workflows

Both PR checks target main and the integration branch. Full Git history is needed to check the admission source and checker. The site checks use the submitted head. Contract checks also run on main pushes.

Package publication runs automatically after a qualified release PR merge and successful main contracts. Code-only changes and missing manifests stay on HOLD. See [release controls](../../RELEASE.md) for the exact review, admission, OIDC and recovery requirements.
