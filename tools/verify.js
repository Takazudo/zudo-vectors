import {
  mkdtempSync,
  cpSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { datedSubjects } from "./package/dates.js";
import { families, resolve } from "./contract/geometry.js";
import { arcLeaf } from "./contract/arc-fixture.js";
import { repeatFixture } from "./contract/repeat-fixture.js";
import { scene } from "./review/render.js";

const fixture = process.argv[2];
const work = fixture ?? process.cwd();
const evidence = join(work, "evidence");
const read = (path) => JSON.parse(readFileSync(path));
const rows = fixture
  ? read(join(work, "probes.json"))
  : { subjects: datedSubjects(read("contract/subjects.json")) };
const cells = new Map(rows.entries);
const expected = [];
for (const family of families)
  for (const subject of rows.subjects) {
    const id = subject.id,
      path = id + "/" + family + ".json";
    const cell = fixture ? cells.get(path) : read("contract/staged/" + path);
    const r = resolve(subject, cell);
    const scenes = ["light", "dark"].flatMap((theme) =>
      ["color", "mono"].map((mode) =>
        createHash("sha256")
          .update(scene(r, theme, mode))
          .digest("hex"),
      ),
    );
    expected.push({ family, id, cell, scenes });
  }
assert.equal(expected.length, fixture ? 20 : 2000);
const cwd = mkdtempSync(join(tmpdir(), "vectors-consumer-"));
assert(!cwd.startsWith(process.cwd() + "/"));
const run = (command, args) =>
  execFileSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, NODE_PATH: "" },
  });
try {
  for (const name of ["package.json", "package-lock.json"])
    cpSync(name, join(cwd, name));
  cpSync(join(evidence, "candidate.tgz"), join(cwd, "candidate.tgz"));
  cpSync("tools/consumer", cwd, { recursive: true });
  writeFileSync(
    join(cwd, "expected.json"),
    JSON.stringify({
      fixture: !!fixture,
      expected,
      subjects: rows.subjects,
      families,
    }),
  );
  run("npm", ["ci", "--offline", "--ignore-scripts", "--no-audit"]);
  run("npm", [
    "install",
    "--offline",
    "--ignore-scripts",
    "--no-save",
    "--no-audit",
    "./candidate.tgz",
  ]);
  const inventory = read(join(evidence, "pack.json"));
  for (const file of Object.keys(inventory.files))
    assert.deepEqual(
      readFileSync(join(cwd, "node_modules/@takazudo/zudo-vectors", file)),
      readFileSync(join(work, "dist", file)),
      file,
    );
  run("node", ["checks.js"]);
  const samples = expected.map(
    ({ family, id }, i) => `
 import leaf${i} from "@takazudo/zudo-vectors/styles/${family}/vectors/${id}"
 const cell${i}:Leaf<"${family}","${id}">=leaf${i}
 `,
  );
  const file = "types.ts";
  const src = readFileSync(join(cwd, file), "utf8").replaceAll(
    "SAMPLE_ID",
    rows.subjects[0].id,
  );
  writeFileSync(join(cwd, file), src + samples.join("\n"));
  run("node", [
    "node_modules/typescript/bin/tsc",
    "--module",
    "nodenext",
    "--strict",
    "--noEmit",
    "types.ts",
  ]);
  run("node", ["browser.js"]);
  if (fixture && process.env.VECTORS_ARC_BROWSERS === "1") {
    writeFileSync(join(cwd, "arc.json"), JSON.stringify(families.map(arcLeaf)));
    run("node", ["arc.js"]);
  }
  if (fixture && process.env.VECTORS_REPEAT_BROWSERS === "1") {
    writeFileSync(join(cwd, "repeat.json"), JSON.stringify(repeatFixture()));
    run("node", ["repeat.js"]);
  }
  for (const file of ["browser.json", "imports.json"])
    cpSync(join(cwd, file), join(evidence, file));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
