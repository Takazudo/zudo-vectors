# Vector source contract v1

Run `node --test tools/contract/contract.test.js` or `npm test` from the root. The fixtures are synthetic schema probes. The [catalog audit](../docs/catalog-audit.md) covers the first 200 of 300 planned subjects. Registration grants no artwork approvals.

## Trusted plan

Task 06 registers [subjects.json](subjects.json), a JSON array in fixed production order. Use [inputs](../tools/contract/inputs.js) at registration to obtain `parameters` with `inputs(id, width, height)`. Preserve input order. Each subject has exactly these fields.

| Field | Meaning |
| --- | --- |
| id, category | Stable lowercase slug and fixed category |
| width, height | Default natural dimensions in SVG user units. Use resolved dimensions for layout and export |
| name, description | Each an object with en and ja strings |
| aliases, features, uses | Each an object with en and ja arrays of searchable phrases |
| connections | Ordered list of [name] for a functional anchor or [name, xPercent, yPercent] for a fixed point. Split paired names into separate entries. Preserve inner-corners as one named point at the safe window origin |
| parameters | Ordered map of input names to type and default, with min and max for numeric values or UTF-16 lengths, values for enums, boolean or six-digit hex color otherwise |

[plan](../tools/contract/validate.js) checks the SHA-256 of UTF-8 JSON.stringify over the 300 ordered arrays `[id, category, width, height, Object.keys(parameters), connections]`. Leave this independently pinned expectation in the trusted checkout. Two more digests cover the original 200 rows and the complete ordered registration, including localized copy and all parameter descriptors. Keep the canonical two-space JSON formatting with one final newline. Review translations and search quality independently. For the first 72 IDs the specified input names and dimensions are fixed. Types, presets, ranges, enum spellings and interpretation of percentage anchors are public v1 design decisions. Private renderer equivalence and migration remain untested.

## Staging and admission

Use a clean trusted checker checkout. Fetch the submission without checking out or executing contributor code. Supply full lowercase Git commit IDs from the same repository. Verify the assigned base and latest PR head independently.

```sh
python3 -B tools/staged.py V001 "$PR_HEAD" --base "$ASSIGNED_BASE"
python3 -B tools/staged.py full "$INTEGRATION_HEAD"
```

The CLI reads Git objects only. It checks the assignment diff against the ancestor base (default checker HEAD), requires 50 regular additions and rejects foreign changes. Full mode reads the entire staged subtree. The same size-checked and object-ID-verified bytes supply raw SHA-256 hashes, duplicate-key parsing, validation and optional optical review. A filesystem export, symlink or mutable branch name is invalid input.

Each adjacent pair of V001 through V060 owns the next ten subjects. Odd assignments use fine-line, rounded, chisel, solid and duotone. Even assignments use folded, pixel, reverse, copper and prism. Scope determines the exact 50 or 3,000 expected paths before reading any claimed cell identity. Missing catalog, missing or extra cells, duplicate JSON keys, bad bindings and repeated default geometry within a subject fail intake. File limits are 512,000 bytes per cell and 128 MB total.

Only the integrator owns optional `contract/admitted.json`. Missing or empty means zero admitted. After independent full review, record an object with the exact returned binding and a receipts field containing the sorted [relative path, digest] pairs from `inspect(expected(plan(subjects)), entries)`. Each digest covers JSON.stringify of [subject, cell] in parsed key order. Binding includes the source commit and tree, per-path raw hashes and last trusted commit touching checker code, dependency manifests or catalog. Review the pinned pre-ledger source again from the checker checkout with the ledger committed. Reject stale evidence after any source or checker change. Review authorization and provenance verification remain separate. Partial checks cannot admit. A full check with no ledger reports checked 3000 and admitted 0. Require admitted 3000 before package generation. Release always stays on HOLD here, including zero history.

## Cell grammar

Write only `contract/staged/<id>/<family>.json`. Supply id, family, original author, origin describing the new drawing, license equal to MIT, palette, anchors, regions and ordered nodes. Optional transform is a six-scalar SVG matrix. No scripts, URLs as resources, CSS, raw SVG, path strings or executable expressions. Use plain JSON records. See [executable examples](../tools/contract/contract.test.js) for the punched tag, adjustable balloon, curved arrow and frame.

