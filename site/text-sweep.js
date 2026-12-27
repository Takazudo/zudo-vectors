// Offline opt-in test with trusted staged.py output only. Never imports
// submitted code or writes to the staged catalog or admission ledger.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSync } from "esbuild";
import { chromium, firefox, webkit } from "playwright";
import assert from "node:assert/strict";
import subjects from "../contract/subjects.json" with { type: "json" };
import { preview } from "./preview.js";
import { families } from "../tools/contract/geometry.js";

const [file, engine] = process.argv.slice(2);
assert(
  process.argv.includes("--fixture"),
  "Run against the local fixture only",
);
const dist = "evidence/package-probe/dist";
const edits = ["夏\nあ", "特別販売\n夏の", "Sale\nSALE", "夏祭り"];
const cells = JSON.parse(readFileSync(file, "utf8"));
const leaves = subjects
  .filter((s) => Object.values(s.parameters).some((p) => p.type === "text"))
  .flatMap((subject) =>
    families.map((family) => {
      const cell = cells[subject.id + "/" + family + ".json"];
      assert.equal(cell.id, subject.id);
      assert.equal(cell.family, family);
      return { subject, cell, outlines: [] };
    }),
  );
assert.equal(leaves.length, 500);
async function download(browser, leaf) {
  const server = preview();
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 820 },
    });
    await page.goto(
      "http://127.0.0.1:" + server.address().port + "/ja/browse/rounded/",
    );
    // Inject only the data in memory. Use the built editor, serializer and save button.
    await page.evaluate(async (leaf) => {
      await document.fonts.ready;
      document.body.replaceChildren(
        window.r04.controls(
          { drawings: { chisel: { editable: leaf } } },
          "chisel",
          leaf.cell.id,
        ),
      );
    }, leaf);
    await page.locator("textarea[name=name]").fill("");
    await page.locator(".label-editor button").click();
    assert.equal(
      await page
        .locator(".label-preview > svg")
        .evaluate((e) => e.getBoundingClientRect().width),
      960,
    );
    const saved = [];
    for (const role of edits) {
      await page.locator("textarea[name=role]").fill(role);
      assert.equal((await page.locator("output").textContent()).trim(), role);
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("[data-act=save]").click(),
      ]);
      const svg = readFileSync(await file.path(), "utf8");
      assert(
        await page.evaluate(
          (svg) =>
            new DOMParser()
              .parseFromString(svg, "image/svg+xml")
              .documentElement.isEqualNode(
                document.querySelector(".label-preview > svg"),
              ),
          svg,
        ),
      );
      saved.push({ parameters: { name: "", role }, savedSVG: svg });
    }
    await page.close();
    return saved;
  } finally {
    server.close();
  }
}
const browser = await { chromium, firefox, webkit }[engine].launch();
try {
  const page = await browser.newPage();
  await page.setContent(
    '<p lang="ja" style="font: 24px sans-serif">特別販売 夏の あ</p>',
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.addScriptTag({
    content: buildSync({
      entryPoints: [resolve(dist, "svg.js")],
      bundle: true,
      platform: "browser",
      write: false,
      globalName: "pkg",
    }).outputFiles[0].text,
  });
  const chip = leaves.find(
    (l) => l.cell.id === "quote-attribution-chip" && l.cell.family === "chisel",
  );
  chip.saved = await download(browser, chip);
  const errors = [];
  let count = 0,
    memos = 0,
    downloads = 0,
    visibility = 0;
  for (let i = 0; i < leaves.length; i += 10) {
    const result = await page.evaluate(
      async ({ leaves, edits }) => {
        async function raster(svg, width, height, paper = false) {
          const image = new Image();
          image.src =
            "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (paper) {
            ctx.fillStyle = "#f7f6f3";
            ctx.fillRect(0, 0, width, height);
          }
          ctx.drawImage(image, 0, 0, width, height);
          return ctx.getImageData(0, 0, width, height).data;
        }
        const errors = [];
        let count = 0,
          memos = 0,
          downloads = 0,
          visibility = 0;
        for (const leaf of leaves) {
          const fields = Object.keys(leaf.subject.parameters).filter(
            (key) => leaf.subject.parameters[key].type === "text",
          );
          const cases = edits.map((text) => ({
            parameters: Object.fromEntries(fields.map((key) => [key, text])),
          }));
          if (
            leaf.cell.id === "note-memo-card" &&
            ["chisel", "fine-line", "rounded", "solid", "duotone"].includes(
              leaf.cell.family,
            )
          ) {
            const inputs = [
              "特別販売\n夏の",
              "夏\nあ",
              "夏の\n特別販売",
              "夏\n夏",
              "夏・秋\n冬・春",
              "SALE\n夏の",
              "SALE\nSpecial",
              "あ\nい",
              "夏の\n販売",
              "夏の\n販売\n見本",
              "夏\n\n冬",
              "A\nB",
              "夏の特別販売\n夏の特別販売",
            ];

            for (const text of inputs)
              for (const [header, body] of [
                [text, ""],
                ["", text],
                [text, text],
              ])
                cases.push({ parameters: { header, body }, memo: true });
          }
          cases.push(...(leaf.saved ?? []));
          for (const { parameters, memo, savedSVG } of cases) {
            const r = pkg.geometry(leaf, parameters);
            const svg = savedSVG ?? pkg.toSVG(leaf, { parameters });
            if (!svg.includes('overflow="hidden"')) throw Error("Missing clip");
            const parsed = new DOMParser().parseFromString(
              svg,
              "image/svg+xml",
            );
            if (
              savedSVG &&
              (Number(parsed.documentElement.getAttribute("width")) !==
                r.width ||
                Number(parsed.documentElement.getAttribute("height")) !==
                  r.height)
            )
              throw Error("Wrong download dimensions");
            const composed = r.nodes
              .filter((n) => n.kind === "text")
              .map((n) => n.text)
              .join("")
              .replaceAll("\n", "");
            if (
              [...parsed.querySelectorAll("text")]
                .map((n) => n.textContent)
                .join("") !== composed ||
              fields.some((k) => r.values[k] !== parameters[k])
            )
              throw Error("Changed content " + r.id);
            for (const width of memo || savedSVG
              ? [64, 160, r.width, 480, 960]
              : [64, 160]) {
              const height = Math.round(width / r.aspect);
              const a = await raster(svg, width, height),
                b = await raster(
                  svg.replaceAll('overflow="hidden"', 'overflow="visible"'),
                  width,
                  height,
                );
              let channels = 0,
                max = 0;
              for (let j = 0; j < a.length; j++)
                if (a[j] !== b[j]) {
                  channels++;
                  max = Math.max(max, Math.abs(a[j] - b[j]));
                }
              if (channels)
                errors.push({
                  id: r.id,
                  family: r.family,
                  parameters,
                  width,
                  channels,
                  max,
                });
              // Keep the checker’s 160px light-paper contrast gate per
              // input. A second, visible label must not mask a lost field.
              if (width === 160 && !memo && !savedSVG) {
                const full = await raster(svg, width, height, true);
                for (const field of fields) {
                  const blank = pkg.toSVG(leaf, {
                    parameters: { ...parameters, [field]: "" },
                  });
                  const other = await raster(blank, width, height, true);
                  let changed = 0;
                  for (let j = 0; j < full.length && changed < 4; j += 4)
                    if (
                      [0, 1, 2].some(
                        (k) => Math.abs(full[j + k] - other[j + k]) >= 24,
                      )
                    )
                      changed++;
                  if (changed < 4)
                    errors.push({
                      id: r.id,
                      family: r.family,
                      parameters,
                      field,
                      changed,
                    });
                  visibility++;
                }
              }
              if (savedSVG) downloads++;
              else if (memo) memos++;
              else count++;
            }
          }
        }
        return { errors, count, memos, downloads, visibility };
      },
      { leaves: leaves.slice(i, i + 10), edits },
    );
    count += result.count;
    memos += result.memos;
    downloads += result.downloads;
    visibility += result.visibility;
    errors.push(...result.errors);
  }
  console.log(
    JSON.stringify({
      engine,
      version: browser.version(),
      count,
      memos,
      downloads,
      visibility,
      unit: errors.filter((e) => e.max === 1).length,
      errors,
    }),
  );
  assert.equal(count, 4000);
  assert.equal(memos, 975);
  assert.equal(downloads, 20);
  assert.equal(visibility, 2440);
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}
