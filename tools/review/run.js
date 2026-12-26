import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  readFileSync,
  mkdirSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import {
  families,
  resolve,
  requireValue as check,
} from "../contract/geometry.js";
import { validate } from "../contract/validate.js";
import { fixtures } from "./fixtures.js";
import { layers, grammar, silhouette, compare, casesFor } from "./checks.js";
import { scene, raster, optics, papers } from "./render.js";

const [mode, out] = process.argv.slice(2);
check(
  ["fixtures", "stdin"].includes(mode) && out,
  "Use fixtures OUT or tools/staged.py --review OUT",
);
const digest = (data) => createHash("sha256").update(data).digest("hex");
const synthetic = mode === "fixtures";
const payload = synthetic ? null : JSON.parse(readFileSync(0, "utf8"));
const paintStates = {};
const intake = synthetic
  ? { checked: 0, admitted: 0, release: "HOLD" }
  : validate(payload, (r) => {
      grammar(r);
      const key = r.id + "--" + r.family;
      paintStates[key] = (paintStates[key] ?? 0) + 1;
    });
const subjects = new Map(payload?.subjects.map((s) => [s.id, s]));
const cells = synthetic
  ? fixtures()
  : payload.entries.map(([, c]) => [subjects.get(c.id), c]);
if (!synthetic)
  cells.sort(
    ([a, x], [b, y]) =>
      payload.subjects.indexOf(a) - payload.subjects.indexOf(b) ||
      families.indexOf(x.family) - families.indexOf(y.family),
  );
const summary = {
  scope: synthetic ? "synthetic" : (payload.assignment ?? "full"),
  ...intake,
  paintStates,
  binding: payload?.binding,
  head: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  node: process.version,
  cells: cells.length,
  renders: 0,
  failures: [],
  warnings: [],
};
mkdirSync(out);
const groups = new Map();
let previous, masks;
for (const [s, c] of cells) {
  const key = c.id + "--" + c.family;
  const folder = join(out, key);
  mkdirSync(folder);
  if (previous !== s.id) {
    previous = s.id;
    masks = new Map();
  }
  for (const name of ["id-" + s.id, "family-" + c.family]) {
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(key);
  }
  const input = digest(JSON.stringify([s, c]));
  for (const [label, values] of casesFor(s.parameters)) {
    try {
      const r = resolve(s, c, values);
      grammar(r);
      if (label === "default") {
        layers(r);
        const mask = silhouette(r);
        compare(mask, masks);
        masks.set(c.family, mask);
      }
      const results = [];
      const hasText = r.nodes.some((n) => n.kind === "text" && n.text.trim());
      for (const theme of Object.keys(papers))
        for (const paint of ["color", "mono"]) {
          const svg = scene(r, theme, paint);
          for (const size of ["native", 64, 160, 480, 960]) {
            const w = size === "native" ? r.width : size;
            for (const surface of ["transparent", theme]) {
              const image = raster(
                svg,
                w,
                papers[surface],
                size === "native" && surface === "transparent",
              );
              check(
                image.width === w && Math.abs(image.height - w / r.aspect) <= 1,
                "Raster dimensions",
              );
              const coverage =
                surface === "transparent" ? optics(r, image) : null;
              const pixels = image.pixels;
              const hash = digest(pixels);
              if (surface === theme && size === 160 && hasText) {
                const blank = scene(
                  { ...r, nodes: r.nodes.filter((n) => n.kind !== "text") },
                  theme,
                  paint,
                );
                const before = raster(blank, w, papers[theme], false).pixels;
                let change = 0;
                for (let i = 0; i < pixels.length; i += 4) {
                  if (
                    Math.max(
                      ...[0, 1, 2].map((k) =>
                        Math.abs(pixels[i + k] - before[i + k]),
                      ),
                    ) >= 24
                  )
                    change++;
                }
                if (change < 4)
                  summary.warnings.push({
                    key,
                    label,
                    theme,
                    paint,
                    error: "Text barely visible at 160",
                  });
              }
              results.push([
                theme,
                paint,
                size,
                surface,
                image.width,
                image.height,
                coverage,
                hash,
              ]);
              if (
                (size === 160 && surface === theme) ||
                (size === 480 &&
                  surface === "transparent" &&
                  theme === "light" &&
                  paint === "color")
              ) {
                writeFileSync(
                  join(
                    folder,
                    [label, theme, paint, surface].join("-") + ".png",
                  ),
                  image.asPng(),
                );
              }
            }
          }
        }
      appendFileSync(
        join(folder, "matrix.jsonl"),
        JSON.stringify({
          input,
          label,
          values: r.values,
          effective: r.effective,
          viewBox: r.viewBox,
          anchors: r.anchors,
          regions: r.regions,
          results,
        }) + "\n",
      );
      summary.renders += results.length;
    } catch (error) {
      summary.failures.push({ key, label, error: error.message });
      break;
    } finally {
      // Give native raster buffers a chance to finalize between cases,
      // including failed ones. A microtask alone won't turn the event loop.
      await setImmediate();
    }
  }
}
const links = [
  '<li><a href="summary.json">Failures and optical warnings</a></li>',
];
for (const [group, keys] of groups) {
  links.push(`<li><a href="${group}.html">${group}</a></li>`);
  const rows = keys
    .map(
      (key) =>
        `<section><a href="${key}/matrix.jsonl">${key}</a><div>${["light", "dark"].flatMap((theme) => ["color", "mono"].map((p) => `<img alt="${theme} ${p}" src="${key}/default-${theme}-${p}-${theme}.png">`)).join("")}<a href="${key}/default-light-color-transparent.png">RGBA</a></div></section>`,
    )
    .join("");
  writeFileSync(
    join(out, group + ".html"),
    `<!doctype html><meta charset="utf-8"><title>${group}</title><style>body{font:16px system-ui}section{break-inside:avoid;border-top:1px solid;padding:10px}img{vertical-align:middle}</style><h1>${summary.scope} / ${group}</h1>Light color, mono · Dark color, mono${rows}`,
  );
}
writeFileSync(
  join(out, "index.html"),
  `<!doctype html><title>Review</title><h1>${summary.scope} / HOLD / ${summary.failures.length} failures / ${summary.warnings.length} warnings</h1><ul>${links.join("")}</ul>`,
);
writeFileSync(
  join(out, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
console.log(JSON.stringify({ ...summary, warnings: summary.warnings.length }));
if (summary.failures.length) process.exitCode = 1;
