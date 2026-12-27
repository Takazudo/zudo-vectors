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
    for (const real of [false, true])
      for (const malformed of [false, true])
        await startupRace(p.url(), malformed, real);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Edited multiline preview, enlargement, literal content and native download agree",
  );
} finally {
  await browser.close();
  server.close();
}

// Keep the first worker blocked or broken across the head script's fallback.
// Deterministic runs also exercise redundant mutations independently of settle.
async function startupRace(url, malformed, real) {
  const page = await browser.newPage({ colorScheme: "light" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (!real)
    await page.addInitScript(() => {
      const schedule = window.setTimeout;
      window.setTimeout = function (fn, ms, ...args) {
        if (ms === 10000 && document.currentScript?.src.endsWith("/theme.js")) {
          window.settleStartup = fn;
          return 0;
        }
        return schedule.call(window, fn, ms, ...args);
      };
    });
  let requests = 0;
  // Delay dispatch after the real worker is ready. Holding its HTTP response
  // would leave the job queued, missing the in-flight cancellation branch.
  if (!malformed)
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (...args) {
        Worker.prototype.postMessage = send;
        window.releaseJob = () => send.apply(this, args);
      };
    });
  page.on("request", (r) => {
    if (r.url().endsWith("/lettering-worker.js")) requests++;
  });
  try {
    if (malformed)
      await page.route(
        "**/lettering-worker.js",
        (route) =>
          route.fulfill({
            contentType: "text/javascript",
            body: "self.postMessage(null);",
          }),
        { times: 1 },
      );
    await page.goto(url);
    const panel = page.locator("article:visible .label-editor");
    const preview = panel.locator(".label-preview svg");
    const input = panel.locator("[name=text]");
    const save = page.locator("article:visible [data-act=save]");
    await preview.waitFor();
    await Promise.all([
      page.waitForRequest("**/lettering-worker.js"),
      input.fill("夏の販売"),
    ]);
    if (malformed)
      await panel
        .locator('[role="alert"]')
        .filter({ hasText: "Lettering worker unavailable" })
        .waitFor({ timeout: 8000 });
    else await page.waitForFunction(() => !!window.releaseJob);
    async function closed() {
      assert.equal(requests, 1);
      assert.equal(
        await panel.getAttribute("data-layout"),
        malformed ? "unrenderable" : "loading",
      );
      assert.equal(await preview.count(), 0);
      assert(await save.isDisabled());
      assert.equal(await input.inputValue(), "夏の販売");
    }
    await closed();
    if (real) {
      assert(await page.evaluate(() => performance.now() < 10000));
      await page.waitForTimeout(10500);
    } else {
      await page.evaluate(() => {
        window.settleStartup();
        const root = document.documentElement;
        root.classList.remove("pending");
        root.dataset.theme = root.dataset.theme;
      });
      await page.waitForTimeout(400);
    }
    await closed();
    async function switchTheme(theme) {
      await page.emulateMedia({ colorScheme: theme });
      await page.waitForFunction(
        (value) => document.documentElement.dataset.theme === value,
        theme,
      );
      await page.waitForTimeout(400);
    }
    await switchTheme("dark");
    await closed();
    if (malformed) await input.fill("新しい販売");
    else await page.evaluate(() => window.releaseJob());
    async function download() {
      await preview.waitFor();
      assert(await save.isEnabled());
      assert(
        (await panel.locator("output").textContent()).includes(
          malformed ? "新しい販売" : "夏の販売",
        ),
      );
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        save.click(),
      ]);
      const svg = readFileSync(await file.path(), "utf8");
      assert(
        await preview.evaluate(
          (el, s) =>
            new DOMParser()
              .parseFromString(s, "image/svg+xml")
              .documentElement.isEqualNode(el),
          svg,
        ),
      );
      assert.equal(requests, malformed ? 2 : 1);
      return svg;
    }
    const dark = await download();
    await switchTheme("light");
    assert.notEqual(await download(), dark);
    await switchTheme("dark");
    assert.equal(await download(), dark);
    assert.deepEqual(errors, []);
    console.log(
      real ? "10s" : "forced",
      malformed ? "malformed" : "pending",
      requests,
      "worker requests, current palette downloads passed",
    );
  } finally {
    await page.close();
  }
}
