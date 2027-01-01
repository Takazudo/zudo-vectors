---
name: l-zudo-bump
description: Plan first-party @takazudo dependency updates for zudo-vectors.
---
Read scripts/agent-workflows/dependencies.md. Run `node scripts/agent-workflows/resolve-bumps.mjs` with the supplied package names and flags. Planning is the default and changes nothing. Apply only a reviewed plan. In composite mode reuse the plan that l-deps-bump already made.
