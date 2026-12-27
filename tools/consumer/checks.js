import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { transformSync } from "esbuild";
import {
  subjects,
  families,
  getSubject,
  search,
} from "@takazudo/zudo-vectors/metadata";
import { resolve, getVector } from "@takazudo/zudo-vectors/build";
import { geometry, toSVG, toJSX, toTSX } from "@takazudo/zudo-vectors/svg";
import { isId, isFamily, isDrawable } from "@takazudo/zudo-vectors/validate";
const base = "@takazudo/zudo-vectors";
const dir = "node_modules/" + base;
assert.equal(realpathSync(dir), process.cwd() + "/" + dir);
const input = JSON.parse(readFileSync("expected.json"));
assert.deepEqual(subjects, input.subjects);
assert.deepEqual(families, input.families);
assert.deepEqual(search(""), subjects);
assert.equal(getSubject("missing"), undefined);
for (const subject of subjects) {
  assert(isId(subject.id) && isDrawable(subject.id));
  assert.equal(getSubject(subject.id), subject);
  for (const word of [subject.id, subject.name.en, subject.name.ja])
    assert(search(word).includes(subject));
}
const manifest = JSON.parse(readFileSync(dir + "/package.json"));
const paths = [
  "./build",
  "./validate",
  "./metadata",
  "./svg",
  "./lettering",
  "./lettering-worker.js",
];
assert.equal(manifest.sideEffects, false);
const publicVersion = process.env.VECTORS_PUBLIC_VERSION;
if (publicVersion) {
  assert.equal(input.fixture, false);
  assert.equal(manifest.version, publicVersion);
  assert(!("private" in manifest));
  assert.deepEqual(manifest.publishConfig, { access: "public" });
  assert.deepEqual(manifest.repository, {
    type: "git",
    url: "git+https://github.com/Takazudo/zudo-vectors.git",
  });
} else assert.equal(manifest.private, true);
for (const family of families) {
  assert(isFamily(family));
  const root = "./styles/" + family;
  paths.push(root + "/registry");
  const registry = (await import(base + root.slice(1) + "/registry")).default;
  const ids = subjects.map((s) => s.id).sort();
  assert.deepEqual(Object.keys(registry), ids);
  assert.deepEqual(
    await resolve({ enabled: true, family, ids: [...ids, ...ids].reverse() }),
    Object.values(registry),
  );
  for (const { id, cell, scenes } of input.expected.filter(
    (c) => c.family === family,
  )) {
    const path = root + "/vectors/" + id;
    paths.push(path, path + ".svg");
    const spec = base + path.slice(1);
    const { default: leaf } = await import(spec);
    assert.equal(leaf, registry[id]);
    assert.equal(leaf, await getVector(id, family));
    assert.deepEqual(leaf.cell, cell);
    assert.deepEqual(leaf.subject, getSubject(id));
    assert.deepEqual(geometry(leaf).viewBox, leaf.viewBox);
    const svg = readFileSync(
      new URL(import.meta.resolve(spec + ".svg")),
      "utf8",
    );
    assert.equal(toSVG(leaf), svg);
    for (const theme of ["light", "dark"])
      for (const mode of ["color", "mono"]) {
        const markup = toSVG(leaf, { theme, mode }).replace(
          ' aria-hidden="true" focusable="false"',
          "",
        );
        assert.equal(
          createHash("sha256").update(markup).digest("hex"),
          scenes.shift(),
        );
      }
  }
}
assert.deepEqual(Object.keys(manifest.exports).sort(), paths.sort());
for (const selection of [undefined, { enabled: false }])
  assert.deepEqual(await resolve(selection), []);
for (const selection of [
  null,
  {},
  [],
  { enabled: false, ids: [] },
  { enabled: true, family: "bad", ids: [] },
  { enabled: true, family: "pixel", ids: ["__proto__"] },
  { enabled: true, family: "pixel", ids: [], extra: true },
])
  await assert.rejects(resolve(selection), TypeError);
const sample = await getVector(subjects[0].id, "rounded");
for (const options of [
  { size: 0 },
  { size: NaN },
  { mode: "bad" },
  { theme: "url(x)" },
  { parameters: { bogus: 1 } },
  null,
  3,
])
  assert.throws(() => toSVG(sample, options), TypeError);
if (input.fixture) {
  for (const q of [
    "ＰＲＯＢＥ-strip",
    "strip probe",
    "てすと",
    "ｻﾝﾌﾟﾙ",
    "layout",
    "試験",
  ])
    assert(
      search(q).includes(sample.subject) ||
        search(q).some((s) => s.id === sample.id),
    );
  const corrupt = structuredClone(sample);
  corrupt.outlines[0][1] += "<script/>";
  assert.throws(() => toSVG(corrupt), /Invalid glyph/);
  const parameters = {
    height: 63.6,
    label: "<script>{1+2} & 日本語",
    color: "#abcdef",
  };
  assert.deepEqual(
    geometry(sample, parameters, [2, 0, 0, 2, 1, 3]).anchors.end,
    [241, 66.6],
  );
  assert.equal(
    geometry(await getVector(sample.id, "pixel"), parameters).height,
    64,
  );
  const svg = toSVG(sample, { parameters, size: 240 });
  assert.match(svg, /width="240" height="127.2"/);
  assert.match(svg, /fill="#abcdef"/);
  assert.doesNotMatch(svg, /<script|<text/);
  assert.doesNotMatch(toSVG(sample, { parameters: { label: "" } }), /<path/);
  for (const params of [
    { height: 81 },
    { color: "url(x)" },
    { label: "x".repeat(97) },
  ])
    assert.throws(() => geometry(sample, params));
}
for (const [loader, render] of [
  ["jsx", toJSX],
  ["tsx", toTSX],
]) {
  const code = render(sample);
  assert(!code.includes("stroke-width"));
  transformSync("export default " + code, { loader });
}
writeFileSync(
  "example.js",
  transformSync(
    "export const example=(h)=>" +
      toJSX(sample) +
      ";export const nativeExample=(h)=>" +
      toSVG(sample),
    { loader: "jsx", jsxFactory: "h" },
  ).code,
);
const report = {
  fixture: input.fixture,
  checked: input.expected.length,
  exports: paths.length,
};
console.log(report);
writeFileSync("imports.json", JSON.stringify(report));
