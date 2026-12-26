import { root } from "./preview.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { index, match } from "./search.js";

const html = readFileSync(root + "/browse/fine-line/index.html", "utf8");
const entries = Array.from(html.matchAll(/data-terms="([^"]+)"/g), (found) => {
  const json = found[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  const [id, labels, aliases, category] = JSON.parse(json);
  const names = [id, ...labels, ...aliases, category];
  return { id, labels, aliases, category, names, ...index(names) };
});
assert.equal(entries.length, 200);
const find = (query, from = entries) => match(from, query).map((e) => e.id);

const normalize = (text) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s-]+/g, " ")
    .trim()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCodePoint(c.codePointAt(0) - 96));
const written = entries.map((e) => [e.id, e.names.map(normalize).join(" ")]);
let terms = 0;
for (const entry of entries)
  for (const query of [entry.id, ...entry.labels, ...entry.aliases]) {
    terms++;
    assert.deepEqual(
      find(query),
      written
        .filter(([, text]) => text.includes(normalize(query)))
        .map(([id]) => id),
      query,
    );
  }
const hiragana = (text) =>
  text.replace(/[ァ-ヶ]/g, (c) => String.fromCodePoint(c.codePointAt(0) - 96));
for (const { id, labels } of entries) {
  const words = id.split("-");
  const reversed = words.toReversed();
  for (const query of [
    words.join(" "),
    words.join("  "),
    words.join(""),
    reversed.join(" "),
    reversed.join("-"),
    ...labels.map(hiragana),
  ])
    assert(find(query).includes(id), query);
}
for (const [query, id] of [
  ["つばめ", "banking-swallow"],
  ["ﾂﾊﾞﾒ", "banking-swallow"],
  ["ＰＲＩＣＥ tag", "label-price-tag"],
  ["sale-ticket", "label-price-tag"],
  ["価格札", "label-price-tag"],
  ["curved arrow", "arrow-curved"],
])
  assert(find(query).includes(id), query);
assert.equal(find(" - ").length, 200);
assert.deepEqual(find("arrow zzz"), []);
console.log("Search passed for", terms, "terms");
