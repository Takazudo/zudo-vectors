import test from "node:test";
import assert from "node:assert/strict";
import { resolve, families } from "./geometry.js";
import { arcFixture, arcLeaf } from "./arc-fixture.js";
import { reviewLettering } from "../review/lettering/node.js";
import { environment, verify } from "../review/lettering/clearance.js";
import { validatePlan, checksum, key } from "../review/lettering/replay.js";
import { visibility } from "../review/checks.js";
import { checkText, scene, raster, papers } from "../review/render.js";
import { prepareSVG } from "../package/lettering.js";
import { toSVG, toTSX } from "../package/svg.js";
import { gridCheck } from "./grid.js";

const jp = "夏の特別販売".repeat(16);
const drawing = (values = {}, family = "rounded") =>
  resolve(...arcFixture(family), values);
const plan = (text, innerText = "") =>
  reviewLettering(drawing({ text, innerText }));
test("Closed region geometry, exact bindings and external placement", () => {
  for (const patch of [
    { inner: 0 },
    { inner: 62 },
    { outer: 81 },
    { start: 360 },
    { sweep: 0 },
    { sweep: 361 },
    { sweep: NaN },
    { center: [80, 79] },
    { direction: "clockwise" },
    { padding: 9 },
    { padding: -1 },
    { tracks: 0 },
    { tracks: 1.5 },
    { tracks: 4 },
    { tracks: { input: "fontSize" } },
    { ignore: "ring" },
  ]) {
    const [s, c] = arcFixture();
    Object.assign(c.regions.text.arc, patch);
    assert.throws(() => resolve(s, c));
  }
  for (const mutate of [
    (s, c) => (c.regions.innerText.arc = c.regions.text.arc),
    (s, c) => (c.anchors.center = [79, 80]),
    (s, c) => (c.nodes.at(-2).tilt = 45),
    (s, c) => (c.nodes.at(-1).content = ["text"]),
    (s, c) => (c.nodes.at(-1).fontSize.scale = 2),
    (s, c) => (c.transform = [1, 0, 0, 2, 0, 0]),
    (s, c) => (c.transform = [0, 0, 0, 0, 0, 0]),
    (s, c) => (c.id = s.id = "frame-dashed"),
    (s) => (s.parameters.text.max = 97),
  ]) {
    const pair = arcFixture();
    mutate(...pair);
    assert.throws(() => resolve(...pair));
  }
  const r = resolve(...arcFixture(), {}, [2, 0, 0, 3, 7, 9]);
  assert.deepEqual(r.regions.text.placedArc, {
    origin: [167, 249],
    xAxis: [2, 0],
    yAxis: [0, 3],
  });
  for (const key of ["text", "innerText"]) {
    assert.throws(() => drawing({ [key]: jp + "a" }), /Invalid text/);
    assert.throws(() => drawing({ [key]: "\ud800" }), /Invalid text/);
  }
});
test("CFF, kerning, ligatures, marks and source ranges of both fields", () => {
  const p = plan("AV", "office");
  assert.deepEqual(
    p.text.placements.map((g) => [g.gid, ...g.advance]),
    [
      [34, 593, 0],
      [55, 575, 0],
    ],
  );
  assert.deepEqual(
    p.innerText.placements.map((g) => [g.gid, g.from, g.to]),
    [
      [80, 0, 1],
      [58977, 1, 4],
      [68, 4, 5],
      [70, 5, 6],
    ],
  );
  assert(p.outlines[80].some(([op]) => op === 2));
  assert(Object.isFrozen(p.outlines[80][0]));
  assert.deepEqual(
    plan("か\u3099e\u0301𠮷").text.placements.map((g) => [g.gid, g.from, g.to]),
    [
      [1471, 0, 2],
      [167, 2, 4],
      [59625, 4, 6],
    ],
  );
  const [base, mark] = plan("ㄓ\u0301\nHi").text.placements;
  assert.deepEqual(mark.offset, [-360, 600]);
  assert.deepEqual(mark.matrix.slice(0, 4), base.matrix.slice(0, 4));
  assert.equal(mark.from, base.from);
  assert.equal(mark.to, base.to);
  for (const [text, reason] of [
    ["x\u0301", "unpositioned-mark"],
    ["\u0301", "orphan-mark"],
    ["👋", "missing-glyph"],
    ["a\u200d", "unsupported-sequence"],
    ["\t", "unsupported-tab"],
  ]) {
    const p = plan("ok", text);
    assert.equal(p.mode, "unrenderable");
    assert.equal(p.reason, reason);
    assert.equal(p.field, "innerText");
  }
});
test("Wrapping across all stamp families, raw spaces and explicit blank lines", () => {
  for (const family of families) {
    const r = drawing(
      { text: jp, innerText: "officeAV".repeat(12), fontSize: 48 },
      family,
    );
    if (family === "pixel") gridCheck(r);
    const p = checkText(r);
    assert.equal(p.mode, "tracks");
    assert.equal(p.text.rows.length, 3);
    assert.equal(p.text.placements.at(-1).to, 96);
    assert.equal(p.innerText.placements.at(-1).to, 96);
    assert(p.text.fittedSize < 8);
    assert.equal(r.values.text, jp);
  }
  const blank = plan(" A\r\n\r\nB ", "");
  assert.deepEqual(blank.text.breaks, [
    [2, 4],
    [4, 6],
  ]);
  assert.deepEqual(blank.text.rows, [
    [0, 2],
    [4, 4],
    [6, 8],
  ]);
  assert.equal(blank.innerText.mode, "empty");
  assert.equal(plan("").mode, "empty");
  const over = drawing({ text: "a\nb\nc\nd" });
  assert.equal(reviewLettering(over).text.reason, "hard-breaks");
  assert.throws(() => checkText(over), /Perimeter/);
  assert.equal(plan("\n".repeat(96)).reason, "too-many-lines");
});
test("Direction, angular seam, fallback and obstruction", () => {
  for (const direction of ["cw", "ccw"])
    for (const sweep of [90, 360]) {
      const [s, c] = arcFixture();
      const sign = direction === "cw" ? 1 : -1;
      Object.assign(c.regions.text.arc, {
        direction,
        start: 360 / 2 + sign * (180 - sweep / 2),
        sweep,
      });
      const p = checkText(resolve(s, c, { text: "Hi" }));
      assert.equal(p.mode, "arc");
      assert(sign * p.text.placements[0].matrix[1] > 0);
    }
  const [s, c] = arcFixture();
  c.regions.text.arc.sweep = 0.001;
  assert.equal(reviewLettering(resolve(s, c)).text.reason, "no-sector-fit");
  c.nodes.unshift({ kind: "circle", cx: 80, cy: 80, r: 77, fill: "ink" });
  assert.equal(reviewLettering(resolve(s, c)).reason, "no-clearance");
  const wash = drawing({}, "duotone");
  assert.equal(checkText(wash).mode, "arc");
  wash.nodes[0].opacity = 0.8;
  assert.equal(reviewLettering(wash).mode, "unrenderable");
});
test("Filled containment, holes, conservative stroke and disjoint marks", () => {
  const box = [0, 0, 160, 160];
  const square = [[0, 0, 0], [1, 2, 0], [1, 2, 2], [1, 0, 2], [3]];
  const place = (x = 80, from = 0) => ({
    gid: 1,
    from,
    matrix: [1, 0, 0, 1, x, 80],
  });
  const clip = (nodes, placements = [place()], stroke = 0, prior = []) =>
    verify(
      placements,
      { 1: square },
      box,
      null,
      stroke,
      environment({ nodes, regions: {} }),
      prior,
    );
  const outer = [["M", 50, 50], ["H", 110], ["V", 110], ["H", 50], ["Z"]];
  const hole = [["M", 65, 65], ["H", 95], ["V", 95], ["H", 65], ["Z"]];
  const obstacle = { kind: "path", d: outer, fill: "ink" };
  assert.equal(clip([obstacle]), null);
  assert(clip([{ ...obstacle, d: [...outer, ...hole], fillRule: "evenodd" }]));
  const edge = {
    kind: "path",
    d: [
      ["M", 85, 60],
      ["Q", 85, 80, 85, 100],
    ],
    stroke: "ink",
    strokeWidth: 1,
  };
  assert(clip([edge]));
  assert.equal(clip([edge], undefined, 2), null);
  assert(clip([], [place(), place(81)]));
  assert.equal(clip([], [place(), place(81, 1)]), null);
  assert.equal(clip([], undefined, 0, clip([])), null);
});
test("Prepared bytes, closed numeric replay, stale keys and cancellation", async () => {
  const leaf = arcLeaf("rounded");
  const r = drawing();
  assert.equal(leaf.lettering, reviewLettering(r));
  assert.equal(
    toSVG(leaf),
    scene(r, "light", "color").replace(
      "<svg ",
      '<svg aria-hidden="true" focusable="false" ',
    ),
  );
  for (const mutate of [
    (p) => (p.text.placements[0].matrix[0] = NaN),
    (p) => (p.text.placements[0].matrix[5] += 1),
    (p) => (p.outlines[p.text.placements[0].gid][0][0] = "path"),
    (p) => (p.text.placements[0].gid = 0),
    (p) => (p.text.rows = []),
  ]) {
    const p = structuredClone(leaf.lettering);
    mutate(p);
    assert.throws(() => validatePlan(r, p));
  }
  const opts = { parameters: { text: "<&>{} / 夏。", innerText: "office" } };
  const stale = structuredClone(r);
  stale.regions.text.arc.padding = 2;
  assert.throws(() => validatePlan(stale, leaf.lettering));
  const result = await prepareSVG(leaf, opts);
  assert(result.svg && !/<text|clipPath|<script/.test(result.svg));
  assert.equal(result.jsx, toTSX({ ...leaf, lettering: result.plan }, opts));
  const failed = await prepareSVG(leaf, { parameters: { text: "👋" } });
  assert.equal(failed.svg, undefined);
  await assert.rejects(prepareSVG(leaf, opts, AbortSignal.abort()), {
    name: "AbortError",
  });
});

