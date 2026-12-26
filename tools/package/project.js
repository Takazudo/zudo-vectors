// Only the generator invokes this adapter. Keep JSON key order for receipts.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve, families } from "../contract/geometry.js";
import { validate } from "../contract/validate.js";
import { scene } from "../review/render.js";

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
const entries = new Map(data.entries);
for (const subject of data.subjects) {
  for (const family of families) {
    const id = subject.id,
      cell = entries.get(id + "/" + family + ".json");
    const r = resolve(subject, cell);
    assert.equal(r.family, family);
    // Store only reviewed glyph geometry. Browser default exports require no fonts.
    const outlines = [];
    for (const n of r.nodes) {
      if (n.kind !== "text" || !n.text.trim()) continue;
      const svg = scene({ ...r, nodes: [n] }, "light", "color");
      const match = svg.match(
        /<g fill="[^"]+" stroke="[^"]+" stroke-width="[^"]+" opacity="[^"]+" (transform=.*<\/g>)<\/g><\/svg>$/s,
      );
      assert(match, "Review text projection changed");
      outlines.push([JSON.stringify([n, r.regions[n.region].box]), match[1]]);
    }
    const leaf = { id, family, subject, cell, viewBox: r.viewBox, outlines };
    const svg = scene(r, "light", "color").replace(
      "<svg ",
      '<svg aria-hidden="true" focusable="false" ',
    );
    process.stdout.write(JSON.stringify({ leaf, svg }) + "\n");
  }
}
