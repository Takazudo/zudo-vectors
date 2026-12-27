import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "../contract/geometry.js";
import { strip, fixtures } from "./fixtures.js";
import { scene, raster, optics } from "./render.js";
import { layers, grammar, silhouette, compare, casesFor } from "./checks.js";

function probe(family, values = {}) {
  return resolve(...strip(family), { label: "", ...values });
}
const render = (r) => raster(scene(r, "light", "color"), 480);

test("ten separate geometries have open eyes and different masks", () => {
  const masks = new Map();
  for (const [s, c] of fixtures()) {
    const r = resolve(s, c, { label: "" });
    grammar(r);
    layers(r);
    const mask = silhouette(r);
    compare(mask, masks);
    masks.set(c.family, mask);
    assert.ok(optics(r, render(r)) > 0);
  }
  assert.equal(masks.size, 10);
  const altered = probe("fine-line");
  altered.palette.ink = "#123456";
  altered.nodes[0].strokeWidth = 3;
  assert.throws(() => compare(silhouette(altered), masks), /identical/);
});

test("opaque white in an opening, detached endpoint and clipped curve fail", () => {
  const r = probe("reverse");
  r.palette.white = "#ffffff";
  r.nodes.push({
    kind: "rect",
    x: 10,
    y: 18,
    width: 4,
    height: 4,
    rx: 0,
    fill: "white",
  });
  assert.throws(() => optics(r, render(r)), /Painted eye/);
  const line = probe("fine-line");
  line.anchors.end = [64, 20];
  assert.throws(() => optics(line, render(line)), /Detached/);
  line.nodes[0].d[5][1] = -80;
  assert.throws(() => render(line), /outside viewBox/);
});

test("pixel caps stay fixed and the center repeats at every length", () => {
  let left, right, tile;
  for (let tiles = 3; tiles <= 7; tiles++) {
    const r = probe("pixel", { tiles });
    grammar(r);
    const { pixels } = raster(scene(r, "light", "color"), 120);
    const section = (x, w) =>
      Buffer.concat(
        Array.from({ length: 40 }, (_, y) =>
          pixels.subarray(4 * (120 * y + x), 4 * (120 * y + x + w)),
        ),
      );
    left ??= section(0, 22);
    right ??= section(22 + 12 * tiles, 12);
    tile ??= section(22, 12);
    assert.deepEqual(r.anchors.end, [34 + tiles * 12, 20]);
    assert.deepEqual(section(0, 22), left);
    assert.deepEqual(section(22 + 12 * tiles, 12), right);
    for (let i = 0; i < tiles; i++)
      assert.deepEqual(section(22 + i * 12, 12), tile);
  }
  const r = probe("pixel");
  r.nodes[0].d[1][2] = 11;
  assert.throws(() => grammar(r), /diagonal/);
  r.nodes[0].d[1][2] = 12.5;
  assert.throws(() => grammar(r), /grid/);
});

test("matrix crosses script with extrema and exercises every option", () => {
  const rows = new Map(
    casesFor({
      label: { type: "text", max: 32 },
      tail: { type: "enum", values: ["a", "b", "c"] },
    }),
  );
  assert.equal(rows.get("max-long-ja").label.length, 32);
  assert.equal(rows.get("min-en").tail, "a");
  assert.equal(rows.get("tail-b").tail, "b");
  assert.equal(rows.get("default-empty").label, "");
});

test("transformed inner window is sampled across its area", () => {
  const r = probe("solid");
  r.matrix = [-1, 0, 0, 1, 120, 0];
  r.regions = {
    window: {
      kind: "inner",
      corners: [
        [94, 11],
        [22, 11],
        [22, 29],
        [94, 29],
      ],
    },
  };
  r.anchors = {};
  optics(r, render(r));
  r.nodes.push({ kind: "circle", cx: 34, cy: 14, r: 1, fill: "ink" });
  assert.throws(() => optics(r, render(r)), /Painted window/);
});

test("decorative metadata cannot substitute for visible layers or diagonal cuts", () => {
  const r = probe("duotone");
  r.nodes[0] = {
    kind: "rect",
    x: 20,
    y: 5,
    width: 4,
    height: 2,
    rx: 0,
    fill: "back",
  };
  assert.throws(() => layers(r), /Hidden/);
  const c = probe("copper");
  c.nodes[1].opacity = 0.001;
  assert.throws(() => layers(c), /Hidden/);
  const s = probe("solid");
  s.family = "chisel";
  s.nodes[0].d = [["M", 1, 1], ["L", 1, 4], ["L", 4, 4], ["L", 4, 1], ["Z"]];
  assert.throws(() => grammar(s), /Chisel/);
});

import { layout } from "./layout.js";
import { textLines, checkText, papers } from "./render.js";
import { visibility } from "./checks.js";

