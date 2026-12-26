# Vector source contract v1

Run `node --test tools/contract/contract.test.js` or `npm test` from the root. The fixtures are synthetic schema probes. The [catalog audit](../docs/catalog-audit.md) covers 200 planned subjects. Registration grants no artwork approvals.

## Trusted plan

Task 06 registers [subjects.json](subjects.json), a JSON array in fixed production order. Use [inputs](../tools/contract/inputs.js) at registration to obtain `parameters` with `inputs(id, width, height)`. Preserve input order. Each subject has exactly these fields.

| Field | Meaning |
| --- | --- |
| id, category | Stable lowercase slug and fixed category |
| width, height | Natural dimensions in SVG user units. The viewBox is always [0, 0, width, height] and aspect is width / height |
| name, description | Each an object with en and ja strings |
| aliases, features, uses | Each an object with en and ja arrays of searchable phrases |
| connections | Ordered list of [name] for a functional anchor or [name, xPercent, yPercent] for a fixed point. Split paired names into separate entries. Preserve inner-corners as one named point at the safe window origin |
| parameters | Ordered map of input names to type and default, with min and max for numeric values or UTF-16 lengths, values for enums, boolean or six-digit hex color otherwise |

[plan](../tools/contract/validate.js) checks the SHA-256 of UTF-8 JSON.stringify over the 200 ordered arrays `[id, category, width, height, Object.keys(parameters), connections]`. Leave this independently pinned expectation in the trusted checkout. A second digest covers the complete ordered registration, including localized copy and all parameter descriptors. Keep the canonical two-space JSON formatting with one final newline. Review translations and search quality independently. For the first 72 IDs the specified input names and dimensions are fixed. Types, presets, ranges, enum spellings and interpretation of percentage anchors are public v1 design decisions. Private renderer equivalence and migration remain untested.

## Staging and admission

Run the trusted checker against a separate directory containing exactly the submitted ID folders. For a PR, independently verify the changed path list against the trusted base and export only its added regular files under `contract/staged/` preserving relative paths. Reject unrelated changes, edits of the checker, symlinks and deletions. Never run intake code from an artwork branch.

```sh
python3 -B tools/staged.py V001 /path/to/isolated/staged
python3 -B tools/staged.py full contract/staged
```

Each adjacent pair of V001 through V040 owns the next ten subjects. Odd assignments use fine-line, rounded, chisel, solid and duotone. Even assignments use folded, pixel, reverse, copper and prism. Scope determines the exact 50 or 2,000 expected paths before reading any claimed cell identity. Missing catalog, missing or extra cells, duplicate JSON keys, bad bindings and repeated default geometry within a subject fail intake. File limits are 512,000 bytes per cell and 128 MB total.

Only the integrator owns optional `contract/admitted.json`. Missing or empty means zero admitted. After independent full review, record exactly the sorted [relative path, digest] pairs from `inspect(expected(plan(subjects)), entries)`. Each digest covers JSON.stringify of [subject, cell] in parsed key order. This is an integrity check. Review authorization and provenance verification remain separate. Partial checks cannot admit. A full check with no ledger reports checked 2000 and admitted 0. Require admitted 2000 before package generation. Release always stays on HOLD here, including zero history.

## Cell grammar

Write only `contract/staged/<id>/<family>.json`. Supply id, family, original author, origin describing the new drawing, license equal to MIT, palette, anchors, regions and ordered nodes. Optional transform is a six-scalar SVG matrix. No scripts, URLs as resources, CSS, raw SVG, path strings or executable expressions. Use plain JSON records. See [executable examples](../tools/contract/contract.test.js) for the punched tag, adjustable balloon, curved arrow and frame.

- A scalar is a finite number, an affine numeric binding such as `{"input":"curvature","scale":60,"offset":80}` or a numeric lookup such as `{"input":"direction","cases":[1,0,-1,0]}`. Options follow enum order, false then true, or integers from min through max. Scale and offset default to 1 and 0. Every declared input and palette role must be referenced.
- Palette maps role names to #RRGGBB or a color binding such as `{"input":"bg"}`. Fill and stroke name roles. Omit an absent paint. Supply strokeWidth with stroke. Optional opacity is positive through 1. Optional when selects a node with input and equals for boolean, enum or integer controls.
- Anchors map each connection name to [x, y] in local units. Regions map names to objects with kind and box [x, y, width, height]. Use text for safe type areas, inner for content windows and negative for transparent sample areas. Frames require inner. The tag requires a negative box containing its hole within one unit of (9, 28). Cut openings from filled paths with evenodd or leave space unpainted. White paint cannot represent a hole.
- Node kind circle takes cx, cy, r. Rectangles use rect with x, y, width, height, rx. Path nodes use path with d as arrays of absolute M, L, H, V, C, Q, A or Z commands and numeric operands. Optional fillRule, linecap, linejoin and dash [length, gap] are closed fields.
- Text nodes use text with a region name, fontSize and content array of text or integer input names concatenated in order. Optional fontFamily and uppercase bind by name. Treat the resolved text as plain data, including URL labels. Fit it inside the local box with measured wrapping or reduced type and clip overflow. Never interpret text as markup.

## Integration

Task 03 can copy the dependency-free [geometry module](../tools/contract/geometry.js) into the package. Pass one validated subject and its reviewed cell to `resolve(subject, cell, overrides, placement)`. Only the build checker needs the complete plan or the 72 input definitions. Use the returned viewBox, width and height. Draw local nodes with the returned matrix, then external placement, both in SVG [a,b,c,d,e,f] order. Anchor positions and region corners already include both transforms. Region box stays local. Map roles through palette or the mono override. Escape strings once with escapeXML for SVG, or use textContent. Expose source author, origin and license alongside subject metadata.

Task 04 should consume that package projection for comparison JSON, previews and downloads, retain natural aspect, and index both locales. Do not feed unresolved records to the legacy icon renderer. The inherited package generator stays gated pending Task 03. See [drawing and optical review](../docs/drawing-review.md) for family examples and evidence commands. Intake samples defaults, individual limits and options and combined minima and maxima. It cannot establish visual originality, text fit, curve and stroke extents, actual transparency or rights. Independent rendered review remains required.
