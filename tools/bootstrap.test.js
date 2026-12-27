import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { index, match } from "../site/search.js";
import { markup } from "../site/markup.js";
import { highlight } from "../site/highlight.js";
import { toSVG } from "./package/svg.js";

test("Jost bytes match the bundled provenance and OFL", () => {
  const dir = "site/fonts/jost/";
  const source = JSON.parse(readFileSync(dir + "PROVENANCE.json"));
  assert.equal(source.license, "OFL-1.1");
  assert.match(
    readFileSync(dir + source.licenseFile, "utf8"),
    /SIL OPEN FONT LICENSE/,
  );
  const [face] = source.faces;
  const bytes = readFileSync(dir + face.shippedFile);
  assert.equal(bytes.length, face.bytes);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), face.sha256);
});

test("search normalizes Japanese and Latin aliases", () => {
  const entry = index(["Sample name", "テスト"]);
  for (const q of [
    "ＳＡＭＰＬＥ-name",
    "name sample",
    "samplename",
    "てすと",
    "ﾃｽﾄ",
  ])
    assert.deepEqual(match([entry], q), [entry]);
  assert.deepEqual(match([entry], "absent"), []);
});

test("SVG projection preserves viewBox and rejects unsupported input", () => {
  const leaf = { viewBox: [0, 0, 80, 32], nodes: [] };
  for (const render of [markup, toSVG])
    assert.match(render(leaf), /viewBox="0 0 80 32"/);
  assert.throws(() => toSVG(leaf, { size: 0 }), /positive number/);
  assert.throws(
    () => toSVG({ ...leaf, nodes: [{ kind: "script" }] }),
    /Unknown shape/,
  );
});

test("ZFB component source parses in builder order and highlighting runs", async () => {
  const source = ["page", "gallery", "home", "articles"]
    .map((name) => readFileSync("site/" + name + ".tsx", "utf8"))
    .join("\n");
  const { code } = transformSync(source, { loader: "tsx" });
  assert.match(code, /zudo-vectors/);
  assert.match((await highlight("const x = 1")).html, /span/);
});
