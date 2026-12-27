import test from "node:test";
import assert from "node:assert/strict";
import { repeatFixture } from "./repeat-fixture.js";
import { inspect } from "./validate.js";
import { resolve } from "./geometry.js";
import { grammar } from "../review/checks.js";
import { scene, raster, optics } from "../review/render.js";

function inspectOne({ subject, cell }, visit, proof) {
  return inspect(
    new Map([["probe", [subject, cell.family]]]),
    [["probe", cell]],
    visit,
    proof,
  );
}
test("repeat proof checks all factors and ordinary expanded output", () => {
  const leaf = repeatFixture();
  let visits = 0,
    report;
  inspectOne(
    leaf,
    (r) => {
      grammar(r);
      visits++;
      assert(r.nodes.every((n) => !Object.hasOwn(n, "repeat")));
    },
    (path, p) => (report = p),
  );
  assert.equal(visits, 1516);
  assert.deepEqual(report, {
    envelopes: 492,
    patterns: 1024,
    preflight: 1516,
    equivalent: 503808,
    minNodes: 16,
    maxNodes: 536,
  });
  const { subject, cell } = leaf;
  const r = resolve(subject, cell);
  assert.equal(r.nodes.length, 92);
  assert.deepEqual(r.nodes[4], {
    kind: "rect",
    fill: "ink",
    x: 46,
    y: 14,
    width: 8,
    height: 3,
    rx: 0,
  });
  optics(r, raster(scene(r, "light", "color"), 480));
  const edit = resolve(
    subject,
    cell,
    { dashLength: 1.5, gapLength: 1.49, thickness: 3.5 },
    [1, 0, 0, 1, 0.5, 2],
  );
  assert.equal(edit.values.dashLength, 1.5);
  assert.equal(edit.effective.gapLength, 1);
  assert.equal(edit.nodes[4].width, 2);
  assert.equal(edit.nodes[4].height, 4);
  assert.deepEqual(edit.anchors["inner-corners"], [52.5, 54]);
});
test("repeat grammar, dependency and geometry failures are closed", () => {
  const dash = { input: "dashLength" };
  for (const mutate of [
    (c) => (c.family = "solid"),
    (c, s) => (c.id = s.id = "frame-other"),
    (c, s) => (s.parameters.gapLength.max = 33),
    (c, s) => (s.parameters.radius.type = "integer"),
    (c, s) => (s.width = 401),
    (c, s) => (s.connections = []),
    (c) => (c.transform = [1, 0, 0, 1, 1, 0]),
    (c) => (c.transform = [1, 0, 0, 1, { ...dash, scale: 0 }, 0]),
    (c) => (c.anchors["inner-corners"][0] = dash),
    (c) => (c.regions.window.box[2] = dash),
    (c) => (c.palette.ink = dash),
    (c) => (c.nodes[0].d[1][1] = { ...dash, scale: 0, offset: 42 }),
    (c) => (c.nodes[0].d[1][1] = 41.5),
    (c) => (c.nodes[0].d[1][1] = 43),
    (c) => (c.nodes[0].d[1][1] = 41),
    (c) => (c.nodes[0].d[1][1] = 14),
    (c) => (c.nodes[1] = structuredClone(c.nodes[0])),
    (c) =>
      c.nodes[0].d.push(["M", 32, 30], ["H", 34], ["V", 32], ["H", 32], ["Z"]),
    (c) => c.nodes.pop(),
    (c) => c.nodes.push(c.nodes[4]),
    (c) => (c.nodes[0].repeat = c.nodes[4].repeat),
    ...[
      { x: 42.5 },
      { width: 95 },
      { height: dash },
      { width: dash },
      { y: 14.5 },
      { rx: 1 },
      { stroke: "ink", strokeWidth: 1 },
      { opacity: 1 },
      { when: { input: "gapLength", equals: 4 } },
      { repeat: null },
    ].map((p) => (c) => Object.assign(c.nodes[4], p)),
    ...[
      { axis: "z" },
      { gap: dash },
      { length: 8 },
      { length: { ...dash, scale: 1 } },
      { gap: null },
      { count: 2 },
      { repeat: {} },
    ].map((p) => (c) => Object.assign(c.nodes[4].repeat, p)),
    (c) => delete c.nodes[4].repeat.gap,
  ]) {
    const { subject, cell } = repeatFixture();
    mutate(cell, subject);
    assert.throws(() => resolve(subject, cell), undefined, String(mutate));
  }
  const { subject, cell } = repeatFixture();
  for (const v of [0, 33, NaN, "8", null])
    assert.throws(() => resolve(subject, cell, { dashLength: v }));
  cell.nodes.push(...Array(3561).fill(cell.nodes[0]));
  assert.throws(
    () => resolve(subject, cell, { dashLength: 1, gapLength: 1 }),
    /Expanded node count/,
  );
  cell.nodes = Array(4097).fill(cell.nodes[0]);
  assert.throws(() => resolve(subject, cell), /Node count/);
});
test("an interior-only corner failure cannot escape preflight", () => {
  const leaf = repeatFixture();
  const cases = Array(41).fill(42);
  cases[19] = 43;
  leaf.cell.nodes[0].d[1][1] = { input: "radius", cases };
  resolve(leaf.subject, leaf.cell);
  assert.throws(() => inspectOne(leaf), /containment/);
});

test("legacy Pixel frames keep the full enumeration path", () => {
  const leaf = repeatFixture();
  // A tiny independent domain makes it cheap to count every callback.
  for (const k of ["thickness", "radius", "dashLength", "gapLength"]) {
    leaf.subject.parameters[k] = { type: "number", min: 1, default: 1, max: 2 };
  }
  leaf.cell.nodes = [
    {
      kind: "rect",
      fill: "ink",
      rx: 0,
      x: { input: "dashLength" },
      y: { input: "gapLength" },
      width: { input: "thickness" },
      height: { input: "radius" },
    },
  ];
  let visits = 0;
  inspectOne(
    leaf,
    () => visits++,
    () => assert.fail("legacy proof"),
  );
  assert.equal(visits, 16);
});
