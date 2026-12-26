# zudo-vectors site

Task [04](https://github.com/Takazudo/zudo-vectors/issues/5) ports the [pinned ZFB site](https://github.com/Takazudo/zudo-icons/tree/3b94806b47a28afb730e543f965e0c4a33eb87e5/site) on foundation `41ec2cf1d5f59c89b88dd5feb1f27e598b42e2ba`. Release stays on HOLD. Run these commands from the repository root with the pinned tools, Debian fonts-noto-cjk and Playwright browsers.

## Independent site checks

```sh
npm ci --ignore-scripts
npm test
node site/build.js --fixture
node site/test.js --fixture
node site/label-test.js --fixture
node site/engines-test.js webkit --fixture
node site/engines-test.js firefox --fixture
node site/admission-test.js --fixture
node site/deploy-test.js
```

The fixture build places synthetic review strips on the 200 registered canvases in all ten families. It exercises the measured text path on label-price-tag. The shapes do not represent those subjects. Only the fixture directory under evidence/site-fixture is written. Its comparison records carry a fixture flag that production inventory rejects. No receipt or staging file is created. Use `node site/preview.js --fixture` for a local inspection at port 4173, with both / and /demo/ mounts.

For paired measurements, use a separate clean checkout of the pinned reference. In that checkout run `npm ci --ignore-scripts`, `npm run build` and `node site/build.js`. Return to the vectors root and run

```sh
for engine in chromium firefox webkit
do
  node site/paired-test.js "$engine" ../zudo-icons --fixture
done
```

The comparison checks the reference revision and tracks screenshots and layout.json under evidence/pairs per engine. The seven widths each exercise eleven states, alternating languages, themes and mounts. Review the paired captures visually. Text wrapping, article height, grid length and scroll offsets depend on the subject and copy. This sample does not qualify production art or replace the full Task 28 matrix.

## Package seam

[Task 03](https://github.com/Takazudo/zudo-vectors/pull/40) supplies the package. To exercise only its private probes after integration, use a fresh fixture destination.

```sh
PYTHONPATH=tools python3 -B -c 'from generate import compile_package,write_package,ROOT; from package.probes import probes; write_package(ROOT/"evidence/package-probe/dist",compile_package(probes()))'
node site/package-test.js evidence/package-probe/dist
```

This test uses two synthetic IDs. It compares site export pixels with package toSVG at width 480 across all themes, modes and families. It also checks that the browser replays Node default glyphs without measuring live text. It also compares edited Pixel labels with and without viewport clipping at native width, 64, 160, 480 and 960 pixels. The separate label test exercises editing, enlargement and download.

After integration and independent admission of all 2,000 cells, run `npm run build`, `node site/build.js`, `node site/test.js` and the engine and paired tests without the fixture flag. The production builder requires the committed ledger via tools/check.py. It loads the generated metadata, build resolver and SVG module, compares resolved geometry to the contract, and checks default SVG bytes against the review renderer and each package file. Text-bearing details also include the typed package leaf for editing, enlargement and export. Edited mono labels use the package theme foreground. Static projections inherit currentColor in mono. The UI uses square thumbnail slots with the original viewBox. Saved drawings retain their natural dimensions.

The expected tree has 44 HTML documents, 200 comparison JSON files and ten shared assets. Production admission checks the clean tree, full catalog and inventory before preparing the 255-file handoff with _headers. Only then can the production admission test and deployment rehearsal use a receipt. The site has no live deployment step.

## Source and attribution

- The ZFB page assembly, theme initialization, CSS order, verified local transitions, fallback links and search normalization follow the pinned source. The original CSS is retained with an extra monochrome rule for mosaic and swatch colours.
- ui.json contains 21 rounded interface glyphs extracted from the pinned MIT build. The controls, brand mark and GitHub mark stay separate from the catalog. See the [MIT notice](../LICENSE), [Jost provenance](fonts/jost/PROVENANCE.json) and [OFL](fonts/jost/OFL.txt).
- design.json keeps the reference family names, sample sizes and theme accents. categories.json localizes the thirteen catalog categories. The guide recipes follow the [drawing review](../docs/drawing-review.md) and link to staged examples on main for use after integration.
- The progressive 1200 × 630 JPEG uses the existing brand mark and bundled Jost with the vectors name. social.js pins its digest. No icons catalog artwork or prior release receipt is used.
