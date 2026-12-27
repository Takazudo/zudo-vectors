# Drawing and optical review

Task 05 supplies ten original synthetic print proofs in [fixtures.js](../tools/review/fixtures.js). They share a punched eye and type area so differences in construction are easy to compare. Never stage them, trace their outlines for catalog art, or count them toward admission. Reference the [pinned family definitions](https://github.com/Takazudo/zudo-icons/blob/3b94806b47a28afb730e543f965e0c4a33eb87e5/contract/design.json) and [paint checks](https://github.com/Takazudo/zudo-icons/blob/3b94806b47a28afb730e543f965e0c4a33eb87e5/tools/art.py). Keep the MIT notices and original drawing credits. Work from the assigned composition at its natural dimensions. No square normalization, private artwork or inherited release evidence.

## Family direction

| Family | Construction | Inspect at 64 and in mono |
| --- | --- | --- |
| fine-line | Use open contours and intentional air inside the form. Simplify crowded details. | Preserve openings without a second ring. |
| rounded | Carry the outer radius through joins and interior type space. | Keep functional arrow tips precise. |
| chisel | Cut straight diagonal bites into both the silhouette and its counterforms. | Keep recognizable cuts without folded shading. |
| solid | Balance a heavy primary silhouette with large through cuts. | Read the mass, holes and steps in black alone. |
| duotone | Separate two value planes by depth. Give the rear plane a distinct role or opacity. | Swap their emphasis and check the overlap still makes sense. |
| folded | Draw a return, its shadow and a visible front as separate faces. | Connect crease ends and align the anchors with the actual fold. |
| pixel | Build filled integer rectangles and orthogonal stair paths. Keep both caps fixed and repeat whole center tiles for length changes. | Compare the cap masks at every length. No diagonal closures, smooth strokes or embedded rasters. |
| reverse | Cut a legible light figure out of a large ground. Declare transparent sample regions. | Inspect the alpha channel and both papers. White paint closes a hole. |
| copper | Redraw a clasp, tip or edge as one small metallic highlight using role `spot`. | Check the placement has a purpose and the rest stays restrained. |
| prism | Overlap transparent planes and draw an intermediate face. Keep clear space behind type. | Check contour, joints and contrast against both papers. |

## Run from a trusted checkout

Use the pinned Linux tools, `npm ci --ignore-scripts` and Debian `fonts-noto-cjk` for English and Japanese shaping. Tests with empty labels need no fonts. Each run needs a fresh output directory. Keep generated evidence out of Git.

```sh
npm test
mkdir -p evidence
node tools/review/run.js fixtures evidence/proofs
python3 -B tools/staged.py V001 "$PR_HEAD" --base "$ASSIGNED_BASE" --review evidence/V001
python3 -B tools/staged.py full "$INTEGRATION_HEAD" --review evidence/full
```

The last two commands require Task 06. Follow [intake](../contract/README.md) to check the PR base, head, added paths and file modes in the immutable submission commit. Never execute a contributor's checker. The optional flag sends the same duplicate-key-checked payload to the optical runner. It calls `validate` before creating output. A single V001–V040 assignment requires its exact 50 paths. Full requires all 2,000 and checks any ledger. Neither command writes approvals. Record the submitted head separately from the trusted checker head. Run from clean source and retain the JSON and sheets with the review.

### Rechecking frozen assignments

For the assignments frozen at `41ec2cf1d5f59c89b88dd5feb1f27e598b42e2ba`, keep that exact `ASSIGNED_BASE` even when the trusted checker changes. After independent adoption, use a clean checkout at the exact designated checker commit. Set `TRUSTED_CHECKER` and `PR_HEAD` to full commit IDs supplied by the reviewer. Use a fresh private directory outside Git.

```sh
set -eu
ASSIGNED_BASE=41ec2cf1d5f59c89b88dd5feb1f27e598b42e2ba
test "$(git rev-parse HEAD)" = "${TRUSTED_CHECKER:?}"
test -z "$(git status --porcelain)"
npm ci --ignore-scripts
out=$(mktemp -d ../review.XXXXXXXX)
python3 -B tools/staged.py V001 "${PR_HEAD:?}" --base "$ASSIGNED_BASE" --review "$out/V001"
```

Verify summary `head` against the checkout and `binding.checker` against the last commit touching the checker paths in `tools/staged.py`. Verify the source, tree, base and blob hashes against Git. Preserve prior receipts as historical evidence. Repeat the complete review with the final trusted checker before admission.

The optical loop yields to Node after each case so native raster cleanup can run between batches of 40 renders. The matrix and selected PNGs are written in the same order. To check a runner change, compare complete fixture directories byte for byte except for the checkout head in the summary, and measure peak RSS on a parameterized assignment.

## Painted bounds

Intake covers every finite geometry combination before optical sampling. For an opted-in [Pixel dashed frame](../contract/README.md#pixel-dashed-frame-repetition), the summary records actual visits in `paintStates` and the two factors, expanded node range and equivalent coverage separately in `proofs` by source path. In `summary.json`, `paintStates` counts these checks per submitted cell separately from the render count. Filled polygons stay within their validated vertices. Orthogonal Pixel shapes cannot carry strokes. For stroked rectangles and circles, project the outer shape onto each canvas axis after the transform. Curved or stroked paths use cached per-node SVG extents, with a padded optical check for conservative bounds. The comparison uses the logical viewBox even when device pixels round up or down. Text relies on the enclosed safe box and measured fit at render time. Reviewers should still check continuous interiors, subpixel clipping, and type legibility.

## Reading the evidence

Open `index.html` locally. Compare ten family drawings per subject and 200 subjects per family in full mode, or five by ten in assignment mode. Read each row as light color, light mono, dark color, dark mono and a transparent enlargement. Each cell directory holds those PNG views for every case. Inspect `summary.json` first. Failures stop that cell and return a failing process. A partial folder or missing summary cannot establish a complete run. Resolve all warnings before approval.

Each line in `matrix.jsonl` identifies the SHA-256 of JSON.stringify of [subject, cell], resolved input values, transformed anchors and region corners. Each result is [theme, paint, requested width, surface, actual width, actual height, mean alpha fraction or null on paper, raw RGBA SHA-256]. The 40 renders per case cross natural width and 64, 160, 480, 960 with both themes, both paint modes and transparent or paper surfaces. The proof set produces 6,600 renders. One static cell needs 40. Text controls get empty, short and maximum-length English and Japanese against combined numeric and option minima, defaults and maxima. Also exercise actual defaults, separate extrema, every enum option, boolean state and individual color changes. Every bounded integer gets an individual case. Preflight checks the Cartesian product described in the contract. Inspect additional mixed inputs where interactions matter.

The reviewer uses the [resolved contract](../tools/contract/geometry.js) at identity placement, a local resvg projection, measured line fitting and the pinned palette's dark counterparts. Unknown authored colors stay literal. Mono forces one foreground and preserves opacity. Check type on filled surfaces particularly carefully. At 160, the checker compares the full drawing against a blank version and against each omitted text node. Fewer than four changed pixels at a difference of at least 24 in any RGB channel on either paper raises a warning. Missing bound spans, overlapping text and escaped bounds fail separately. Fitting does not guarantee legibility. Keep text out of the art or design a transparent knockout where required. Review PNGs use local Noto fonts. No font outlines enter the source catalog. Package and site owners should use the same geometry and role names and verify their own text layout and output against these views.

Automatic checks cover visible alpha, aspect, estimated bounds with padded raster confirmation, inner and negative sample coverage at widths of at least 480, and ink near start, end, tip and tail. Leave an antialiasing margin inside declared transparent regions. The [family checks](../tools/review/checks.js) are minimum structural signals. The default mask comparison discards text, color and opacity, normalizes stroke width and flags at most one percent alpha difference relative to the union. These thresholds are review choices. They cannot establish semantic anchor alignment, preserved details, authorship or creative distinction.

Inspect small-size stroke loss, true transparent windows, misplaced tips after direction changes, five balloon styles, safe text and visual identity at every extreme. For pixel lengths, compare fixed caps and repeating tiles as in the [raster test](../tools/review/review.test.js). The synthetic tile count is a fixture input only. Use [effective grid inputs](../contract/README.md#variable-geometry) for all dependent geometry. Keep fixed percentage anchors precise.

Independent reviewers should record subject, family, assignment, source and checker commits, input digest, condition, marked defect and replacement result. Return only failed cells for redrawing. Verify corrected heads and repeat full cross-family review before any admission. Release stays on HOLD.

## Measured labels

The [shared layout](../tools/review/layout.js) preserves explicit breaks and the requested size when it fits. Otherwise it measures up to five additional wraps near the estimated row count. It prefers word breaks and avoids stranding common Japanese punctuation. Overlong tokens can split between graphemes. Each candidate uses shaped line bounds including stroke allowance and leading. The best uniform scale never exceeds one. Node caches at most 256 measured strings within an estimated 8 MB string budget. Pinned Noto coverage does not extend to every Unicode sequence. Check for substitution glyphs, particularly emoji.

The checker and package Node entry use Resvg. Default package glyphs replay those exact paths in the browser. Live browser edits measure installed fonts using Canvas. They reserve extra room for rasterization at 64 pixels and use geometric text rendering. Local fallback, hinting and a different font on another device can change edited typography. Review a downloaded SVG on its target host. A contrast change at thumbnail size cannot establish that a long label is readable there. Use the adjacent full text and enlargement. Release remains on HOLD.

## Circular lettering

For an opted-in stamp the [shaper](../tools/review/lettering/engine.js) handles both labels with the same pinned Noto Sans CJK JP Regular CFF face. It reads horizontal Japanese and Latin runs, common punctuation and supported Bopomofo marks. It uses the pinned grapheme implementation and script data. Normalization compares the shaped and original scalar streams without changing raw inputs. Reject unsupported scripts, missing glyphs, variation selectors, tabs, orphan marks and unpositioned combining marks. For example, decomposed kana and e with acute compose, but x with acute fails when the face supplies no positioning. Two zero-advance marks with the same outline and origin in a single cluster fail with `coincident-mark`. Other mark overlaps stay eligible. Review diagnostics identify the field and, where available, its UTF-16 offset.

Both stamp labels must be opaque. The 160 px omission test for each nonblank label must change at least four pixels by at least 24 in an RGB channel. Falling below the threshold fails arc review. Rectangular-only cells retain the previous warning.

Breaks retain CRLF, CR, LF, line separators and blank lines. Fitting uses kerning, ligature clusters, shaped offsets, 0.09 em spacing between clusters and a second shaping pass on each distinct candidate line. It prefers word boundaries and avoids common prohibited Japanese starts and ends. Read tracks from outside inward. A whole cluster shares a rigid tangent rotation around its midpoint. Ink bounds set the baseline. Matrices round to eight decimal places before geometric verification. The bounded search keeps the largest verified candidate it sampled, up to the request, on a tenth-unit grid plus the requested size. It makes at most nine trials per row count and does not prove a global optimum for nonmonotone obstacles. A safe sector has priority over a box.

[Clearance](../tools/review/lettering/clearance.js) checks the canvas, both padded radii, angular boundaries, the 360-degree seam, other clusters and rows, the other label, negative boxes and painted obstacles. Only the first low-opacity concentric filled duotone disk covering the entire sector and both boxes can serve as a backing. Adaptive quadratic and cubic subdivision bounds each control hull within 0.008 local units of its chord. Circle segments use a sagitta bound. Distances include both approximation margins and stroke clearance. Boundary intersections and winding containment respect holes. Glyph strokes use round joins. Conservative treatment of other joins, dashes and rounded rectangles can reject an otherwise possible fit. Obstacle A commands must be horizontal circular diameters. Other arcs fail closed.

The two labels share a 24 million work allowance for collision checks. Subdivision depth is at most 12. The obstacle set and each candidate separately admit up to 131,072 flattened vertices. Each label permits 192 shaped candidate lines in cache and at most 192 placements with 512 commands per glyph. The replay limit is 98,304 commands total and 4 MiB per prepared plan. The engine keeps up to 1 MiB each of path data and one serialized plan by encoded size and rotates the face after eight uncached preparations. These are work and data limits. Process memory includes font tables, intermediate contours, worker code and JavaScript runtime overhead.

Inspect both papers and both paint modes at 64, native 160, 480 and 960 pixels. A clear outline at 3 units per em is still very small at native size. Require adjacent readable text and enlargement. Never count a box fallback as successful perimeter lettering. Review status, both fitted sizes, all visible text, negative openings and the unchanged rings separately. Tests use integer-aligned enclosing viewport guards with deliberate clipping controls. The production path requires no curved clip. Recheck all owners at their actual frozen revisions before any approval.
