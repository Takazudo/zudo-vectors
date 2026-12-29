import { social, imagePath, imageDigest } from "./social.js";
import { tiles, features } from "./showcase.js";
import recipes from "./recipes.js";
import { highlight } from "./highlight.js";
import { markup } from "./markup.js";
import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve as absolute } from "node:path";
import {
  subjects,
  names,
  catalog,
  fixtureRoot,
  productionRoot,
} from "./source.js";
import ui from "./ui.json" with { type: "json" };
import galleryCategories from "./categories.json" with { type: "json" };
import design from "./design.json" with { type: "json" };
import { darkColors } from "../tools/consumer/render.js";

const fixture = process.argv[2] === "--fixture";
const out = fixture ? fixtureRoot : productionRoot;
const drawingsByFamily = await catalog(fixture);
mkdirSync("evidence", { recursive: true });
const work = mkdtempSync("evidence/zfb-");
try {
  await build();
} finally {
  rmSync(work, { recursive: true, force: true });
}
async function build() {
  // Bundle the package browser entry in both builds. Synthetic probes live
  // only in this build's temporary directory and never populate dist/.
  const moduleDir = fixture ? work + "/probe" : "dist";
  if (fixture)
    execFileSync(
      "python3",
      [
        "-B",
        "-c",
        "import sys; from pathlib import Path; from generate import compile_package,write_package; from package.probes import probes; write_package(Path(sys.argv[1]), compile_package(probes()))",
        moduleDir,
      ],
      { env: { ...process.env, PYTHONPATH: "tools" } },
    );
  mkdirSync(work + "/components");
  copyFileSync("site/zfb.config.json", work + "/zfb.config.json");
  copyFileSync("tools/consumer/render.js", work + "/components/render.js");
  writeFileSync(
    work + "/components/page.tsx",
    ["page", "gallery", "home", "articles"]
      .map((name) => readFileSync("site/" + name + ".tsx", "utf8"))
      .join("\n"),
  );
  const routes = [];
  function route(path, props) {
    const dir = work + "/pages/" + path;
    const base = "../".repeat(path.split("/").length - 1);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      dir + "index.tsx",
      `import Page from "${base}../components/page.tsx";
    import data from "./data.json";
    export default function Route(){return <Page {...data}/>}`,
    );
    writeFileSync(
      dir + "data.json",
      JSON.stringify({
        ...props,
        social: props.recovery
          ? undefined
          : social(props.lang, props.path, props.families[props.family]),
        base: base || "./",
      }),
    );
    routes.push({
      path,
      base: base || "./",
      lang: props.lang,
      family: props.family,
      recovery: props.recovery,
    });
  }
  const rows = subjects.map((s) => ({ ...s, label: s.name }));
  const families = names;
  const ids = [
    "banking-swallow",
    "hanging-wisteria",
    "sailing-dinghy",
    "banking-swallow",
  ];
  const guides = [];
  for (const variant of ["rounded", "folded", "off"]) {
    const options =
      variant === "off"
        ? { enabled: false }
        : { enabled: true, family: variant, ids };
    guides.push({
      variant,
      prepare: await highlight(
        "npm ci --ignore-scripts\nnpm run build\nnpm pack ./dist --ignore-scripts\n",
        "bash",
      ),
      install: await highlight(
        "npm install /path/to/takazudo-zudo-vectors-0.0.0-private.0.tgz",
        "bash",
      ),
      resolver: await highlight(
        'import { resolve } from "@takazudo/zudo-vectors/build"\nawait resolve(' +
          JSON.stringify(options) +
          ")",
      ),
      leaves: options.enabled
        ? [...new Set(ids)].map((id) => drawingsByFamily[variant][id])
        : [],
    });
  }
  const homeArt = Object.fromEntries(
    Object.entries(ui).map(([id, leaf]) => ["rounded/" + id, leaf]),
  );
  const docArt = { ...homeArt };
  const comparisons = {};
  mkdirSync(out + "compare", { recursive: true });
  for (const { id } of rows) {
    const drawings = {};
    for (const family of Object.keys(families)) {
      const leaf = drawingsByFamily[family][id];
      drawings[family] = leaf;
      if (
        [
          "banking-swallow",
          "hanging-wisteria",
          "comet-trail",
          "ribbon-folded",
          "guilloche-lace",
        ].includes(id) ||
        (family === "fine-line" && id === "label-price-tag") ||
        recipes.families.some(
          (r) => r.id === family && r.references.some((ref) => ref.id === id),
        )
      )
        docArt[family + "/" + id] = leaf;
      if (
        id === "banking-swallow" ||
        features[family].examples.includes(id) ||
        tiles.some((tile) => tile.id === id && tile.family === family)
      )
        homeArt[family + "/" + id] = leaf;
    }
    const bytes = JSON.stringify({ drawings });
    writeFileSync(out + "compare/" + id + ".json", bytes);
    comparisons[id] = createHash("sha256").update(bytes).digest("hex");
  }
  for (const lang of ["en", "ja"]) {
    const prefix = lang === "ja" ? "ja/" : "";
    const localized = rows.map(({ id, label, category }) => ({
      id,
      label: label[lang],
      category,
    }));
    const add = (path, data = {}) =>
      route(prefix + path, {
        lang,
        path,
        families,
        subjects: localized,
        galleryCategories,
        utilities: Object.fromEntries(
          [
            "languages",
            "close",
            "check",
            "chevron-down",
            "sun",
            "moon",
            "monitor",
          ].map((id) => [id, docArt["rounded/" + id]]),
        ),
        ...(path && !data.family ? { docArt } : {}),
        ...data,
      });
    for (const path of ["", "concept/"])
      add(path, { homeArt, tiles, features });
    add("guide/using-vectors/", {
      ...guides[0],
      ids,
      exampleSVG: markup(docArt["fine-line/label-price-tag"]),
    });
    add("guide/creating-vectors/", { recipes, families });
    add("guide/appearance/", {
      appearance: await highlight(
        "color: #1359ad /* light */\ncolor: #72dbff /* dark */",
        "css",
      ),
    });
    add("api/", {
      api: await highlight(`import {subjects, families, search, getSubject} from "@takazudo/zudo-vectors/metadata"
import {isDrawable, isId, isFamily} from "@takazudo/zudo-vectors/validate"
import vector from "@takazudo/zudo-vectors/styles/rounded/vectors/banking-swallow"
import family from "@takazudo/zudo-vectors/styles/rounded/registry"`),
    });
    add("license/", { license: readFileSync("LICENSE", "utf8") });
    add("credits/");
    add("recovery/", { recovery: true });
    for (const guide of guides)
      add(
        guide.variant === "rounded" ? "guide/" : "guide/" + guide.variant + "/",
        {
          ...guide,
          ids,
          families,
          exampleSVG: markup(docArt["rounded/banking-swallow"]),
        },
      );
    for (const family of Object.keys(families)) {
      const registry = drawingsByFamily[family];
      add("browse/" + family + "/", {
        family,
        families,
        rows: await Promise.all(
          rows.map(
            async ({
              id,
              label,
              aliases,
              description,
              features,
              uses,
              category,
            }) => ({
              id,
              label: label[lang],
              category,
              aliases: aliases[lang],
              terms: [
                id,
                Object.values(label),
                [aliases, description, features, uses].flatMap((record) =>
                  Object.values(record).flat(),
                ),
                category,
              ],
              leaf: registry[id],
              snippet: await highlight(
                'import vector from "@takazudo/zudo-vectors/styles/' +
                  family +
                  "/vectors/" +
                  id +
                  '"',
              ),
            }),
          ),
        ),
      });
    }
  }
  execFileSync(absolute("node_modules/.bin/zfb"), ["build"], {
    cwd: work,
    stdio: "inherit",
  });
  const dist = work + "/dist/";
  const assets = readdirSync(dist + "assets");
  assert.equal(assets.length, 1);
  assert.match(assets[0], /^styles-[\da-f]+\.css$/);
  // Keep the same portable tree for root and subdirectory hosts. Only copy public files.
  const link = '<link rel="stylesheet" href="/assets/' + assets[0] + '">';

  mkdirSync(out, { recursive: true });
  writeFileSync(
    out + "style.css",
    readFileSync(dist + "assets/" + assets[0], "utf8") +
      ["style", "home", "gallery", "exports", "articles"]
        .map((name) => readFileSync("site/" + name + ".css", "utf8"))
        .join("\n"),
  );
  const hashes = {};
  for (const { path, lang, family, base, recovery } of routes) {
    const html = readFileSync(dist + path + "index.html", "utf8");
    assert(html.includes(link), path);
    assert.doesNotMatch(
      html,
      /data-zfb-island|data-props=|<script type="module"/,
    );
    const relative = recovery ? (lang === "ja" ? "../../../" : "../../") : base;
    // WebKit starts the deferred client.js without waiting for style sheets.
    // It waits before theme.js, which blocks the parser, so styles go first.
    const result = html
      .replace(link, "")
      .replace(
        "<script ",
        '<link rel="stylesheet" href="' + relative + 'style.css"><script ',
      );
    if (!recovery)
      hashes[path] = createHash("sha256").update(result).digest("hex");
    const target = recovery ? path.slice(0, -"recovery/".length) : path;
    mkdirSync(out + target, { recursive: true });
    writeFileSync(
      out + target + (recovery ? "404.html" : "index.html"),
      result,
    );
  }
  const accents = (mode) =>
    "--spot:" +
    design.copper[mode] +
    ";" +
    design.prism.map((c, i) => "--p" + i + ":" + c[mode] + ";").join("");
  const dark =
    accents("dark") +
    Object.entries(darkColors)
      .map(([k, v]) => "--v" + k.slice(1) + ":" + v + ";")
      .join("");
  writeFileSync(
    out + "colors.css",
    `html{${accents("light")}}html[data-theme=dark]{${dark}}@media(prefers-color-scheme:dark){html:not([data-theme]){${dark}}}html.mono{--vector-mono:currentColor}@media(forced-colors:active){html{--vector-mono:currentColor}}`,
  );
  const jpeg = readFileSync("site/" + imagePath);
  assert.equal(createHash("sha256").update(jpeg).digest("hex"), imageDigest);
  mkdirSync(out + "og", { recursive: true });
  writeFileSync(out + imagePath, jpeg);
  mkdirSync(out + "fonts/jost", { recursive: true });
  for (const name of ["jost-variable.woff2", "PROVENANCE.json", "OFL.txt"])
    copyFileSync("site/fonts/jost/" + name, out + "fonts/jost/" + name);
  for (const name of [
    "lettering-worker.js",
    "lettering-OFL.txt",
    "lettering-PROVENANCE.json",
    "lettering-NOTICES.txt",
  ])
    copyFileSync(moduleDir + "/" + name, out + name);
  copyFileSync("site/brand.svg", out + "brand.svg");
  copyFileSync("site/theme.js", out + "theme.js");
  writeFileSync(
    out + "banking-swallow.svg",
    markup(docArt["rounded/banking-swallow"]),
  );
  writeFileSync(
    out + "client.js",
    buildSync({
      stdin: {
        contents: ["client", "exports", "home", "gallery", "articles", "router"]
          .map((name) => 'import "./' + name + '.js";')
          .join("\n"),
        resolveDir: absolute("site"),
      },
      alias: {
        "#lettering": absolute(moduleDir, "lettering.js"),
        "#editor": absolute(moduleDir, "svg.js"),
      },
      bundle: true,
      write: false,
      format: "iife",
      minify: true,
      define: {
        comparisons: JSON.stringify(comparisons),
        hashes: JSON.stringify(hashes),
        subjectMetadata: JSON.stringify(
          rows.map(({ id, label, category, createdDate, updatedDate }) => ({
            id,
            label,
            category,
            createdDate,
            updatedDate,
          })),
        ),
        familyMetadata: JSON.stringify(families),
      },
    }).outputFiles[0].contents,
  );
}
