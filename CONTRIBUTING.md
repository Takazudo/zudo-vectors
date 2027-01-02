# Contributing to zudo-vectors

Use the Linux toolchain pinned in `mise.toml` and run commands at the repository root.

```sh
npm ci --ignore-scripts
npm run format:md:check
npm test
```

The bootstrap suite checks inherited code and resources without generating a catalog. It does not establish package, site or release readiness.

After changing AGENTS.md or a local skill also run the entry checks. The package.json format scripts do not cover the skill folders. Do not extend them there, because a package.json commit changes the admitted catalog checker.

```sh
node scripts/agent-workflows/check.mjs --write
node scripts/agent-workflows/check.mjs
node --test scripts/agent-workflows/contract.test.mjs
npm exec -- mdx-formatter --check ".agents/**/*.md" ".claude/**/*.md" ".grok/**/*.md"
```

The package entry points remain `npm run build` and `npm run test:package`. They must stop until the reviewed contract, catalog and admission path exist. The ZFB site requires the generated package under `dist/` before `node site/build.js` and `node site/test.js` can run. See [port scope](docs/port.md) and [release status](RELEASE.md).

Use a dedicated branch and PR linked to the relevant issue. Choose the base explicitly. Once `develop` exists, development and sync PRs target it, and `main` takes only reviewed promotions and release PRs. Until then PRs target `main`. Record the tested commit, commands and outstanding failures. Keep generated files out of source control and preserve license notices.