- A scalar is a finite number, an affine numeric binding such as `{"input":"curvature","scale":60,"offset":80}` or a numeric lookup such as `{"input":"direction","cases":[1,0,-1,0]}`. Options follow enum order, false then true, or integers from min through max. Scale and offset default to 1 and 0. Every declared input and palette role must be referenced.
- Palette maps role names to #RRGGBB or a color binding such as `{"input":"bg"}`. Fill and stroke name roles. Omit an absent paint. Supply strokeWidth with stroke. Optional opacity is positive through 1. Optional when selects a node with input and equals for boolean, enum or integer controls.
- Anchors map each connection name to [x, y] in local units. Regions map names to objects with kind and box [x, y, width, height]. Use text for safe type areas, inner for content windows and negative for transparent sample areas. Frames require inner. The tag requires a negative box containing its hole within one unit of (9, 28). Cut openings from filled paths with evenodd or leave space unpainted. White paint cannot represent a hole.
- Node kind circle takes cx, cy, r. Rectangles use rect with x, y, width, height, rx. Path nodes use path with d as arrays of absolute M, L, H, V, C, Q, A or Z commands and numeric operands. Optional fillRule, linecap, linejoin and dash [length, gap] are closed fields.
- Text nodes use text with a region name, fontSize and content array of text or integer input names concatenated in order. Optional fontFamily and uppercase bind by name. Treat the resolved text as plain data, including URL labels. Fit it inside the local box with measured wrapping or reduced type and clip overflow. Never interpret text as markup. Every nonblank text input needs a visible binding. The raw value stays in values and the composed label stays on the resolved node.
- An optional text-only `tilt` is either 45, -45 or a position selection such as `{"input":"position","cases":[45,-45,-45,45]}` for bottom-left, bottom-right, top-left and top-right respectively. The renderer centers a 4∶1 strip inside the safe box, then rotates lettering around its center. Its shorter enclosing box dimension limits both axes. Leave enough space for the whole strip. Check the actual background separately. Tilt leaves all anchors, region corners, cell transforms and Pixel grid rules intact.

## Variable geometry

The height control on ribbon-flat and highlight-bar changes the canvas itself. Default sizes remain 400×80 and 300×32. At heights 40–160 and 16–64 respectively, draw the band over the resolved height. Bind its end anchors to half height and the text box to height minus top and bottom insets. Never scale the original rectangle to squeeze the maximum into the default box. All families use the effective height for bounds, viewBox, aspect and native SVG size. Raster height rounds to device pixels. Consume the returned geometry on every edit.

Pixel accepts the same user ranges. Requested values remain in values. For effective geometric inputs round numeric controls to the nearest integer, except depth and curvature to hundredths, with ties toward positive infinity. Round resulting affine coordinates to integers. This rule applies equally to nodes, anchors and regions. Fixed percentage anchors retain exact precision. Font size is typographic only. Use integer constants and orthogonal filled paths. For a variable band, keep cap thickness constant, move the far cap with height minus its thickness and repeat one-unit rows between caps. A node with `"when":{"input":"height","atLeast":41}` adds a row at that effective threshold. Pixel numeric cases and equals use quantized states in ascending order. Do not stretch caps or tiles.

Intake and optical preflight cross every integer, enum, boolean and Pixel grid state with all other geometric axes. Continuous non-Pixel axes and font sizes use min, default and max. This covers finite branch interactions, not an analytic proof for arbitrary continuous interiors. Every resolve checks the actual overrides. Rendered evidence covers individual integer choices and targeted extremes.

## Pixel dashed frame repetition

Only the registered 400×300 Pixel `frame-dashed` may opt in. The [synthetic fixture](../tools/contract/repeat-fixture.js) shows the complete profile. Use identity or omit transform. Placement is independent. Use only palette role `ink` bound to color, an inner `window` at [52,52,296,196] and `inner-corners` at [52,52]. Supply four filled corner paths and exactly four square-ended filled repeat rectangles. Omit all other node options, including stroke, opacity and when.

```json
{
  "kind": "rect",
  "x": 42,
  "y": 14,
  "width": 316,
  "height": { "input": "thickness" },
  "rx": 0,
  "fill": "ink",
  "repeat": {
    "axis": "x",
    "length": { "input": "dashLength" },
    "gap": { "input": "gapLength" }
  }
}
```

Horizontal spans start at 42 and run 316 units. Vertical spans use axis y, start at 40 and run 220 units. Bind the cross dimension directly to thickness. Start it at 14 on near sides or use a thickness binding with scale −1 and offset 286 (bottom) or 386 (right). Both spans exceed the 96 units needed for the largest dash and two gaps.

