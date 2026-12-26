// Compare independently built, local worktrees. Captures never enter a handoff.
import * as playwright from "playwright";
import { preview } from "./preview.js";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const [, , engine, reference] = process.argv;
assert.equal(
  execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: reference,
    encoding: "utf8",
  }).trim(),
  "3b94806b47a28afb730e543f965e0c4a33eb87e5",
);
assert.equal(
  execFileSync("git", ["status", "--short"], {
    cwd: reference,
    encoding: "utf8",
  }),
  "",
);
const child = spawn(
  process.execPath,
  [
    "--input-type=module",
    "-e",
    `import {preview} from "./site/preview.js";const s=preview().listen(0,"127.0.0.1",()=>process.send(s.address().port));`,
  ],
  { cwd: reference, stdio: ["ignore", "inherit", "inherit", "ipc"] },
);
const server = preview().listen(0, "127.0.0.1");
const [port] = await once(child, "message");
const out = "evidence/pairs/" + engine + "/";
mkdirSync(out, { recursive: true });
const log = [];
let browser;
try {
  browser = await playwright[engine].launch();
  for (const [i, width] of [1440, 921, 920, 761, 760, 390, 320].entries()) {
    const dark = i % 2 === 0,
      ja = i % 3 !== 1;
    const prefix = (i % 3 ? "/" : "/demo/") + (ja ? "ja/" : "");
    const options = {
      colorScheme: dark ? "dark" : "light",
      locale: ja ? "ja-JP" : "en-US",
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    };
    const contexts = await Promise.all(
      [port, server.address().port].map(async (port) => {
        const p = await browser.newPage(options);
        p.setDefaultTimeout(12000);
        return { p, base: "http://127.0.0.1:" + port + prefix };
      }),
    );
    for (const state of [
      "home",
      "comparison",
      "error",
      "gallery",
      "results",
      "empty",
      "detail",
      "guide",
      "concept",
      "api",
      "404",
    ]) {
      const pair = await Promise.all(
        contexts.map(async ({ p, base }, j) => {
          const id = j ? "label-price-tag" : "brush",
            key = j ? "vector" : "icon";
          const routes = {
            home: "",
            gallery: "browse/fine-line/",
            guide: "guide/",
            concept: "concept/",
            api: "api/",
            404: "browse/absent/",
            detail:
              "browse/fine-line/?" + key + "=" + id + "#" + key + "-" + id,
          };
          if (state in routes) await p.goto(base + routes[state]);
          if (state === "comparison") {
            await p.locator(".tile").first().click();
            await p.locator("#quick .choice").first().waitFor();
          }
          if (state === "error") {
            await p.keyboard.press("Escape");
            await p.route("**/compare/*.json", (r) =>
              r.fulfill({ status: 503, body: "" }),
            );
            await p.locator(".tile").nth(1).click();
            await p.locator("#quick .retry").waitFor();
            await p.unroute("**/compare/*.json");
          }
          if (state === "results" || state === "empty") {
            await p.fill(
              "#search",
              state === "results" ? id : "zzz-no-results",
            );
            await p.waitForSelector(
              state === "results" ? "#row-" + id + ".chosen" : ".empty",
            );
          }
          if (state === "detail")
            await p.locator("#" + key + "-" + id).waitFor();
          await p.evaluate(async () => {
            await document.fonts.ready;
            await new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            );
          });
          const metrics = await p.evaluate(() => {
            const data = {
              overflow: document.documentElement.scrollWidth - innerWidth,
            };
            for (const sel of [
              "header",
              ".brand",
              ".mosaic",
              ".tile",
              ".btn.primary",
              "#tools",
              ".results",
              ".item",
              "#details",
              "#gallery-detail[open]",
              "h1",
            ]) {
              const el = document.querySelector(sel);
              if (!el) continue;
              const { x, y, width, height } = el.getBoundingClientRect(),
                c = getComputedStyle(el);
              data[sel] = [
                x,
                y,
                width,
                height,
                c.fontFamily,
                c.fontSize,
                c.borderTopWidth,
                c.borderRightWidth,
                c.gridTemplateColumns,
                c.position,
              ];
            }
            return data;
          });
          await p.screenshot({
            path:
              out +
              width +
              "-" +
              state +
              "-" +
              (j ? "vectors" : "icons") +
              ".png",
            animations: "disabled",
          });
          return metrics;
        }),
      );
      log.push({ width, state, prefix, dark, pair });
      writeFileSync(out + "layout.json", JSON.stringify(log, null, 2));
      assert.equal(pair[1].overflow, 0);
      // Text lengths and the selected row change vertical scroll and row heights.
      for (const key of [
        "header",
        ".mosaic",
        ".tile",
        "#tools",
        ".results",
        "#details",
        ".item",
      ]) {
        const indices = ["header", ".mosaic", ".tile", "#details"].includes(key)
          ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
          : [0, 2, 4, 5, 6, 7, 8, 9];
        for (const i of indices)
          assert.equal(
            pair[1][key]?.[i],
            pair[0][key]?.[i],
            engine + " " + width + " " + state + " " + key + " metric " + i,
          );
      }
    }
    await Promise.all(contexts.map(({ p }) => p.close()));
    console.log(engine, width, log.length);
  }
} finally {
  await browser?.close();
  child.kill();
  server.close();
}
