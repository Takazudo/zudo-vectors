---
name: l-deps-bump
description: Review first-party and third-party updates for zudo-vectors together with npm advisories.
---
Follow scripts/agent-workflows/dependencies.md in composite mode. Run `node scripts/agent-workflows/resolve-bumps.mjs --composite` once with the supplied flags. It includes the first-party plan, so do not run l-zudo-bump separately. Finish the compatibility and advisory review before any apply.
