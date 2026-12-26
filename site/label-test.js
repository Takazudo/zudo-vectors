import { chromium } from "playwright";
import { preview } from "./preview.js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const server = preview();
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const browser = await chromium.launch();
try {
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(
    `http://127.0.0.1:${server.address().port}/browse/rounded/?vector=label-price-tag#vector-label-price-tag`,
  );
  const editor = p.locator("article:visible .label-editor");
  const input = editor.locator("textarea").first();
  const text = "A<>&{x}\n夏の販売 é https://x.y";
  await input.fill(text);
  const output = await editor.locator("output").textContent();
  assert(output.includes(text));
  await editor.getByRole("button").click();
  assert.equal(
    await editor
      .locator(".label-preview > svg")
      .evaluate((s) => s.getBoundingClientRect().width),
    960,
  );
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.locator("article:visible [data-act=save]").click(),
  ]);
  const source = readFileSync(await file.path(), "utf8");
  assert(source.includes("&lt;") && !source.includes("<script"));
  assert(
    await editor.evaluate((el, source) => {
      const svg = new DOMParser().parseFromString(
        source,
        "image/svg+xml",
      ).documentElement;
      return (
        svg.isEqualNode(el.querySelector(".label-preview > svg")) &&
        Number(svg.getAttribute("width")) /
          Number(svg.getAttribute("height")) ===
          svg.viewBox.baseVal.width / svg.viewBox.baseVal.height
      );
    }, source),
  );
  await input.fill("");
  assert.deepEqual(errors, []);
  console.log(
    "Edited multiline preview, enlargement, literal content and native download agree",
  );
} finally {
  await browser.close();
  server.close();
}
