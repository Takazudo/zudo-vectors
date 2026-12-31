import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import subjects from "../../contract/subjects.json" with { type: "json" };
import { assignments } from "./catalog.js";
import { resolve } from "./geometry.js";
import { functionalIds } from "./inputs.js";
import { plan, validate, status } from "./validate.js";

test("single canonical registration includes all typed controls in fixed order", () => {
  // Also catches duplicate JSON keys discarded during parsing.
  assert.equal(
    readFileSync(
      new URL("../../contract/subjects.json", import.meta.url),
      "utf8",
    ),
    JSON.stringify(plan(subjects), null, 2) + "\n",
  );
  assert.equal(new Set(subjects.map((s) => s.id)).size, 500);
  assert.deepEqual(
    subjects.filter((s) => Object.keys(s.parameters).length).map((s) => s.id),
    functionalIds,
  );
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(Object.groupBy(subjects, (s) => s.category)).map(
        ([k, v]) => [k, v.length],
      ),
    ),
    {
      stickers: 24,
      callouts: 16,
      annotations: 14,
      banners: 6,
      frames: 12,
      plants: 36,
      animals: 36,
      sky: 26,
      landscapes: 26,
      buildings: 26,
      journeys: 26,
      ornaments: 26,
      print: 26,
      devices: 20,
      workplace: 20,
      diagrams: 20,
      commerce: 20,
      food: 20,
      home: 20,
      tools: 20,
      learning: 20,
      health: 20,
      leisure: 20,
    },
  );
  for (const s of subjects) {
    for (const p of Object.values(s.parameters)) {
      if (p.type === "enum") assert.ok(p.values.includes(p.default));
      else if (p.type === "color") assert.match(p.default, /^#[a-f0-9]{6}$/i);
      else if (p.type === "boolean") assert.equal(typeof p.default, "boolean");
      else {
        const value = p.type === "text" ? p.default.length : p.default;
        assert.ok(p.min <= value && value <= p.max, s.id);
      }
    }
  }
});

test("the extensions have static inputs and distinct fixed contacts", () => {
  for (const s of subjects.slice(200)) {
    assert.deepEqual(s.parameters, {});
    assert.ok([2, 3].includes(s.connections.length), s.id);
    const locations = new Set();
    for (const [, x, y] of s.connections) {
      assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, s.id);
      locations.add([x, y].join(","));
    }
    assert.equal(locations.size, s.connections.length, s.id);
  }
});

test("every extension subject accepts a cell at its registered contacts", () => {
  for (const s of subjects.slice(200)) {
    const cell = {
      id: s.id,
      family: "solid",
      author: "Test",
      origin: "Synthetic contact probe",
      license: "MIT",
      palette: { ink: "#000000" },
      regions: {},
      anchors: Object.fromEntries(
        s.connections.map(([name, x, y]) => [
          name,
          [(s.width * x) / 100, (s.height * y) / 100],
        ]),
      ),
      nodes: [{ kind: "circle", cx: 30, cy: 30, r: 8, fill: "ink" }],
    };
    assert.doesNotThrow(() => resolve(s, cell), s.id);
  }
});

test("the original, first 300 and complete registrations are pinned independently", () => {
  const rows = structuredClone(subjects);
  rows[199].features.ja.push("変更");
  assert.throws(() => plan(rows), /Original 200/);
  rows[199] = subjects[199];
  rows[200].description.en += "!";
  assert.throws(() => plan(rows), /First 300/);
  rows[200] = subjects[200];
  rows[300].description.en += "!";
  assert.throws(() => plan(rows), /Catalog registration/);
  rows[499].connections[0][1]++;
  assert.throws(() => plan(rows), /Fixed plan/);
});

test("drift fails before accepting submissions", () => {
  for (const change of [
    (a) => a.pop(),
    (a) => a.push(a[0]),
    (a) => (a[1] = a[0]),
    (a) => a.reverse(),
    (a) => (a[0].id = "foreign"),
    (a) => (a[1].name.ja += "!"),
    (a) => (a[72].description.ja += "!"),
    (a) => a[0].width++,
    (a) => a[72].connections[0][1]++,
    (a) => a[42].connections.reverse(),
    (a) => delete a[0].parameters.bg,
    ...["min", "default", "max"].map(
      (key) => (a) => a[0].parameters.fontSize[key]++,
    ),
  ]) {
    const rows = structuredClone(subjects);
    change(rows);
    assert.throws(() => plan(rows));
  }
});

