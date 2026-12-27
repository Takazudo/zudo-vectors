import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { buildSync, transformSync } from "esbuild";
import { chromium } from "playwright";
import design from "./design.json" with { type: "json" };
import { root } from "./preview.js";
const id = "label-price-tag";
const resource = JSON.parse(readFileSync(root + "/compare/" + id + ".json"));
function pixels(source) {
  return new Resvg(source, { fitTo: { mode: "width", value: 72 } })
    .render()
    .asPng();
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("https://test.invalid/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<html lang="en"><body data-base="../../" data-family="prism"></body></html>',
    }),
  );
  await page.goto("https://test.invalid/demo/browse/prism/?q=label-price-tag");
  await page.addScriptTag({
    content: buildSync({
      entryPoints: ["site/exports.js"],
      bundle: true,
      write: false,
    }).outputFiles[0].text,
  });
  const cases = await page.evaluate(
    ({ resource, id }) => {
      const results = [];
      const root = document.documentElement;
      for (const theme of ["light", "dark"])
        for (const mono of [false, true])
          for (const family of Object.keys(resource.drawings)) {
            root.dataset.theme = theme;
            root.classList.toggle("mono", mono);
            const code = (format) =>
              window.r04.snippet(resource, family, id, format);
            const svg = code("SVG");
            const parsed = new DOMParser().parseFromString(
              svg,
              "image/svg+xml",
            );
            if (
              parsed.documentElement.localName !== "svg" ||
              parsed.querySelector("parsererror")
            )
              throw Error(family);
            results.push({
              family,
              theme,
              mono,
              svg,
              jsx: code("JSX"),
              tsx: code("TSX"),
              leaf: code("Import"),
            });
          }
      document.body.append(window.r04.controls(resource, "prism", id));
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value) => {
            window.copied = value;
          },
        },
      });
      return results;
    },
    { resource, id },
  );
  for (const { family, theme, mono, svg, jsx, tsx, leaf } of cases) {
    assert.match(svg, /width="160" height="56".*viewBox="0 0 160 56"/);
    assert(pixels(svg).length > 0);
    if (mono) assert.match(svg, /currentColor/);
    else assert.match(svg, /#[a-f0-9]{6}/i);
    assert.doesNotMatch(svg, /var\(/);
    assert.equal(
      leaf,
      `import vector from "@takazudo/zudo-vectors/styles/${family}/vectors/${id}";`,
    );
    for (const [loader, source] of [
      ["jsx", jsx],
      ["tsx", tsx],
    ]) {
      assert.doesNotMatch(source, /(stroke|fill)-[a-z]/);
      transformSync(source, { loader });
    }
    assert.match(
      tsx,
      /export function VectorLabelPriceTag[A-Za-z]+\(props: SVGProps<SVGSVGElement>\)/,
    );
  }
  await page.locator('[data-act="copy:Link"]').click();
  assert.equal(
    await page.evaluate(() => window.copied),
    "https://test.invalid/demo/browse/prism/?vector=label-price-tag&q=label-price-tag&mono=1#vector-label-price-tag",
  );
  const status = page.locator(".export-status");
  assert.equal(await status.textContent(), "Copied link");
  await page.evaluate(() => (document.documentElement.lang = "ja"));
  await page.locator('[data-act="copy:Link"]').click();
  assert.equal(await status.textContent(), "リンクをコピーしました");
  await page.evaluate(() => (document.documentElement.lang = "en"));
  await page.locator("summary").click();
  const example = cases.find(
    (c) => c.family === "prism" && c.theme === "dark" && c.mono,
  );
  assert.equal(await page.locator("pre").textContent(), example.svg);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-act="save"]').click(),
  ]);
  assert.equal(file.suggestedFilename(), "label-price-tag-prism.svg");
  assert.equal(readFileSync(await file.path(), "utf8"), example.svg);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw Error("denied");
    };
  });
  await page.locator(".action [data-act='copy:TSX']").click();
  assert.equal(
    await page
      .locator(".manual-copy")
      .evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    example.tsx,
  );
  await page.locator(".seg").getByText("TSX", { exact: true }).click();
  await page.evaluate(() => {
    document.documentElement.classList.remove("mono");
    document.documentElement.dataset.theme = "light";
  });
  const expectedColor = cases.find(
    (c) => c.family === "prism" && c.theme === "light" && !c.mono,
  );
  assert.equal(await page.locator("pre").textContent(), expectedColor.tsx);
  assert.equal(
    await page.locator(".manual-copy").inputValue(),
    expectedColor.tsx,
  );
  await page.evaluate(
    ({ resource, id }) => {
      document.body.replaceChildren(
        window.r04.controls(resource, "prism", id, true),
      );
    },
    { resource, id },
  );
  assert.deepEqual(
    await page
      .locator(".sizes svg")
      .evaluateAll((nodes) =>
        nodes.map((n) => Number(n.getAttribute("width"))),
      ),
    design.sizes,
  );
  assert.equal(
    await page.locator(".bottom a").getAttribute("href"),
    "https://test.invalid/demo/browse/prism/?vector=label-price-tag&q=label-price-tag#vector-label-price-tag",
  );
  console.log(
    "40 export projections passed, including download and clipboard fallback",
  );
} finally {
  await browser.close();
}
