// Exercise the sibling package task's isolated probes. Never read staged art
// or use the fixture to satisfy package, gallery or deployment admission.
import { buildSync } from "esbuild";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { Resvg } from "@resvg/resvg-js";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { names, project } from "./source.js";
import { markup } from "./markup.js";

const dist = resolve(process.argv[2] ?? "evidence/package-probe/dist");
const pkg = JSON.parse(readFileSync(resolve(dist, "package.json")));
assert.equal(pkg.name, "@takazudo/zudo-vectors");
assert(pkg.private && pkg.version === "0.0.0-fixture.0");
const moduleAt = (name) =>
  import(pathToFileURL(resolve(dist, name + ".js")).href);
const { resolve: load } = await moduleAt("build");
const { toSVG, geometry } = await moduleAt("svg");
const pixels = (svg) =>
  new Resvg(svg, { fitTo: { mode: "width", value: 480 } }).render().pixels;
const ids = ["probe-strip", "probe-tall"];
const checks = [];
let cases = 0;
for (const family of Object.keys(names)) {
  const leaves = await load({ enabled: true, ids, family });
  assert.deepEqual(
    leaves.map((l) => l.id),
    ids,
  );
  for (const leaf of leaves) {
    const drawing = project(geometry(leaf), true);
    assert.equal(drawing.width, 120);
    assert.equal(drawing.height, leaf.id === "probe-strip" ? 40 : 160);
    for (const theme of ["light", "dark"])
      for (const mode of ["mono", "color"]) {
        const svg = markup(
          drawing,
          mode === "mono" ? "mono" : theme,
        ).replaceAll("currentColor", theme === "light" ? "#332e28" : "#faf7f1");
        assert(
          pixels(svg).equals(pixels(toSVG(leaf, { theme, mode }))),
          [family, leaf.id, theme, mode].join(" "),
        );
        checks.push({ leaf, theme, mode });
        cases++;
      }
  }
}
assert.equal(cases, 80);
console.log("Package probe raster comparisons", cases);

// A default export must use the measured paths even in a browser that has
// no Noto installation. Deliberately make canvas measurement unavailable.
const browser = await chromium.launch();
try {
  const p = await browser.newPage();
  await p.addScriptTag({
    content: buildSync({
      entryPoints: [resolve(dist, "svg.js")],
      platform: "browser",
      bundle: true,
      globalName: "pkg",
      write: false,
    }).outputFiles[0].text,
  });
  const result = await p.evaluate((rows) => {
    CanvasRenderingContext2D.prototype.measureText = () => {
      throw Error("Unexpected live text measurement");
    };
    return rows.map(({ leaf, theme, mode }) =>
      window.pkg.toSVG(leaf, { theme, mode }),
    );
  }, checks);
  assert.deepEqual(
    result,
    checks.map(({ leaf, theme, mode }) => toSVG(leaf, { theme, mode })),
  );
  console.log("Browser and Node default SVG bytes match", result.length);
} finally {
  await browser.close();
}
