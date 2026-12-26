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

Only after independent approval and a committed complete ledger, run `npm run build` and `npm run test:package` from the clean trusted repository. Recheck all 2,000 cells whenever checker inputs change. The ledger comparison verifies binding and receipts. Review authorization, provenance and publication remain separate decisions. See LICENSE for the MIT terms.
