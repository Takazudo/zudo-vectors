import { orderSubjects } from "../site/order.js";
import { datedSubjects } from "./package/dates.js";
import registered from "../contract/subjects.json" with { type: "json" };
import { families } from "./contract/geometry.js";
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

test("dates cover the admitted catalog without changing its order or cells", () => {
  const rows = datedSubjects(registered);
  const { binding, receipts } = JSON.parse(
    readFileSync("contract/admitted.json"),
  );
  const paths = rows
    .flatMap(({ id }) => families.map((family) => id + "/" + family + ".json"))
    .sort();
  assert.deepEqual(
    receipts.map(([path]) => path),
    paths,
  );
  assert.deepEqual(Object.keys(binding.blobs).sort(), paths);
  for (const [i, { createdDate, updatedDate, ...original }] of rows.entries()) {
    assert.deepEqual(original, registered[i]);
    if (binding.source === "b7b80a7850c967f0928f56147d3900baad4dc600") {
      assert.equal(createdDate, "2026-12-27");
      assert.equal(updatedDate, createdDate);
    }
  }
});

test("calendar days are mandatory except for documented legacy gaps", () => {
  const subjects = [{ id: "new" }];
  const valid = ["new", "2000-02-29", "2024-02-29"];
  assert.equal(datedSubjects(subjects, [valid])[0].createdDate, valid[1]);
  for (const date of [
    null,
    undefined,
    20240229,
    "0000-01-01",
    "1900-02-29",
    "2025-02-29",
    "2024-02-30",
    "2024-04-31",
    "2024-13-01",
    "2024-2-09",
    "2024-02-29T00:00Z",
    "2024-02-29\n",
  ]) {
    for (const i of [1, 2])
      assert.throws(
        () => datedSubjects(subjects, [valid.with(i, date)]),
        /Invalid/,
      );
  }
  for (const rows of [
    [],
    [valid, valid],
    [valid, valid.with(0, "extra")],
    [valid.slice(0, 2)],
    [valid.with(1, "2024-03-01")],
  ])
    assert.throws(() => datedSubjects(subjects, rows));
  const old = ["old", null, "2024-01-01"];
  const gaps = new Set(["old/createdDate"]);
  const rows = datedSubjects([...subjects, { id: "old" }], [old, valid], gaps);
  assert.equal(rows[1].createdDate, null);
  assert.throws(() => datedSubjects(subjects, [valid.with(1, null)], gaps));
});

test("date order preserves ties and puts unknowns last in both directions", () => {
  const rows = [
    ["a", "2020-01-01", "2022-02-02"],
    ["b", null, "2021-01-01"],
    ["c", "2019-01-01", null],
    ["d", "2020-01-01", "2021-01-01"],
    ["e", null, null],
  ].map(([id, createdDate, updatedDate]) => ({ id, createdDate, updatedDate }));
  for (const [mode, expected] of [
    ["created-asc", "cadbe"],
    ["created-desc", "adcbe"],
    ["updated-asc", "bdace"],
    ["updated-desc", "abdce"],
    ["", "abcde"],
    ["invalid", "abcde"],
  ])
    assert.equal(
      orderSubjects(rows, mode)
        .map((r) => r.id)
        .join(""),
      expected,
    );
});
