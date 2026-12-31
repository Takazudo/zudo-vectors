import test from "node:test";
import assert from "node:assert/strict";
import { families, resolve, escapeXML } from "./geometry.js";
import { inputs, functionalIds } from "./inputs.js";
import { metadata, plan, expected, inspect, status } from "./validate.js";

const title = { en: "Test", ja: "試験" };
const words = { en: ["Test"], ja: ["試験"] };
function subject(id, width, height, connections) {
  return metadata({
    id,
    width,
    height,
    category: "test",
    connections,
    name: title,
    description: title,
    aliases: words,
    uses: words,
    features: words,
    parameters: inputs(id, width, height),
  });
}
function fixture(s, anchors, palette, nodes, regions = {}) {
  return {
    id: s.id,
    family: "solid",
    author: "Contract tests",
    origin: "Synthetic schema fixture",
    license: "MIT",
    anchors,
    palette,
    nodes,
    regions,
  };
}
const bind = (input) => ({ input });
const tag = subject("label-price-tag", 160, 56, [["hole"]]);
const price = fixture(
  tag,
  { hole: [9, 28] },
  { paper: bind("bg"), ink: bind("textColor") },
  [
    {
      kind: "path",
      fill: "paper",
      fillRule: "evenodd",
      d: [
        ["M", 0, 28],
        ["L", 16, 0],
        ["H", 160],
        ["V", 56],
        ["H", 16],
        ["Z"],
        ["M", 6, 28],
        ["A", 3, 3, 0, 1, 0, 12, 28],
        ["A", 3, 3, 0, 1, 0, 6, 28],
        ["Z"],
      ],
    },
    {
      kind: "text",
      content: ["currency", "price"],
      fontSize: bind("fontSize"),
      region: "amount",
      fill: "ink",
    },
    {
      kind: "path",
      d: [
        ["M", 20, 28],
        ["H", 148],
      ],
      stroke: "ink",
      strokeWidth: 2,
      when: { input: "strikethrough", equals: true },
    },
  ],
  {
    amount: { kind: "text", box: [20, 4, 128, 48] },
    cut: { kind: "negative", box: [7, 26, 4, 4] },
  },
);
test("price tag preserves natural bounds, open hole, escaped text and typed controls", () => {
  const result = resolve(tag, price, {
    price: "<\"&'>",
    currency: "$",
    strikethrough: true,
    bg: "#abcdef",
  });
  assert.deepEqual(result.viewBox, [0, 0, 160, 56]);
  assert.deepEqual(result.anchors.hole, [9, 28]);
  assert.equal(result.palette.paper, "#abcdef");
  assert.equal(result.nodes.length, 3);
  assert.equal(escapeXML(result.nodes[1].text), "$&lt;&quot;&amp;&apos;&gt;");
  assert.equal(resolve(tag, price).nodes.length, 2);
  assert.equal(
    inspect(new Map([["tag", [tag, "solid"]]]), [["tag", price]]).length,
    1,
  );
});
test("closed records, bounds and paint safety", () => {
  for (const bad of [
    { price: 3 },
    { price: "x".repeat(97) },
    { price: "\u0000" },
    { strikethrough: 1 },
    { currency: null },
    { fontSize: 7 },
    { fontSize: 49 },
    { fontSize: NaN },
    { fontSize: Infinity },
    { bg: "url(#x)" },
    { bg: "red" },
    { x: 1 },
    JSON.parse('{"__proto__":1}'),
  ])
    assert.throws(() => resolve(tag, price, bad));
  for (const mutation of [
    { kind: "script" },
    { onload: "x" },
    { d: "M0 0" },
    { fill: "url(#x)" },
    { opacity: true },
    {
      d: [
        ["M", 0, 0],
        ["A", 1, 1, 0, 2, 0, 5, 5],
      ],
    },
    {
      d: [
        ["M", 1, 1],
        ["H", 161],
      ],
    },
    { opacity: { eval: "alert()" } },
  ])
    assert.throws(() =>
      resolve(tag, {
        ...price,
        nodes: [{ ...price.nodes[0], ...mutation }, ...price.nodes.slice(1)],
      }),
    );
  for (const bad of [
    { author: " " },
    { origin: "" },
    { license: "ISC" },
    { anchors: { hole: [15, 28] } },
    { regions: { amount: price.regions.amount } },
    { transform: [0, 0, 0, 0, 0, 0] },
  ])
    assert.throws(() => resolve(tag, { ...price, ...bad }));
  assert.throws(() => metadata({ ...tag, parameters: {} }));
  assert.throws(() => metadata({ ...tag, name: { ja: "試験" } }));
  assert.throws(() => inputs(tag.id, 24, 24));
});
test("five independent balloon profiles with mobile tail in each tone", () => {
  const s = subject("fukidashi", 300, 200, [["tail"]]);
  const x = { input: "tailPosition", cases: [40, 260, 40, 260] },
    y = { input: "tailPosition", cases: [200, 200, 0, 0] };
  const bubble = fixture(
    s,
    { tail: [x, y] },
    {
      body: bind("bgColor"),
      line: bind("borderColor"),
      ink: bind("textColor"),
    },
    [
      {
        kind: "rect",
        x: 0,
        y: 20,
        width: 300,
        height: 160,
        rx: { input: "style", cases: [24, 0, 48, 8, 80] },
        fill: "body",
        stroke: "line",
        strokeWidth: bind("borderWidth"),
      },
      {
        kind: "path",
        fill: "body",
        d: [["M", 120, 100], ["L", x, y], ["L", 180, 100], ["Z"]],
      },
      {
        kind: "text",
        content: ["text"],
        fontSize: bind("fontSize"),
        region: "body",
        fill: "ink",
      },
    ],
    { body: { kind: "text", box: [60, 60, 180, 80] } },
  );
  for (const family of families) {
    const radii = new Set();
    for (const style of s.parameters.style.values) {
      const out = resolve(
        s,
        { ...bubble, family },
        { style, tailPosition: "top-right" },
      );
      radii.add(out.nodes[0].rx);
      assert.deepEqual(out.anchors.tail, [260, 0]);
    }
    assert.equal(radii.size, 5);
  }
});
test("curved arrow tip follows direction then external placement", () => {
  const s = subject("arrow-curved", 200, 160, [["start"], ["tip"]]);
  const arrow = fixture(
    s,
    { start: [20, 80], tip: [180, 80] },
    { ink: bind("color") },
    [
      {
        kind: "path",
        stroke: "ink",
        strokeWidth: bind("thickness"),
        d: [
          ["M", 20, 80],
          ["Q", 100, { input: "curvature", scale: 60, offset: 80 }, 180, 80],
        ],
      },
    ],
  );
  arrow.transform = [
    [1, 0, -1, 0],
    [0, 0.75, 0, -0.75],
    [0, -1, 0, 1],
    [1, 0, -1, 0],
    [0, 180, 200, 20],
    [0, 5, 160, 155],
  ].map((cases) => ({ input: "direction", cases }));
  const out = resolve(
    s,
    arrow,
    { direction: "left", curvature: -1 },
    [2, 0, 0, 2, 10, 30],
  );
  assert.deepEqual(out.anchors.tip, [50, 190]);
  assert.deepEqual(out.anchors.start, [370, 190]);
  assert.equal(out.nodes[0].d[1][2], 20);
});
test("frame exposes transformed content corners separately", () => {
  const s = subject("frame-rounded", 400, 300, [["inner-corners"]]);
  const frame = fixture(
    s,
    { "inner-corners": [20, 20] },
    { edge: bind("color") },
    [
      {
        kind: "rect",
        x: 8,
        y: 8,
        width: 384,
        height: 284,
        rx: bind("radius"),
        stroke: "edge",
        strokeWidth: bind("thickness"),
      },
    ],
    { window: { kind: "inner", box: [20, 20, 360, 260] } },
  );
  assert.deepEqual(
    resolve(s, frame, {}, [1, 0, 0, 1, 7, 8]).regions.window.corners,
    [
      [27, 28],
      [387, 28],
      [387, 288],
      [27, 288],
    ],
  );
  assert.throws(() => resolve(s, { ...frame, regions: {} }));
});
test("assignment partition and full set are independent of submitted cells", () => {
  const subjects = Array.from({ length: 500 }, (_, i) =>
    subject("test-" + i, 100, 120, [["stem", 10, 20]]),
  );
  assert.throws(() => plan(subjects), /Fixed plan/);
  assert.throws(() => plan(subjects.slice(1)));
  for (const id of ["V000", "V101", "V1", ""])
    assert.throws(() => expected(subjects, id));
  const all = expected(subjects);
  const paths = Array.from({ length: 100 }, (_, i) => [
    ...expected(subjects, "V" + String(i + 1).padStart(3, "0")).keys(),
  ]).flat();
  assert.equal(paths.length, 5000);
  assert.deepEqual(new Set(paths), new Set(all.keys()));
  const entries = [...all].map(([key, [s, family]]) => [
    key,
    {
      ...fixture(s, { stem: [10, 24] }, { ink: "#000000" }, [
        {
          kind: "rect",
          x: 30,
          y: 40,
          height: 8,
          rx: 0,
          width: 1 + families.indexOf(family),
          fill: "ink",
        },
      ]),
      family,
    },
  ]);
  const receipts = inspect(all, entries);
  assert.deepEqual(status(receipts, []), {
    planned: 5000,
    checked: 5000,
    admitted: 0,
    release: "HOLD",
  });
  assert.equal(status(receipts, receipts).release, "HOLD");
  for (const size of [2000, 3000]) {
    const previous = receipts.slice(0, size);
    assert.throws(() => status(previous, previous), /Admission mismatch/);
    assert.throws(() => status(receipts, previous), /Admission mismatch/);
  }
  assert.throws(() => status(receipts, receipts.slice(1)));
  assert.throws(() => status(receipts, receipts, "V001"));
  const changed = structuredClone(receipts);
  changed[0][1] = "invalid";
  assert.throws(() => status(receipts, changed));
  const odd = expected(subjects, "V001"),
    part = entries.filter(([k]) => odd.has(k));
  assert.equal(inspect(odd, part).length, 50);
  for (const bad of [
    part.slice(1),
    [...part, part[0]],
    [...part, entries[9]],
    [[part[0][0], part[1][1]], ...part.slice(1)],
  ])
    assert.throws(() => inspect(odd, bad));
  assert.throws(() => inspect(all, part));
  const clone = structuredClone(part);
  clone[1][1].nodes = clone[0][1].nodes;
  assert.throws(() => inspect(odd, clone), /Repeated/);
});

test("functional interfaces stay unique and separate from static subjects", () => {
  assert.equal(functionalIds.length, 72);
  assert.equal(new Set(functionalIds).size, 72);
  assert.deepEqual(inputs("test-static", 90, 160), {});
  assert.deepEqual(Object.keys(tag.parameters), [
    "price",
    "currency",
    "bg",
    "textColor",
    "fontSize",
    "strikethrough",
  ]);
  assert.throws(
    () =>
      resolve(tag, {
        ...price,
        regions: {
          ...price.regions,
          amount: { kind: "text", box: [5, 20, 130, 32] },
        },
      }),
    /overlaps/,
  );
});