Each corner occupies a 28×26 box inset 14 units from both canvas edges. Reflect the top-left construction horizontally or vertically for the other corners. Use 1–32 connected, positive-area rectangular subpaths per corner in M H V H Z order, starting at the local outermost vertex and moving inward then back. Overlap or share an edge to connect. Contact each adjoining span over exactly the thickness at its outer edge. Only thickness and radius can affect these paths.

Length and gap accept only the direct bindings shown above. For effective integers d and g from 1 through 32 and span L, emit n = floor((L − g)/(d + g)) ordinary rectangles of length d, separated by g. Reserve g at both ends and divide leftover units evenly, putting any odd unit at the far end. Validate entire envelopes before expansion. Count ordinary nodes and all copies before allocating output. Both source and expanded limits are 4,096 nodes.

The checker proves independence by construction. The four corner boxes and four strips have disjoint interiors and stay outside the window even at maximum thickness. Only corner geometry and cross dimensions vary across the 492 thickness/radius states. Only the in-span intervals vary across the 1,024 length/gap pairs. Check both factors with the other at defaults, including integer boundaries, connected corners, envelope contacts, exact gaps, maximal counts and paint checks. These 1,516 visits cover 503,808 combinations. The default occurs in both loops. Override probes and the expanded fingerprint run separately. Other cells keep the existing enumeration. Re-run optical review when a drawing opts in.

## Integration

Task 03 can copy the [geometry module](../tools/contract/geometry.js) and its sibling controls.js into the package. Pass one validated subject and its reviewed cell to `resolve(subject, cell, overrides, placement)`. Only the build checker needs the complete plan or the 72 input definitions. Use the returned viewBox, width and height. Draw local nodes with the returned matrix, then external placement, both in SVG [a,b,c,d,e,f] order. Anchor positions and region corners already include both transforms. Region box stays local. Map roles through palette or the mono override. Escape strings once with escapeXML for SVG, or use textContent. Expose source author, origin and license alongside subject metadata.

Task 04 should consume that package projection for comparison JSON, previews and downloads, retain natural aspect, and index both locales. Do not feed unresolved records to the legacy icon renderer. The inherited package generator stays gated pending Task 03. See [drawing and optical review](../docs/drawing-review.md) for family examples and evidence commands. Intake samples defaults, individual limits and options and combined minima and maxima. It cannot establish visual originality, text fit, curve and stroke extents, actual transparency or rights. Independent rendered review remains required.

## Circular stamp text

Only `stamp-circular` may add `arc` to its existing outer `text` region. Keep its original rectangular `box` for fallback. The example uses one of the two box profiles.

```json
{
  "kind": "text",
  "box": [46, 26, 68, 14],
  "arc": {
    "center": [80, 80],
    "inner": 44,
    "outer": 62,
    "start": 195,
    "sweep": 150,
    "direction": "cw",
    "padding": 1,
    "tracks": 3
  }
}
```

All eight fields are required literals. Angles use degrees from positive x in SVG coordinates. Start is in [0, 360), sweep in [0.001, 360], and direction is `cw` or `ccw`. Keep the center at the local center anchor [80, 80] on the 160 × 160 canvas. Both radii must be within [0.001, 80]. Padding is nonnegative. The outer radius minus the inner radius and twice the padding must leave at least 0.001 units. Tracks is an integer from one to three. The cell transform must be identity. External placement returns a placed origin and two unit basis vectors in `placedArc` alongside the local arc.

Keep the registered four controls and two direct text nodes. Each binds only its own region and corresponding content field, with unscaled `fontSize`, fill and optional stroke. Omit opacity on both labels or set it to the literal number 1. Other painted nodes and rectangular-only cells keep their opacity rules. Tilt, conditions, font selection and additional text are excluded. Only negative regions may accompany these two regions. The profile permits up to eight regions, 128 nodes and 2,048 total path commands and other nodes. Pixel keeps its existing integer rules for nontext geometry.

Keep both inputs intact up to 96 UTF-16 units each. Check the actual outlines against the opening, inner text and other painted geometry. A fitting error or missing glyph blocks export. The editor can show a safe rectangular fallback. Perimeter review fails on fallback. See [review limits](../docs/drawing-review.md#circular-lettering). This extension changes no registrations or admission criteria.
