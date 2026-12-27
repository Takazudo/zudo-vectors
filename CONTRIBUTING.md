# Contributing to zudo-vectors

Use the Linux toolchain pinned in `mise.toml` and run commands at the repository root.

```sh
npm ci --ignore-scripts
npm run format:md:check
npm test
```

The bootstrap suite checks inherited code and resources without generating a catalog. It does not establish package, site or release readiness.

The package entry points remain `npm run build` and `npm run test:package`. They must stop until the reviewed contract, catalog and admission path exist. The ZFB site requires the generated package under `dist/` before `node site/build.js` and `node site/test.js` can run. See [port scope](docs/port.md) and [release status](RELEASE.md).

Use a dedicated branch and PR linked to the relevant issue. Record the tested commit, commands and outstanding failures. Keep generated files out of source control and preserve license notices.
