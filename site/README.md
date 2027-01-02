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

The fixture build places synthetic review strips on the 300 registered canvases in all ten families. It exercises the measured text path on label-price-tag. The shapes do not represent those subjects. Only the fixture directory under evidence/site-fixture is written. Its comparison records carry a fixture flag that production inventory rejects. No receipt or staging file is created. Use `node site/preview.js --fixture` for a local inspection at port 4173, with both / and /demo/ mounts.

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

This test uses two synthetic IDs. It compares site export pixels with package toSVG at width 480 across all themes, modes and families. It also checks that the browser replays Node default glyphs without measuring live text. It compares edited Pixel labels, memo headers and attribution-chip roles with and without viewport clipping at native width, 64, 160, 480 and 960 pixels. The separate label test exercises editing, enlargement and download.

For the private edited-text sweep, use a scratch JSON object mapping each `subject/family.json` path to its validated cell from `tools/staged.py`’s `submission` entries. Pin all 60 assignment commits and use the trusted checker to read blobs without checking out submitted code. Keep the map outside the site and package. The sweep compares clipped and unclipped SVG pixels at rounded native aspect for 500 drawings, four edits and two widths, then checks 975 memo variants and 20 attribution-chip download renders from the built site fixture. It also blanks each field independently at width 160 on light paper across all four edits. Each field must change at least four pixels by 24 or more in an RGB channel. Even a one-channel difference of one fails the clip comparison. The report separates cases whose maximum delta is one.

```sh
for engine in chromium firefox webkit; do
  node site/text-sweep.js "$cells" "$engine" --fixture || exit 1
done
```

An upright role box 14 units high on a 260-unit drawing spans only 3.45 pixels at width 64. For edited boxes under eight pixels tall at that width, the browser budgets up to 1.5 pixels on each edge vertically, capped at 30% of the box per edge. Two lines below 3.5 pixels use a 26% cap and a bounded baseline adjustment. The same two-line blocks align their center to the 160 px grid within the available horizontal inset. The adjustment stays inside the declared box. These empirical margins address hinting on the tested engines. A thumbnail may still have less than one pixel per line. Read the full label alongside the preview or enlarge it. Font substitution on another system can change the result.

For a single upright label in a variable-height strip, the measured ink still fits the declared region. When the region spans at least half the drawing height and is at least four times as wide as it is tall, the browser lets the hidden viewport extend vertically by up to one pixel at width 64. The extra space accommodates raster hinting and fractional thumbnail heights. An unscaled single line with the full thumbnail inset keeps the original viewport. The extra space stops at the drawing edge and is disabled when another region overlaps the horizontal span. The strip probe compares isolated pixels at five widths using both intrinsic and requested SVG sizing. It also forces a crop to verify that the test detects lost ink. A font substitution on another machine can use the extra viewport space.

After integration and independent admission of all 3,000 cells, run `npm run build`, `node site/build.js`, `node site/test.js` and the engine and paired tests without the fixture flag. The production builder requires the committed ledger via tools/check.py. It loads the generated metadata, build resolver and SVG module, compares resolved geometry to the contract, and checks default SVG bytes against the review renderer and each package file. Text-bearing details also include the typed package leaf for editing, enlargement and export. Edited mono labels use the package theme foreground. Static projections inherit currentColor in mono. The UI uses square thumbnail slots with the original viewBox. Saved drawings retain their natural dimensions.

The expected tree has 44 HTML documents, 300 comparison JSON files and fourteen shared assets. Production admission checks the clean tree, full catalog and inventory before preparing the 359-file handoff with _headers. Only then can the production admission test and deployment rehearsal use a receipt. The [canonical deployment](DEPLOY.md) stays on HOLD until explicitly enabled.

## Source and attribution

- The ZFB page assembly, theme initialization, CSS order, verified local transitions, fallback links and search normalization follow the pinned source. The original CSS is retained with an extra monochrome rule for mosaic and swatch colours.
- ui.json contains 21 rounded interface glyphs extracted from the pinned MIT build. The controls, brand mark and GitHub mark stay separate from the catalog. See the [MIT notice](../LICENSE), [Jost provenance](fonts/jost/PROVENANCE.json) and [OFL](fonts/jost/OFL.txt).
- design.json keeps the reference family names, sample sizes and theme accents. categories.json localizes the thirteen catalog categories. The guide recipes follow the [drawing review](../docs/drawing-review.md) and link to staged examples on main for use after integration.
- The progressive 1200 × 630 JPEG uses the existing brand mark and bundled Jost with the vectors name. social.js pins its digest. No icons catalog artwork or prior release receipt is used.

## Circular stamp fixture

The optional arc fixture replaces only the ten synthetic stamp examples. Use a matching build and test flag. The ordinary fixture stays available for the existing rectangular suite.

```sh
VECTORS_ARC_BROWSERS=1 npm run test:package:fixture
node site/build.js --fixture --arc
node site/test.js --fixture --arc
node site/admission-test.js --fixture
for engine in chromium firefox webkit
do
  node site/package-test.js evidence/package-probe/dist "$engine" || exit 1
  ARC_ENGINE="$engine" node site/label-test.js --fixture --arc || exit 1
done
```

Generate the private package probes in the fresh destination described above before running the loop. The isolated install and site tests verify both existing content security policies. Default previews require no worker request. A changed label loads the same-origin worker once per active editing session. The editor cancels superseded work, clears stale previews, disables export during preparation or failure, shows both actual sizes and labels rectangular fallback. Full input and a 960 px enlargement are available for small print. The worker and three accompanying notices count toward the exact site inventory and the 25 MiB per-file limit. Neither fixture can pass production admission.