test("the 100 assignments partition the exact production paths", () => {
  const groups = assignments();
  assert.equal(Object.keys(groups).length, 100);
  for (const paths of Object.values(groups)) assert.equal(paths.length, 50);
  const paths = Object.values(groups).flat();
  const pathDigest = (list) =>
    createHash("sha256")
      .update(list.join("\n") + "\n")
      .digest("hex");
  // V001–V040 in docs/catalog-audit.md, then the additional V041–V060 and V061–V100.
  assert.equal(
    pathDigest(paths.slice(0, 2000)),
    "ddfb5eb50ab16d9e04ed7bcc867d1036cb7e133834796717b9e4db944f9c4e60",
  );
  assert.equal(
    pathDigest(paths.slice(2000, 3000)),
    "6ac236f694068a40b8f2663f6d222d696d1a8b29befe1e56bba5f0f4411f72f9",
  );
  assert.equal(
    pathDigest(paths.slice(3000)),
    "bb71f1e0b30cb141d9054f23d3f7d6090154c14fd49fee747797ce91c1360df3",
  );
  assert.equal(paths.length, 5000);
  assert.equal(new Set(paths).size, 5000);
  const tones = [
    "fine-line rounded chisel solid duotone",
    "folded pixel reverse copper prism",
  ];
  for (const [index, s] of subjects.entries()) {
    for (const [offset, group] of tones.entries()) {
      const scope =
        "V" + String(2 * Math.floor(index / 10) + offset + 1).padStart(3, "0");
      for (const family of group.split(" "))
        assert.ok(
          groups[scope].includes(`contract/staged/${s.id}/${family}.json`),
        );
    }
  }
});

for (const [assignment, rows, tones] of [
  ["V039", subjects.slice(190, 200), "fine-line rounded chisel solid duotone"],
  ["V060", subjects.slice(290, 300), "folded pixel reverse copper prism"],
  ["V061", subjects.slice(300, 310), "fine-line rounded chisel solid duotone"],
  ["V100", subjects.slice(490, 500), "folded pixel reverse copper prism"],
]) {
  test(`synthetic ${assignment} intake stays on HOLD and rejects foreign or incomplete work`, () => {
    const entries = rows.flatMap((s) =>
      tones.split(" ").map((family, i) => [
        s.id + "/" + family + ".json",
        {
          id: s.id,
          family,
          author: "Test",
          origin: "Synthetic intake probe",
          license: "MIT",
          palette: { ink: "#000000" },
          regions: {},
          anchors: Object.fromEntries(
            s.connections.map(([name, x, y]) => [
              name,
              [(s.width * x) / 100, (s.height * y) / 100],
            ]),
          ),
          nodes: [
            {
              kind: "rect",
              x: 30,
              y: 30,
              width: 8 + i,
              height: 8,
              rx: 0,
              fill: "ink",
            },
          ],
        },
      ]),
    );
    const intake = (entries) => validate({ subjects, assignment, entries });
    assert.deepEqual(status([], []), {
      planned: 5000,
      checked: 0,
      admitted: 0,
      release: "HOLD",
    });
    assert.deepEqual(intake(entries), {
      planned: 5000,
      checked: 50,
      admitted: 0,
      release: "HOLD",
    });
    const [path, cell] = entries[0];
    for (const invalid of [
      entries.slice(1),
      [entries[1], ...entries.slice(1)],
      [["../" + path, cell], ...entries.slice(1)],
      [...entries, entries[0]],
      [...entries, ["foreign/solid.json", cell]],
      [[path, entries[1][1]], ...entries.slice(1)],
      [[path, entries[5][1]], ...entries.slice(1)],
    ])
      assert.throws(() => intake(invalid));
    assert.throws(
      () =>
        validate({ subjects, entries, assignment, admitted: { receipts: [] } }),
      /Partial admission/,
    );
    assert.throws(() => validate({ subjects, entries, assignment: "V040" }));
    assert.throws(() => validate({ subjects, entries }), /Missing 4950/);
  });
}