test("Only opaque stamp text passes, and both fields must leave visible ink", async () => {
  const opts = { text: "Sale", innerText: "夏" };
  let comparisons = 0;
  for (const family of ["rounded", "pixel"])
    for (const field of ["text", "innerText"]) {
      const leaf = structuredClone(arcLeaf(family));
      const { subject, cell } = leaf;
      const label = cell.nodes.find((n) => n.region === field);
      for (const bad of [
        0,
        0.001,
        0.25,
        0.999,
        1.1,
        { input: "fontSize", scale: 0.01 },
      ]) {
        label.opacity = bad;
        assert.throws(() => resolve(subject, cell, opts), /Arc label opacity/);
        await assert.rejects(
          prepareSVG(leaf, { parameters: opts }),
          /Arc label opacity/,
        );
      }
      label.opacity = 1;
      const r = resolve(subject, cell, opts);
      const omitted = r.nodes.find((n) => n.region === field);
      for (const theme of Object.keys(papers))
        for (const mode of ["color", "mono"]) {
          const draw = (omit) =>
            raster(scene(r, theme, mode, omit), 160, papers[theme], false)
              .pixels;
          const all = draw(),
            without = draw(omitted);
          assert(!all.equals(without));
          assert.deepEqual(visibility(r, theme, mode, all), []);
          assert.throws(
            () => visibility(r, theme, mode, without),
            new RegExp("Insufficient visible stamp ink: " + field),
          );
          comparisons++;
        }
      delete cell.regions.text.arc;
      label.opacity = 0.001;
      assert.equal(
        resolve(subject, cell, opts).nodes.find((n) => n.region === field)
          .opacity,
        0.001,
      );
    }
  assert.equal(comparisons, 16);
  assert.equal(drawing({}, "duotone").nodes[0].opacity, 0.2);
});

