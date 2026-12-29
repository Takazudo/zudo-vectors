// Only the generator invokes this adapter. Keep JSON key order for receipts.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve, families } from "../contract/geometry.js";
import { validate } from "../contract/validate.js";
import { checkText, scene } from "../review/render.js";
import { reviewedOutlines } from "./glyphs.js";
import { datedSubjects } from "./dates.js";

const data = JSON.parse(readFileSync(0, "utf8"));
if (process.argv[2] === "fixture") {
  assert.equal(data.subjects.length, 2);
  assert(data.subjects.every((s) => s.id.startsWith("probe-")));
  assert.equal(data.entries.length, 20);
} else {
  assert.deepEqual(validate(data), {
    planned: 2000,
    checked: 2000,
    admitted: 2000,
    release: "HOLD",
  });
}
const subjects = process.argv[2] === "fixture"
  ? data.subjects
  : datedSubjects(data.subjects);
process.stdout.write(JSON.stringify(subjects) + "\n");
const entries = new Map(data.entries);
for (const subject of subjects) {
  for (const family of families) {
    const id = subject.id,
      cell = entries.get(id + "/" + family + ".json");
    const r = resolve(subject, cell);
    assert.equal(r.family, family);
    const outlines = reviewedOutlines(subject, r);
    const leaf = { id, family, subject, cell, viewBox: r.viewBox, outlines };
    if (r.regions.text?.arc) leaf.lettering = checkText(r);
    const svg = scene(r, "light", "color").replace(
      "<svg ",
      '<svg aria-hidden="true" focusable="false" ',
    );
    process.stdout.write(JSON.stringify({ leaf, svg }) + "\n");
  }
}
