import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import subjects from "../../contract/subjects.json" with { type: "json" };
import { assignments } from "./catalog.js";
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
  assert.equal(new Set(subjects.map((s) => s.id)).size, 200);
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
      plants: 16,
      animals: 16,
      sky: 16,
      landscapes: 16,
      buildings: 16,
      journeys: 16,
      ornaments: 16,
      print: 16,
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

test("the 40 assignments partition the exact production paths", () => {
  const groups = assignments();
  const paths = Object.values(groups).flat();
  assert.equal(paths.length, 2000);
  assert.equal(new Set(paths).size, 2000);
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

test("synthetic V039 intake stays on HOLD and rejects foreign or incomplete work", () => {
  const assignment = "V039";
  const entries = subjects
    .slice(190)
    .flatMap((s) =>
      "fine-line rounded chisel solid duotone"
        .split(" ")
        .map((family, i) => [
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
            nodes: [{ kind: "circle", cx: 30, cy: 30, r: 4 + i, fill: "ink" }],
          },
        ]),
    );
  const intake = (entries) => validate({ subjects, assignment, entries });
  assert.deepEqual(status([], []), {
    planned: 2000,
    checked: 0,
    admitted: 0,
    release: "HOLD",
  });
  assert.deepEqual(intake(entries), {
    planned: 2000,
    checked: 50,
    admitted: 0,
    release: "HOLD",
  });
  const [path, cell] = entries[0];
  for (const invalid of [
    entries.slice(1),
    [...entries, entries[0]],
    [...entries, ["foreign/solid.json", cell]],
    [[path, entries[1][1]], ...entries.slice(1)],
    [[path, entries[5][1]], ...entries.slice(1)],
  ])
    assert.throws(() => intake(invalid));
  assert.throws(() => validate({ subjects, entries, assignment: "V040" }));
  assert.throws(() => validate({ subjects, entries }), /Missing 1950/);
});
