import { quantize } from "./controls.js";
import assert from "node:assert/strict";
import test from "node:test";
import subjects from "../../contract/subjects.json" with { type: "json" };
import { resolve, families } from "./geometry.js";
import { inspect, checkAdmission } from "./validate.js";
import { casesFor, grammar } from "../review/checks.js";
import { strip } from "../review/fixtures.js";
import { scene, raster } from "../review/render.js";

const rect = (x, y, width, height) => ({
  kind: "rect",
  x,
  y,
  width,
  height,
  rx: 0,
  fill: "ink",
});
const bind = (input, scale = 1, offset = 0) => ({ input, scale, offset });
function sample(id) {
  const s = subjects.find((x) => x.id === id);
  const c = {
    id,
    family: "pixel",
    author: "Test",
    origin: "Regression probe",
    license: "MIT",
    palette: { ink: { input: "color" } },
    regions: {},
    anchors: { start: [0, 2], tip: [120, 2] },
    nodes: [],
  };
  return [s, c];
}
test("continuous Pixel inputs preserve fixed caps and tile counts at transitions", () => {
  const [s, c] = strip("pixel");
  s.parameters.tiles.type = "number";
  for (const tiles of [3, 3.49999, 3.5, 4.5, 6.49999, 6.5, 7]) {
    const r = resolve(s, c, { tiles, label: "" });
    grammar(r);
    const count = Math.round(tiles);
    assert.equal(r.values.tiles, tiles);
    assert.equal(r.anchors.end[0], 34 + 12 * count);
    assert.equal(r.regions.label.box[2], 12 * count - 4);
    const reference = resolve(...strip("pixel"), { tiles: count, label: "" });
    const render = (x) => raster(scene(x, "light", "color"), 120).pixels;
    assert.deepEqual(render(r), render(reference));
  }
});
test("all integer branches and their interacting bounds reach intake", () => {
  const [s, c] = sample("arrow-chevron");
  c.nodes = [
    rect(
      { input: "direction", cases: [0, 1, 2, 3] },
      bind("gap"),
      bind("count"),
      bind("thickness"),
    ),
  ];
  const run = () => inspect(new Map([["test", [s, "pixel"]]]), [["test", c]]);
  for (const thickness of [2.49, 2.5, 2.51]) {
    const r = resolve(s, c, { thickness });
    grammar(r);
    assert.equal(r.nodes[0].height, Math.round(thickness));
  }
  assert.deepEqual(
    [...casesFor(s.parameters)]
      .filter(([k]) => k.startsWith("count-"))
      .map(([, v]) => v.count),
    [1, 2, 3, 4, 5, 6],
  );
  const bad = { ...rect(121, 1, 2, 2), when: { input: "count", equals: 2 } };
  c.nodes.push(bad);
  assert.throws(run, /bounds/);
  bad.x = bind("gap", 1, 110);
  assert.throws(run, /bounds/);
  bad.x = { input: "count", cases: [1, 119, 1, 1, 1, 1] };
  assert.throws(run, /bounds/);
  bad.x = 0;
  delete bad.when;
  bad.when = { input: "thickness", atLeast: 3 };
  assert.equal(resolve(s, c, { thickness: 2.49 }).nodes.length, 1);
  assert.equal(resolve(s, c, { thickness: 2.5 }).nodes.length, 2);
  bad.x = 0.5;
  assert.throws(run, /Pixel grid/);
});
test("height controls change native size, anchors, text box and painted extent for each family", () => {
  for (const id of ["highlight-bar", "ribbon-flat"]) {
    const [s, c] = sample(id),
      p = s.parameters.height;
    const ribbon = id === "ribbon-flat";
    c.anchors = Object.fromEntries(
      s.connections.map(([k], i) => [k, [i * s.width, bind("height", 0.5)]]),
    );
    c.regions = {
      label: { kind: "text", box: [8, 2, s.width - 16, bind("height", 1, -4)] },
    };
    c.palette = {
      ink: { input: "bg" },
      text: { input: ribbon ? "textColor" : "fg" },
    };
    c.nodes = [
      rect(0, 0, s.width, bind("height")),
      {
        kind: "text",
        region: "label",
        content: ["text"],
        fontSize: ribbon ? bind("fontSize") : 10,
        fill: "text",
      },
    ];
    if (!ribbon) c.regions.label.box[0] = bind("borderRadius");
    for (const family of families)
      for (const height of [
        p.min,
        p.default,
        p.max,
        p.default + 1,
        p.default + 0.5,
        p.default + 0.49,
      ]) {
        c.family = family;
        const r = resolve(s, c, { height, text: "" });
        const h = family === "pixel" ? Math.round(height) : height;
        assert.deepEqual(r.viewBox, [0, 0, s.width, h]);
        assert.equal(r.aspect, s.width / h);
        assert.equal(r.regions.label.box[3], h - 4);
        assert.equal(
          Object.values(r.anchors)[0][1],
          family === "pixel" ? Math.round(h / 2) : h / 2,
        );
        if (family === "pixel") grammar(r);
        const image = raster(scene(r, "light", "color"), r.width);
        assert.ok(Math.abs(image.height - h) <= 0.5);
        assert.ok(image.pixels.at(-1) > 0);
        if (height === p.default + 0.49)
          for (const w of [64, 160, 480, 960]) {
            const resized = raster(scene(r, "light", "color"), w);
            assert.equal(resized.width, w);
            assert.ok(Math.abs(resized.height - w / r.aspect) <= 1);
          }
      }
    // A rounded-up raster must not hide paint beyond the logical bottom.
    c.family = "solid";
    c.nodes[0].stroke = "ink";
    c.nodes[0].strokeWidth = 0.6;
    c.nodes[0].x = 1;
    c.nodes[0].width = s.width - 2;
    c.nodes[0].y = 1;
    c.nodes[0].height = bind("height", 1, -1);
    const overflow = resolve(s, c, { height: p.default + 0.51, text: "" });
    assert.throws(
      () => raster(scene(overflow, "light", "color"), s.width),
      /Paint outside/,
    );
    c.nodes[0].height = p.max;
    assert.throws(() => resolve(s, c, { height: p.min }), /bounds/);
  }
});
test("receipts reject stale source, raw bytes and checker revision", () => {
  const binding = {
    source: "source",
    tree: "tree",
    checker: "checker",
    blobs: { path: "raw" },
  };
  const receipts = [["path", "digest"]];
  for (const key of Object.keys(binding))
    assert.throws(
      () =>
        checkAdmission(
          { binding, receipts },
          { ...binding, [key]: "changed" },
          receipts,
        ),
      /Stale/,
    );
  assert.throws(() => checkAdmission(receipts, binding, receipts), /Stale/);
});

