import { launch } from "../tools/consumer/arc.js";
import { preview } from "./preview.js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const hits = [];
const server = preview(hits);
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const browser = await launch(process.env.ARC_ENGINE || "chromium");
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
  if (process.argv.includes("--arc")) {
    await p.goto(
      `http://127.0.0.1:${server.address().port}/demo/browse/rounded/?vector=stamp-circular#vector-stamp-circular`,
    );
    const panel = p.locator("article:visible .label-editor");
    await panel.locator(".label-preview svg").waitFor();
    assert(!hits.some((path) => path.endsWith("lettering-worker.js")));
    const save = p.locator("article:visible [data-act=save]");
    const first = panel.locator("[name=text]"),
      second = panel.locator("[name=innerText]");
    // Simulate a broken same-origin worker response. A failed edit clears
    // the preview and keeps export disabled. No navigation is needed to retry.
    await p.route(
      "**/lettering-worker.js",
      (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: "self.postMessage(null);",
        }),
      { times: 1 },
    );
    await first.fill("broken worker");
    await panel
      .locator('[role="alert"]')
      .filter({ hasText: "Lettering worker unavailable" })
      .waitFor({ timeout: 8000 });
    assert(await save.isDisabled());
    assert.equal(await panel.locator(".label-preview svg").count(), 0);
    const cold = p.waitForRequest((r) =>
      r.url().endsWith("/lettering-worker.js"),
    );
    await first.fill("cancelled");
    await cold;
    await first.fill("夏の特別販売".repeat(16));
    await second.fill("office AV か\u3099");
    assert(await save.isDisabled());
    async function wait(mode) {
      await p.waitForFunction(
        (mode) =>
          [...document.querySelectorAll(".label-editor")].some(
            (e) => e.offsetWidth && e.dataset.layout === mode,
          ),
        mode,
      );
    }
    await wait("tracks");
    await panel.getByRole("button").click();
    assert.equal(
      await panel
        .locator(".label-preview svg")
        .evaluate((e) => e.getBoundingClientRect().width),
      960,
    );
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      save.click(),
    ]);
    const svg = readFileSync(await download.path(), "utf8");
    assert(!/<text|<clipPath/.test(svg));
    assert(
      await panel.evaluate(
        (e, s) =>
          new DOMParser()
            .parseFromString(s, "image/svg+xml")
            .documentElement.isEqualNode(e.querySelector(".label-preview svg")),
        svg,
      ),
    );
    await first.fill("1\n2\n3\n4");
    await wait("box-fallback");
    assert.match(
      await panel.locator("small").first().textContent(),
      /hard-breaks/,
    );
    for (const field of [first, second]) {
      const raw = "ㄓ\u0301\u0301";
      await field.fill(raw);
      await wait("unrenderable");
      assert(await save.isDisabled());
      assert.equal(await field.inputValue(), raw);
      assert.match(
        await panel.locator('[role="alert"]').textContent(),
        /coincident-mark/,
      );
      assert.equal(await panel.locator(".label-preview svg").count(), 0);
      await field.fill(field === first ? "1\n2\n3\n4" : "ㄓ\u0301");
      await wait("box-fallback");
      assert(await save.isEnabled());
    }
    await second.fill("👋");
    await wait("unrenderable");
    assert(await save.isDisabled());
    assert.match(await panel.locator("output").textContent(), /👋/);
    await second.fill("OK");
    await wait("box-fallback");
    assert.equal(
      hits.filter((path) => path.endsWith("lettering-worker.js")).length,
      1,
    );
    console.log(
      "Arc editor loading, cancellation, native download, fallback and disabled export",
      browser.version(),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Edited multiline preview, enlargement, literal content and native download agree",
  );
} finally {
  await browser.close();
  server.close();
}
