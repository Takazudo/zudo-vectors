import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import design from "./design.json" with { type: "json" };
import recipes from "./recipes.js";
import { subjects as records } from "./source.js";
const subjects = new Set(records.map((s) => s.id));
const admission = process.argv.includes("--fixture")
  ? null
  : JSON.parse(readFileSync("contract/admitted.json"));
assert.equal(recipes.families.length, 10);
assert.deepEqual(
  recipes.families.map(({ id }) => id),
  Object.keys(design.families),
);
assert(
  !subjects.has("metronome"),
  "Revisit the hypothetical example if it enters the catalog",
);

function localized(text, lang) {
  assert.equal(typeof text, "string");
  assert.match(text, lang === "ja" ? /[ぁ-んァ-ン]/u : /[a-zA-Z]{3}/);
  if (lang === "en") assert.doesNotMatch(text, /[ぁ-んァ-ン]/u);
}

function checkPrompt(prompt, lang) {
  localized(prompt, lang);
  for (const part of [
    "[subject]",
    "[context]",
    "[feature]",
    "[neighbor]",
    "SVG",
    "viewBox",
    "evenodd",
    "CSS",
    "/docs/drawing-review.md",
    "64",
    "160",
    "480",
    "960",
    ...(lang === "en"
      ? ["original", "mono", "scripts", "anchors"]
      : ["描き起こ", "単色", "スクリプト", "接続点"]),
  ])
    assert(prompt.includes(part), `Missing ${part} from ${lang} prompt`);
}

for (const lang of ["en", "ja"]) {
  const guide = recipes[lang];
  localized(guide.intro, lang);
  localized(guide.example, lang);
  assert(guide.example.includes(lang === "ja" ? "メトロノーム" : "metronome"));
  for (const steps of [guide.local, guide.official, guide.checks]) {
    assert(steps.length);
    for (const step of steps) localized(step, lang);
  }
  checkPrompt(guide.prompt, lang);
  assert(
    guide.prompt.includes("[family]") &&
      guide.prompt.includes("/site/recipes.json"),
  );
}
for (const family of recipes.families) {
  assert(new Set(family.references.map(({ id }) => id)).size >= 2);
  for (const { id, url } of family.references) {
    assert(subjects.has(id), id);

    const path = `contract/staged/${id}/${family.id}.json`;
    assert.equal(
      url,
      "https://github.com/Takazudo/zudo-vectors/blob/main/" + path,
    );
    if (!admission) continue;
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      admission.binding.blobs[id + "/" + family.id + ".json"],
    );
    const drawing = JSON.parse(bytes);
    assert.equal(drawing.family, family.id);
    assert.equal(drawing.id, id);
    assert(drawing.nodes.length > 0);
  }
  for (const lang of ["en", "ja"]) {
    const { construction, avoid, inspect, metronome, prompt } = family[lang];
    checkPrompt(prompt, lang);
    assert(!prompt.includes("[family]"));
    localized(metronome, lang);
    for (const rule of [construction, avoid, inspect]) {
      localized(rule, lang);
      assert(prompt.includes(rule));
    }
    for (const ref of family.references) assert(prompt.includes(ref.url));
  }
}
console.log(
  "Verified ten bilingual drawing recipes, registered IDs and standalone prompts",
);