test("hundredth grid compares ties and both immediate neighbours before rounding", () => {
  for (const [k, min, max] of [
    ["curvature", -100, 100],
    ["depth", 5, 45],
  ]) {
    for (let i = min; i < max; i++) {
      const midpoint = (i + 0.5) / 100;
      const bits = new Float64Array([midpoint]);
      const adjacent = new BigUint64Array(bits.buffer);
      const sign = midpoint > 0 ? 1n : -1n;
      assert.equal(quantize(k, midpoint), (i + 1) / 100);
      adjacent[0] -= sign;
      assert.equal(quantize(k, bits[0]), i / 100);
      adjacent[0] += 2n * sign;
      assert.equal(quantize(k, bits[0]), (i + 1) / 100);
    }
  }
  const [s, c] = sample("arrow-curved");
  c.anchors = { start: [1, 1], tip: [120, 1] };
  c.nodes = [
    rect({ input: "direction", cases: [1, 2, 3, 4] }, 1, 10, bind("thickness")),
    { ...rect(30, 1, 10, 10), when: { input: "curvature", atLeast: 0.15 } },
  ];
  for (const value of [0.144999, 0.145, 0.145001]) {
    const result = resolve(s, c, { curvature: value });
    assert.equal(result.nodes.length, value < 0.145 ? 1 : 2);
  }
  assert.throws(() => resolve(s, c, { curvature: 1.001 }));
});

test("painted bounds include conditional geometry at current 2 and total 7", () => {
  const [s, c] = sample("step-fraction-badge");
  c.family = "solid";
  c.anchors = { center: [48, 20] };
  c.palette = { ink: { input: "bg" }, edge: { input: "textColor" } };
  const x = { input: "total", cases: Array(99).fill(85) };
  x.cases[6] = 93;
  const branch = {
    ...rect(x, 10, 2, 2),
    stroke: "edge",
    strokeWidth: 4,
    when: { input: "current", equals: 2 },
  };
  c.nodes = [rect(4, 4, 20, 20), branch];
  const run = (callback) =>
    inspect(new Map([["test", [s, c.family]]]), [["test", c]], callback);
  const cases = [...casesFor(s.parameters)];
  assert.equal(cases.length, 204);
  for (const [, v] of cases)
    raster(scene(resolve(s, c, v), "light", "color"), 96);
  assert.throws(
    () =>
      raster(
        scene(resolve(s, c, { current: 2, total: 7 }), "light", "color"),
        96,
      ),
    /Paint outside/,
  );
  assert.throws(() => run(), /Paint outside viewBox.*"current":2,"total":7/);
  x.cases[6] = 92;
  let visits = 0;
  run(() => visits++);
  assert.equal(visits, 9900);
  c.transform = [1, 0, 0, 1, 1, 0];
  assert.throws(() => run(), /Paint outside/);
  c.transform = [1, 0, 0, 1, 0, 0];
  c.nodes[1] = {
    kind: "path",
    d: [
      ["M", 70, 10],
      ["H", x],
    ],
    stroke: "edge",
    strokeWidth: 10,
    linecap: "square",
    when: branch.when,
  };
  assert.throws(() => run(), /Paint outside/);
  c.nodes[1].linecap = "butt";
  run();
});

test("Pixel free anchors and region boxes stay integral before placement", () => {
  const [s, c] = strip("pixel");
  c.anchors.end = [45.5, 25];
  assert.throws(() => resolve(s, c), /Pixel anchor grid end/);
  c.anchors.end = [45, 25];
  c.regions.label.box = resolve(s, c).regions.label.box;
  for (const k of ["eye", "label"]) {
    for (let i = 0; i < 4; i++) {
      c.regions[k].box[i] += 0.5;
      assert.throws(() => resolve(s, c), /Pixel region grid/);
      c.regions[k].box[i] -= 0.5;
    }
  }
  const width = c.regions.label.box[2];
  c.regions.label.box[2] = {
    input: "tiles",
    cases: [width, 42.5, width, width, width],
  };
  assert.throws(() => resolve(s, c, { tiles: 4 }), /Pixel region grid label/);
  c.regions.label.box[2] = width;
  s.connections.push(["fixed", 33, 33]);
  c.anchors.fixed = [39.6, 13.2];
  const r = resolve(s, c, {}, [1, 0, 0, 1, 0.5, 0.5]);
  assert.deepEqual(r.anchors.fixed, [40.1, 13.7]);
  assert.deepEqual(r.anchors.end, [45.5, 25.5]);
  grammar(r);
  c.anchors.fixed = [40, 13];
  assert.throws(() => resolve(s, c), /Fixed anchor/);
});
