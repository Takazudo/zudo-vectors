// Build an assets-only handoff. No provider CLI, account, token or route binding.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import registered from "../contract/subjects.json" with { type: "json" };
import { plan } from "../tools/contract/validate.js";
import { requireAdmission } from "./source.js";
const families =
  "fine-line rounded chisel solid duotone folded pixel reverse copper prism".split(
    " ",
  );

import { imagePath, imageDigest, origin } from "./social.js";
export { origin };
export const folder = "evidence/vectors";
export const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const pages = [
  "",
  "concept/",
  "guide/",
  "guide/using-vectors/",
  "guide/folded/",
  "guide/off/",
  "guide/appearance/",
  "guide/creating-vectors/",
  "license/",
  "credits/",
  "api/",
  ...families.map((f) => "browse/" + f + "/"),
];
assert(imageDigest, "HOLD: vector social card pending (#5)");
// Ordinary site inventory only. The one-time bootstrap has its own frozen
// 258/259 contract and must never accept this expanded catalog.
const comparisons = plan(registered).map(({ id }) => "compare/" + id + ".json");
const shared = [
  imagePath,
  "brand.svg",
  "fonts/jost/jost-variable.woff2",
  "fonts/jost/OFL.txt",
  "fonts/jost/PROVENANCE.json",
  "banking-swallow.svg",
  "style.css",
  "colors.css",
  "client.js",
  "lettering-worker.js",
  "lettering-OFL.txt",
  "lettering-PROVENANCE.json",
  "lettering-NOTICES.txt",
  "theme.js",
];
const html = ["", "ja/"].flatMap((prefix) => [
  prefix + "404.html",
  ...pages.map((path) => prefix + path + "index.html"),
]);
assert.equal(comparisons.length, 300);
assert.equal(shared.length, 14);
assert.equal(html.length, 44);
const names = [...comparisons, ...shared, ...html].sort();
const packagedNames = ["_headers", ...names].sort();
assert.equal(new Set(names).size, 358);
assert.equal(new Set(packagedNames).size, 359);

export function inventory(root, packaged = false) {
  const wanted = packaged ? packagedNames : names;
  const files = [];
  function walk(dir) {
    const path = root + "/" + dir;
    assert(lstatSync(path).isDirectory(), path);
    for (const item of readdirSync(path, { withFileTypes: true })) {
      const name = dir + item.name;
      if (item.isDirectory()) {
        assert(
          wanted.some((f) => f.startsWith(name + "/")),
          name,
        );
        walk(name + "/");
      } else {
        assert(item.isFile() && wanted.includes(name), name);
        files.push(name);
      }
    }
  }
  walk("");
  assert.deepEqual(files.sort(), wanted);
  return Object.fromEntries(
    files.map((name) => {
      const bytes = readFileSync(root + "/" + name);
      if (name.startsWith("compare/")) {
        const { drawings } = JSON.parse(bytes);
        assert.deepEqual(Object.keys(drawings), families);
        for (const [family, drawing] of Object.entries(drawings)) {
          assert(!drawing.fixture, "HOLD: synthetic preview");
          assert.equal(drawing.family, family);
          assert.equal(name, "compare/" + drawing.id + ".json");
        }
      }
      if (name === "lettering-worker.js") {
        const metadata = JSON.parse(
          readFileSync(root + "/lettering-PROVENANCE.json"),
        );
        assert.equal(hash(bytes), metadata.workerSHA256);
      }
      if (name === imagePath) assert.equal(hash(bytes), imageDigest);
      assert(bytes.length && bytes.length <= 25 * 1024 * 1024, name);
      return [name, { bytes: bytes.length, sha256: hash(bytes) }];
    }),
  );
}

async function prepare() {
  requireAdmission();
  assert.equal(
    execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], {
      encoding: "utf8",
    }),
    "",
    "Use a clean checkout",
  );
  const source = "evidence/site";
  inventory(source);
  const { checkCatalog } = await import("./catalog-test.js");
  await checkCatalog(source, false);
  const out = folder + "/assets";
  // Never reuse an earlier upload tree, even after an interrupted build.
  mkdirSync(folder);
  mkdirSync(out);
  for (const name of names) {
    let data = readFileSync(source + "/" + name);
    if (name.endsWith(".html")) {
      const html = data.toString();
      const ja = name.startsWith("ja/");
      assert(html.includes('<html lang="' + (ja ? "ja" : "en") + '">'), name);
      if (name.endsWith("404.html")) {
        // Static Assets may serve this document at any depth or without a slash.
        assert(
          html.includes('name="robots" content="noindex"') &&
            !html.includes('rel="canonical"') &&
            !html.includes("hreflang") &&
            !/property="og:|name="twitter:/.test(html),
        );
        const recovery = html
          .replaceAll(ja ? "../../../" : "../../", "/")
          .replace(
            'href="../rounded/"',
            'href="' + (ja ? "/ja" : "") + '/browse/rounded/"',
          );
        assert(!recovery.includes("../"));
        data = Buffer.from(recovery);
      } else {
        const canonical = origin + "/" + name.slice(0, -"index.html".length);
        for (const tag of ['property="og:image"', 'name="twitter:image"'])
          assert(
            html.includes(tag + ' content="' + origin + "/" + imagePath + '"'),
            name,
          );
        assert(
          html.includes('property="og:url" content="' + canonical + '"'),
          name,
        );
        assert.equal(html.split('rel="canonical"').length, 2, name);
        assert(html.includes('rel="canonical" href="' + canonical + '"'), name);
        const page = name.slice(ja ? 3 : 0, -"index.html".length);
        const alternates = [
          ["en", ""],
          ["ja", "ja/"],
          ["x-default", ""],
        ];
        assert.equal(html.split('rel="alternate"').length, 4, name);
        for (const [lang, prefix] of alternates)
          assert(
            html.includes(
              `rel="alternate" hreflang="${lang}" href="${origin}/${prefix}${page}"`,
            ),
            name + " hreflang " + lang,
          );
      }
    }
    mkdirSync(out + "/" + name.slice(0, name.lastIndexOf("/") + 1), {
      recursive: true,
    });
    writeFileSync(out + "/" + name, data, { flag: "wx" });
  }
  writeFileSync(out + "/_headers", readFileSync("site/_headers"), {
    flag: "wx",
  });
  const git = (arg) =>
    execFileSync("git", ["rev-parse", arg], { encoding: "utf8" }).trim();
  const manifest = {
    origin,
    commit: git("HEAD"),
    tree: git("HEAD^{tree}"),
    files: inventory(out, true),
  };
  console.log("Asset inventory SHA-256", hash(JSON.stringify(manifest.files)));
  const receipt = JSON.stringify(manifest, null, 2) + "\n";
  writeFileSync(folder + "/receipt.json", receipt, { flag: "wx" });
  console.log("I07 receipt", manifest.commit, manifest.tree, hash(receipt));
}
if (import.meta.main) {
  assert.equal(process.argv.length, 2, "No preview input allowed");
  await prepare();
}