test("Repeated zero-advance marks at the same origin fail without erasing input", async () => {
  const raw = "ㄓ\u0301\u0301";
  for (const field of ["text", "innerText"]) {
    const leaf = arcLeaf("rounded");
    const parameters = { [field]: raw };
    const r = drawing(parameters);
    assert.equal(r.values[field], raw);
    const { plan, svg, jsx } = await prepareSVG(leaf, { parameters });
    assert.equal(plan.mode, "unrenderable");
    assert.equal(plan.field, field);
    assert.equal(plan.index, 0);
    assert.equal(plan.codePoint, 0x301);
    assert.equal(plan.reason, "coincident-mark");
    assert.equal(svg, undefined);
    assert.equal(jsx, undefined);
    assert.throws(() => checkText(r), /coincident-mark/);

    // Reconstruct the stale plan accepted before this guard. A checksum on
    // identical bytes cannot establish that both acute marks are visible.
    const older = structuredClone(
      reviewLettering(drawing({ [field]: "ㄓ\u0301" })),
    );
    older.key = key(r);
    const label = older[field];
    for (const g of label.placements) g.to = raw.length;
    label.placements.push(structuredClone(label.placements.at(-1)));
    label.rows[0][1] = raw.length;
    older.checksum = checksum(older);
    assert.throws(() => validatePlan(r, older), /coincident-mark/);
    for (const value of [
      "ㄓ\u0301",
      "ㄓ\u0301ㄓ\u0301",
      "ㄓ\u0301\u0300",
      "か\u3099e\u0301",
      "Café office",
    ]) {
      const valid = await prepareSVG(leaf, { parameters: { [field]: value } });
      assert(valid.svg && valid.jsx);
      assert.equal(valid.plan[field].placements.at(-1).to, value.length);
    }
  }
});