test("measured wraps retain literal graphemes, blank lines and punctuation", () => {
  const measure = (text) => ({
    x: -1,
    y: -8,
    width: [...text].length * 6,
    height: 10,
  });
  const run = (text) => layout({ text, fontSize: 12 }, [0, 0, 60, 50], measure);
  assert.equal(run("OK").scale, 1);
  assert.deepEqual(
    run("a\r\n\nb").lines.map((l) => l.text),
    ["a", "", "b"],
  );
  for (const text of [
    "か\u3099".repeat(48),
    "👩‍💻".repeat(18),
    "https://example.org/?v=<>&".repeat(3),
    "「夏祭り。」".repeat(16),
  ]) {
    const lines = run(text).lines.map((l) => l.text);
    assert(lines.length > 1);
    assert.equal(lines.join(""), text);
    for (const line of lines) assert(!/^[\u3099。‍💻」]|[「👩‍]$/u.test(line));
  }
  assert.throws(
    () =>
      layout({ text: "A\nB", fontSize: 10 }, [0, 0, 99, 99], (s) =>
        s === "B" ? null : measure(s),
      ),
    /Missing text span/,
  );
});

test("real font bounds, combined price and body limits, Pixel and isolated visibility", () => {
  const r = probe("pixel", { label: "OK" });
  const n = r.nodes.find((n) => n.kind === "text");
  for (const [length, fontSize, fontFamily] of [
    [96, 8, "serif"],
    [192, 32, "monospace"],
    [512, 64, "sans-serif"],
  ]) {
    for (const sample of ["Summer market ", "夏の特別販売"]) {
      const text = sample.repeat(length).slice(0, length);
      const node = { ...n, text, fontSize, fontFamily };
      const lines = textLines(node, r);
      assert(lines.length > 1 && lines.every((l) => l.scale <= 1));
      assert.equal(lines.map((l) => l.text).join(""), text);
      checkText({ ...r, nodes: [node] });
      render({ ...r, nodes: [node] });
    }
  }
  const hidden = { ...n, region: "second", text: "別", opacity: 0 };
  r.regions.second = { box: [30, 0, 60, 10] };
  r.nodes = [n, hidden];
  const image = raster(scene(r, "light", "color"), 160, papers.light);
  assert.deepEqual(visibility(r, "light", "color", image.pixels), ["second"]);
  r.regions.second = r.regions[n.region];
  assert.throws(() => checkText(r), /Overlapping/);
});

test("only text may tilt and Pixel keeps its matrix, grid and anchors", () => {
  const [s, c] = strip("pixel");
  const baseline = resolve(s, c);
  const text = c.nodes.find((n) => n.kind === "text");
  const values = ["bottom-left", "bottom-right", "top-left", "top-right"];
  s.parameters.position = { type: "enum", values, default: values[0] };
  text.tilt = { input: "position", cases: [45, -45, -45, 45] };
  for (const position of values) {
    const r = resolve(s, c, { position, label: "特別販売\nSALE" });
    assert.deepEqual(r.anchors, baseline.anchors);
    assert.deepEqual(r.matrix, baseline.matrix);
    grammar(r);
    checkText(r);
    const svg = scene(r, "dark", "mono");
    assert.equal(svg.split("rotate(").length, 3);
    raster(svg, 160);
  }
  text.tilt.cases[3] = 44;
  assert.throws(() => resolve(s, c), /Text tilt/);
  text.tilt.cases[3] = 45;
  c.nodes[0].tilt = 45;
  assert.throws(() => resolve(s, c), /Unexpected tilt/);
  delete c.nodes[0].tilt;
  const r = resolve(s, c);
  r.matrix = [1, 1, 0, 1, 0, 0];
  assert.throws(() => grammar(r), /Pixel transform/);
});

test("one visible label cannot stand in for a missing input", () => {
  const [s, c] = strip("fine-line");
  s.parameters.secondary = { ...s.parameters.label, default: "別" };
  s.parameters.enabled = { type: "boolean", default: false };
  c.nodes.push({
    ...c.nodes.at(-1),
    content: ["secondary"],
    when: { input: "enabled", equals: true },
  });
  assert.throws(() => resolve(s, c), /Missing text span secondary/);
  assert.equal(resolve(s, c, { secondary: "" }).values.secondary, "");
});

test("Noto Japanese lines avoid a leading middle dot", () => {
  const text = "夏・秋・冬・春".repeat(12);
  const node = {
    region: "label",
    fontSize: 36,
    fontFamily: "sans-serif",
    text,
  };
  const lines = textLines(node, {
    regions: { label: { box: [29, 59, 182, 135] } },
  });
  assert(lines.length > 1);
  assert.equal(lines.map((l) => l.text).join(""), text);
  assert(lines.every((l) => !l.text.startsWith("・")));
});
