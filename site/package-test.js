import { reviewedOutlines } from "../tools/package/glyphs.js";
// Exercise the sibling package task's isolated probes. Never read staged art
// or use the fixture to satisfy package, gallery or deployment admission.
import { buildSync } from "esbuild";
import { arcBrowser, launch } from "../tools/consumer/arc.js";
import { arcLeaf } from "../tools/contract/arc-fixture.js";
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
for (const family of Object.keys(names)) {
  const leaf = arcLeaf(family);
  const projected = project(geometry(leaf), true);
  for (const theme of ["light", "dark"])
    for (const mode of ["mono", "color"]) {
      const svg = markup(
        projected,
        mode === "mono" ? "mono" : theme,
      ).replaceAll("currentColor", theme === "light" ? "#332e28" : "#faf7f1");
      assert(pixels(svg).equals(pixels(toSVG(leaf, { theme, mode }))), family);
    }
}
assert.equal(cases, 80);
console.log("Package probe raster comparisons", cases);

// A default export must use the measured paths even in a browser that has
// no Noto installation. Deliberately make canvas measurement unavailable.
const engine = process.argv[3] ?? "chromium";
const browser = await launch(engine);
console.log(engine, browser.version());
try {
  await arcBrowser(
    browser,
    dist,
    Object.keys(names).map(arcLeaf),
    readFileSync("site/_headers", "utf8").split("\n")[1].split(": ")[1],
  );
  const p = await browser.newPage();
  // Let Firefox resolve Japanese fallback before comparing ink. Cold
  // canvas metrics can describe a placeholder instead of the loaded face.
  await p.setContent(
    '<p lang="ja" style="font: 24px sans-serif">特別販売 夏の あ</p>',
  );
  await p.evaluate(async () => {
    await document.fonts.ready;
  });
  await p.addScriptTag({
    content: buildSync({
      entryPoints: [resolve(dist, "svg.js")],
      platform: "browser",
      bundle: true,
      globalName: "pkg",
      write: false,
    }).outputFiles[0].text,
  });
  // Live edits may use different installed fonts. Compare clipped and
  // unclipped pixels in this browser rather than assuming matching outlines.
  const sample = checks.find(
    (c) => c.leaf.id === "probe-strip" && c.leaf.family === "pixel",
  ).leaf;
  const edits = await p.evaluate(async (leaf) => {
    async function pixels(svg, w, h) {
      const image = new Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    }
    async function checkClip(svg, w, h, label) {
      const a = await pixels(svg, w, h);
      const b = await pixels(
        svg.replaceAll('overflow="hidden"', 'overflow="visible"'),
        w,
        h,
      );
      if (a.some((v, i) => v !== b[i]))
        throw Error("Clipped text at " + w + " " + label);
    }
    const results = [];
    for (const [label, height, tilt] of [
      ["夏の特別販売".repeat(16), 24],
      ["é".repeat(48), 80],
      ["<script>{} &\nURL https://x.y", 40],
      ["見本\nSALE", 80, 45],
      ["夏の特別販売".repeat(16), 80, -45],
    ]) {
      const copy = structuredClone(leaf);
      if (tilt) copy.cell.nodes.find((n) => n.kind === "text").tilt = tilt;
      const parameters = { height, label };
      const svg = pkg.toSVG(copy, { parameters });
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      const lines = [...doc.querySelectorAll("text")];
      if (
        !lines.length ||
        lines.map((n) => n.textContent).join("") !==
          label.replaceAll("\n", "") ||
        doc.querySelector("script")
      )
        throw Error("Missing span");
      if (
        tilt &&
        !lines.every((n) =>
          n.getAttribute("transform").startsWith("rotate(" + tilt + " "),
        )
      )
        throw Error("Missing tilt");
      const r = pkg.geometry(copy, parameters);
      if (r.values.label !== label) throw Error("Changed raw input");
      for (const w of [r.width, 64, 160, 480, 960]) {
        const h = Math.round(w / r.aspect);
        await checkClip(svg, w, h, label.slice(0, 4));
        results.push(w);
      }
    }
    // A 36-unit header on a 280×200 memo occupies just over eight
    // device pixels at 64×46. Probe the real export at its native aspect.
    const memo = {
      subject: {
        id: "probe-memo",
        width: 280,
        height: 200,
        connections: [],
        parameters: { header: { type: "text", min: 0, max: 96, default: "" } },
      },
      cell: {
        id: "probe-memo",
        family: "chisel",
        author: "Test",
        origin: "Memo header probe",
        license: "MIT",
        anchors: {},
        palette: { paper: "#f7f6f3", ink: "#332e28" },
        regions: { header: { kind: "text", box: [35, 25, 210, 36] } },
        nodes: [
          {
            kind: "rect",
            x: 0,
            y: 0,
            width: 280,
            height: 200,
            rx: 0,
            fill: "paper",
          },
          {
            kind: "text",
            region: "header",
            content: ["header"],
            fontSize: 24,
            fill: "ink",
          },
        ],
      },
      outlines: [],
    };
    for (const header of [
      "夏\nあ",
      "夏\n夏",
      "特別販売\n夏の",
      "夏の\n販売",
      "SALE\n夏の",
    ]) {
      const svg = pkg.toSVG(memo, { parameters: { header } });
      const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
      if (
        [...parsed.querySelectorAll("text")]
          .map((t) => t.textContent)
          .join("\n") !== header
      )
        throw Error("Missing memo header text");
      for (const w of [64, 160, 280, 480, 960]) {
        await checkClip(svg, w, Math.round((w * 200) / 280), header);
        results.push(w);
      }
    }
    // The role in a 260×64 attribution chip has 3.45 device pixels of
    // vertical space at width 64. Even an unwrapped 13px run can clip.
    const chip = structuredClone(memo);
    Object.assign(chip.subject, { width: 260, height: 64 });
    Object.assign(chip.cell.nodes[0], { width: 260, height: 64 });
    chip.cell.regions.header.box = [84, 35, 142, 14];
    chip.cell.nodes[1].fontSize = 13;
    for (const header of ["夏祭り", "夏\nあ", "特別販売\n夏の", "Sale\nSALE"]) {
      const svg = pkg.toSVG(chip, { parameters: { header } });
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      if (
        !svg.includes('overflow="hidden"') ||
        ![...doc.querySelectorAll("text")].every(
          (t) =>
            t.getAttribute("font-family") === "Noto Sans CJK JP, sans-serif",
        ) ||
        [...doc.querySelectorAll("text")]
          .map((t) => t.textContent)
          .join("\n") !== header
      )
        throw Error("Missing chip text or clip");
      for (const w of [64, 160, 260, 480, 960]) {
        await checkClip(svg, w, Math.round((w * 64) / 260), header);
        results.push(w);
      }
    }
    // A 300-unit strip projected to 64px can lose the entire hinted
    // top row at fractional heights. Check isolated alpha as well as RGB.
    const strip = structuredClone(memo);
    strip.subject.width = 300;
    strip.subject.parameters.height = {
      type: "number",
      min: 16,
      default: 32,
      max: 64,
    };
    Object.assign(strip.cell.nodes[0], {
      width: 300,
      height: { input: "height" },
    });
    const header = "夏の特別販売".repeat(16);
    for (const height of [18, 18.5, 22.5, 55]) {
      const y = height / 8;
      strip.cell.regions.header.box = [21, y, 258, height - 2 * y];
      strip.cell.nodes[1].fontSize = 0.64 * height;
      for (const w of [64, 160, 300, 480, 960]) {
        const h = Math.round((w * height) / 300);
        for (const size of [undefined, w]) {
          const svg = pkg.toSVG(strip, {
            parameters: { header, height },
            size,
          });
          const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
          const viewport = doc.querySelector("svg[overflow]");
          if (
            viewport?.getAttribute("overflow") !== "hidden" ||
            [...doc.querySelectorAll("text")]
              .map((t) => t.textContent)
              .join("") !== header
          )
            throw Error("Missing strip guard or text");
          const top = Number(viewport.getAttribute("y"));
          const bottom = top + Number(viewport.getAttribute("height"));
          if (
            top < 0 ||
            top < y - 300 / 64 ||
            bottom > height ||
            bottom > height - y + 300 / 64
          )
            throw Error("Guard exceeds raster allowance");
          doc.querySelector("rect").remove();
          const isolated = new XMLSerializer().serializeToString(doc);
          await checkClip(isolated, w, h, "strip " + height);
          if (w === 64 && height === 18.5) {
            const a = await pixels(isolated, w, h);
            viewport.setAttribute("height", "0.1");
            const cut = await pixels(
              new XMLSerializer().serializeToString(doc),
              w,
              h,
            );
            if (!a.some((v, i) => i % 4 === 3 && v > cut[i]))
              throw Error("Strip crop control did not remove ink");
          }
          results.push(w);
        }
      }
    }
    // The full inset already fits this unscaled Pixel edit. Moving
    // its viewport can shift a hinted row at 160px in Chromium.
    strip.cell.family = "pixel";
    strip.cell.regions.header.box = [22, 2, 256, 37];
    strip.cell.nodes[1].fontSize = 27.445;
    const single = pkg.toSVG(strip, {
      parameters: { height: 41.5, header: "Hi" },
      size: 160,
    });
    await checkClip(single, 160, 22, "unscaled strip");
    results.push(160);
    return results.length;
  }, sample);
  assert.equal(edits, 111);
  console.log("Browser edited text clip comparisons", edits);
  const faces = structuredClone(sample);
  const values = ["sans-serif", "serif", "monospace"];
  faces.subject.parameters.fontFamily = {
    type: "enum",
    values,
    default: "sans-serif",
  };
  faces.cell.nodes.find((n) => n.kind === "text").fontFamily = "fontFamily";
  faces.outlines = reviewedOutlines(faces.subject, geometry(faces));
  const projected = values.map((fontFamily) =>
    toSVG(faces, { parameters: { fontFamily } }),
  );
  const masks = projected.map(pixels);
  for (const [i, mask] of masks.entries())
    assert(!masks.slice(0, i).some((other) => mask.equals(other)));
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
  const replay = await p.evaluate(
    ({ leaf, values }) =>
      values.map((fontFamily) =>
        window.pkg.toSVG(leaf, { parameters: { fontFamily } }),
      ),
    { leaf: faces, values },
  );
  assert.deepEqual(replay, projected);
  console.log(
    "Distinct Noto face rasters replay without browser fonts",
    replay.length,
  );
} finally {
  await browser.close();
}
