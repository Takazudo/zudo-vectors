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
import assert from "node:assert/strict";
const cwd = mkdtempSync(join(tmpdir(), "vectors-consumer-"));
assert(!cwd.startsWith(process.cwd() + "/"));
const run = (command, args) =>
  execFileSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, NODE_PATH: "" },
  });
try {
  for (const name of [
    "package.json",
    "package-lock.json",
    "evidence/candidate.tgz",
  ])
    cpSync(name, join(cwd, name.split("/").at(-1)));
  cpSync("tools/consumer", cwd, { recursive: true });
  const rows = (name) =>
    readFileSync("contract/" + name + ".jsonl", "utf8")
      .trim()
      .split("\n")
      .map(JSON.parse);
  // Build independent consumer expectations from the approved vector set in #4.
  const expected = JSON.parse(
    readFileSync("evidence/expected-vectors.json", "utf8"),
  );
  assert.equal(expected.length, 2000);
  writeFileSync(
    join(cwd, "expected.json"),
    JSON.stringify({
      expected,
      subjects: rows("subjects").map(({ batch, ...row }) => row),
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
  // Compare the installed bytes too, independently of import resolution.
  const inventory = JSON.parse(readFileSync("evidence/pack.json", "utf8"));
  for (const file of Object.keys(inventory.files)) {
    assert.deepEqual(
      readFileSync(join(cwd, "node_modules/@takazudo/zudo-vectors", file)),
      readFileSync(join("dist", file)),
      file,
    );
  }
  run("node", ["checks.js"]);
  // Prove every declaration binds the same literal family and ID as its source.
  const samples = expected.map(
    ({ family, id }, index) => `
    import leaf${index} from "@takazudo/zudo-vectors/styles/${family}/vectors/${id}"
    const cell${index}: Leaf<"${family}","${id}">=leaf${index}
  `,
  );
  const declarations =
    readFileSync(join(cwd, "types.ts"), "utf8") + samples.join("\n");
  writeFileSync(join(cwd, "types.ts"), declarations);
  run("node", [
    "node_modules/typescript/bin/tsc",
    "--module",
    "nodenext",
    "--strict",
    "--noEmit",
    "types.ts",
  ]);
  run("node", ["browser.js"]);
  for (const file of ["browser.json", "imports.json"])
    cpSync(join(cwd, file), "evidence/" + file);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
