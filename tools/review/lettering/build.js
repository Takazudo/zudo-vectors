import { readFileSync as read } from "node:fs";
import { createHash } from "node:crypto";
import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { fontDigest } from "./replay.js";
const dir = "tools/review/lettering/";
const font = read(dir + "JP.otf");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
assert.equal(font.length, 16467736);
assert.equal(hash(font), fontDigest);
const result = buildSync({
  entryPoints: [dir + "worker.js"],
  platform: "browser",
  format: "esm",
  target: "es2022",
  bundle: true,
  minify: true,
  metafile: true,
  write: false,
});
const code = result.outputFiles[0].text;
assert.equal(code.split("__PINNED_CFF__").length, 2);
assert(
  !/\beval\s*\(|\bFunction\s*\(|WebAssembly|https?:\/\/|\bfetch\s*\(|XMLHttpRequest|\bimport\s*\(/.test(
    code,
  ),
);
assert.deepEqual(Object.values(result.metafile.outputs)[0].imports, []);
const worker = code.replace("__PINNED_CFF__", font.toString("base64"));
assert(Buffer.byteLength(worker) <= 25 * 1024 * 1024);
const names = [
  ...new Set(
    Object.keys(result.metafile.inputs)
      .filter((f) => f.startsWith("node_modules/"))
      .map((f) => f.split("/")[1]),
  ),
].sort();
assert.deepEqual(names, [
  "fflate",
  "fontkit",
  "restructure",
  "unicode-properties",
  "unicode-segmenter",
  "unicode-trie",
]);
const lock = JSON.parse(read("package-lock.json")).packages;
const deps = names.map((name) => {
  const { version, integrity, license } = lock["node_modules/" + name];
  assert.equal(license, "MIT");
  assert.equal(
    JSON.parse(read("node_modules/" + name + "/package.json")).version,
    version,
  );
  return { name, version, integrity, license };
});
const provenance = JSON.parse(read(dir + "PROVENANCE.json"));
assert.equal(provenance.sha256, fontDigest);
const notices =
  deps
    .map(
      ({ name, version }) =>
        name + " " + version + "\n" + read("node_modules/" + name + "/LICENSE"),
    )
    .join("\n") +
  "\n" +
  read(dir + "Unicode-3.0.txt");
process.stdout.write(
  JSON.stringify({
    "lettering-worker.js": worker,
    "lettering-OFL.txt": read(dir + "OFL.txt", "utf8"),
    "lettering-NOTICES.txt": notices,
    "lettering-PROVENANCE.json":
      JSON.stringify(
        { ...provenance, dependencies: deps, workerSHA256: hash(worker) },
        null,
        2,
      ) + "\n",
  }),
);
