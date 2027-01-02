# @takazudo/zudo-vectors

Private ESM candidate. Release remains on HOLD. A fixture archive contains only synthetic probes and cannot supply the catalog examples below.

## Individual imports

```js
import tag from "@takazudo/zudo-vectors/styles/fine-line/vectors/label-price-tag";
import { geometry, toSVG, toJSX, toTSX } from "@takazudo/zudo-vectors/svg";

const parameters = { currency: "¥", price: "1200", strikethrough: true };
const options = { parameters, size: 320, theme: "light", mode: "color" };
const svg = toSVG(tag, options);
const jsx = toJSX(tag, options);
const tsx = toTSX(tag, options);
const { anchors, regions, palette } = geometry(tag, parameters);
const { author, origin, license } = tag.cell;
```

Each leaf includes one subject and one family's source. The matching subpath ending in `.svg` is a static default asset. The optional `styles/fine-line/registry` default export loads that whole family.

The SVG is decorative. Give the surrounding content an accessible name when the image conveys meaning. Size sets the output width in pixels and preserves aspect. Omit it for native dimensions. Choose light or dark and color or mono. JSX and TSX return standalone React-style expressions. ZFB expects native SVG attribute spelling.

Use the returned viewBox and dimensions after each edit. Pass an optional six-number SVG placement matrix as the third geometry argument to obtain placed anchors and region corners. Region boxes stay local. Placement does not change exported SVG. The resolved record includes requested values, effective Pixel controls, nodes, matrix and role palette. Pass only trusted package leaves. Put user input in parameters.

Default glyphs use the reviewed outlines, including the three selectable Noto CJK JP faces on the sticky note. Edits request the review renderer’s default Noto Sans CJK JP face when no family is specified. Explicit choices request Noto Sans CJK JP, Noto Serif CJK JP or Noto Sans Mono CJK JP. Each keeps its generic browser fallback. Edited text in Node uses Resvg with Noto Sans and Serif CJK Regular installed under `/usr/share/fonts/opentype/noto/`. Browser bundles measure edits with Canvas and clip to the text region. Line fitting preserves explicit breaks, wraps overlong tokens between grapheme clusters and only scales down. The geometry values retain literal inputs. Text nodes carry the composed string. Browser edits reserve an antialiasing margin for small previews. Installed fonts can change glyph coverage, line breaks and exported appearance. Supply adjacent readable text and an enlargement for small labels. Bundle with package imports support so the browser selects the DOM implementation.

## Discovery and loading

```js
import { subjects, families, getSubject, search } from "@takazudo/zudo-vectors/metadata";
import { isId, isDrawable, isFamily } from "@takazudo/zudo-vectors/validate";

const matches = search("値札");
const controls = getSubject("label-price-tag")?.parameters;
```

Each subject carries `createdDate` and `updatedDate` as calendar days in Asia/Tokyo (`YYYY-MM-DD`). A documented historical gap can be `null`. Creation means first admission. Updates include accepted changes to meaning, design or any of the ten families. Renames preserve history. Formatting, migrations and regeneration alone do not change dates. Discovery results and individual leaves share the same dates and the catalog keeps its original order.

The bilingual index includes names, aliases, descriptions, features, uses, categories and IDs. Missing IDs return undefined. Discovery and validation import no drawings. Build tools in Node can select leaves dynamically.

```js
import { getVector, resolve } from "@takazudo/zudo-vectors/build";

const tag = await getVector("label-price-tag", "fine-line");
const leaves = await resolve({
  enabled: true,
  family: "fine-line",
  ids: ["label-price-tag", "arrow-curved"],
});
```

Selection deduplicates and sorts IDs. Disabled or omitted selections return an empty list. The build entry is Node-only. For browsers generate individual imports from the selection.

For an opted-in Pixel dashed frame, edit dashLength and gapLength through parameters. Geometry retains the requested values and returns ordinary rectangles at effective integer lengths and gaps. The source repeat instructions never reach SVG or resolved nodes.

## Workbench verification

Run `npm ci --ignore-scripts` and `npm run test:package:fixture` with Chromium available to Playwright or set CHROMIUM_PATH. The temporary consumer uses the warmed npm cache offline. Set `VECTORS_REPEAT_BROWSERS=1` with Chromium, Firefox and WebKit installed to compare the synthetic dashed frame’s resolved geometry, SVG bytes and DOM rectangles across engines. Fixture results grant zero admissions and write no production files.

Only after independent approval and a committed complete ledger, run `npm run build` and `npm run test:package` from the clean trusted repository. Recheck all 3,000 cells whenever checker inputs change. The ledger comparison verifies binding and receipts. Review authorization, provenance and publication remain separate decisions. See LICENSE for the MIT terms.

## Opt-in circular lettering

The synchronous SVG, JSX and TSX serializers replay a stamp's reviewed default numeric plan without opening a font. For either edited label on a leaf whose outer region has `arc`, use the asynchronous preparation entry. A missing or stale plan fails synchronous replay. An unchanged rectangular region keeps its existing typography.

```js
import { prepareSVG } from "@takazudo/zudo-vectors/lettering";

const parameters = { text: "夏の特別販売", innerText: "office", fontSize: 14 };
const { plan, svg, jsx } = await prepareSVG(stamp, { parameters }, signal);
if (plan.mode === "unrenderable") {
  showError(plan.field, plan.reason);
} else {
  showPreview(svg, plan.mode, plan.text.fittedSize, plan.innerText.fittedSize);
  enableDownloads(svg, jsx);
}
```

Supply a trusted package stamp leaf and an optional AbortSignal. Keep both original field values visible. Show the fallback reason for `box-fallback`. Never export stale data while waiting, after cancellation, on load failure or for `unrenderable`. Returned strings reuse the immutable plan. JSX also serves as the TSX expression. The existing serializers can replay `{ ...stamp, lettering: plan }` with the same parameters. The checksum detects cache damage. Only use plans generated by this package.

For browser edits copy `lettering-worker.js` and its three neighboring lettering notice and provenance files to the same-origin application root. The default root is `/`. The gallery sets the body's `data-base` to its local mount. Use HTTPS or localhost with ES module workers and Web Crypto. The first edit loads one self-contained worker with an embedded original OTF. No remote font, WebAssembly, dynamic evaluation or CSP change is needed. The queue admits eight pending operations. Idle workers terminate after 30 seconds, and a 60-second timeout fails outstanding work. A queued cancellation preserves a loading worker. Cancelling a lone running job terminates it. Node loads the same compiled engine locally on demand.

The original Noto Sans CJK JP Regular 2.004 font is © 2014–2021 Adobe and distributed under the SIL Open Font License 1.1. Noto is a trademark of Google Inc. Keep `lettering-OFL.txt`, `lettering-NOTICES.txt` and `lettering-PROVENANCE.json` with the worker. These identify the original font, Unicode data, bundled MIT components, hashes and versions. The package's MIT license covers its own code.
