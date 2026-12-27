import assert from "node:assert/strict";
import test from "node:test";
import { assertCellMatch } from "./source.js";

function example(zero) {
  return {
    id: "probe",
    label: "-0.0",
    nodes: [
      {
        kind: "path",
        d: [
          ["M", zero, 7],
          ["L", 4, 5],
        ],
      },
    ],
    anchors: { start: [zero, 7] },
  };
}

test("package and staged cells may differ only by the sign of zero", () => {
  const staged = example(JSON.parse("-0.0"));
  const packaged = JSON.parse(JSON.stringify(staged));
  assertCellMatch(packaged, staged);
  assertCellMatch(staged, packaged);
  assert.deepEqual(staged, example(-0));
  assert.deepEqual(packaged, example(0));
});

test("a signed zero never masks other changes to a cell", () => {
  const staged = example(-0);
  for (const change of [
    (c) => (c.nodes[0].d[0][1] = Number.MIN_VALUE),
    (c) => (c.nodes[0].d[1][2] = 5.000000000000001),
    (c) => (c.anchors.start[0] = "0"),
    (c) => (c.anchors.start[0] = null),
    (c) => (c.anchors.start[0] = false),
    (c) => (c.label = "0.0"),
    (c) => c.nodes[0].d.reverse(),
    (c) => (c.nodes = { ...c.nodes }),
    (c) => delete c.nodes[0].kind,
    (c) => (c.extra = undefined),
    (c) => delete c.anchors.start[0],
    (c) => c.anchors.start.push(0),
    (c) => (c.nodes[0] = { d: c.nodes[0].d, kind: "path" }),
  ]) {
    const packaged = example(0);
    change(packaged);
    assert.throws(
      () => assertCellMatch(packaged, staged),
      assert.AssertionError,
      String(change),
    );
  }
});
