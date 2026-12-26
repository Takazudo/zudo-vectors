// Run from the isolated offline install or the synthetic site package test.
// Both policies apply to the whole document, including the worker itself.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, firefox, webkit } from "playwright";

export const launch = (name) =>
  ({ chromium, firefox, webkit })[name].launch({
    executablePath: process.env[name.toUpperCase() + "_PATH"],
  });
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function arcBrowser(browser, dist, leaves, csp) {
  const local = dist ? resolve(dist) : "@takazudo/zudo-vectors";
  const entry = dist ? pathToFileURL(local).href : local;
  const extension = dist ? ".js" : "";
  const { toSVG, toTSX } = await import(entry + "/svg" + extension);
  const { prepareSVG } = await import(entry + "/lettering" + extension);
  const worker = readFileSync(
    dist
      ? local + "/lettering-worker.js"
      : "node_modules/" + local + "/lettering-worker.js",
  );
  assert(worker.length < 25 * 1024 ** 2);
  const client = buildSync({
    stdin: {
      contents: `export {toSVG} from "${local}/svg${extension}"; export {prepareSVG} from "${local}/lettering${extension}"`,
      resolveDir: process.cwd(),
    },
    platform: "browser",
    format: "iife",
    globalName: "pkg",
    bundle: true,
    write: false,
  }).outputFiles[0].contents;
  assert(client.length < 256000);
  const requests = [];
  let fault = "";
  const server = createServer((req, res) => {
    const path = req.url;
    if (path === "/favicon.ico") return res.writeHead(204).end();
    requests.push(path);
    res.setHeader("content-security-policy", csp);
    res.setHeader("cache-control", "no-store");
    if (path === "/") {
      res.setHeader("content-type", "text/html");
      return res.end(
        '<!doctype html><meta charset="utf-8"><body><script src="/client.js"></script>',
      );
    }
    res.setHeader("content-type", "text/javascript");
    if (path === "/client.js") return res.end(client);
    if (path !== "/lettering-worker.js" || fault === "absent")
      return res.writeHead(404).end();
    if (fault.source) return res.end(fault.source);
    if (fault === "corrupt") {
      const bad = Buffer.from(worker);
      const i = bad.indexOf("T1RUTw");
      assert(i >= 0);
      bad[i] = 65;
      return res.end(bad);
    }
    res.end(worker);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const url = "http://127.0.0.1:" + server.address().port;
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url + "/")) errors.push(r.url());
  });
  try {
    await page.goto(url);
    const defaults = await page.evaluate(
      (leaves) => leaves.map((l) => window.pkg.toSVG(l)),
      leaves,
    );
    assert.deepEqual(
      defaults,
      leaves.map((l) => toSVG(l)),
    );
    assert.deepEqual(requests, ["/", "/client.js"]);
    // Both length failures must precede even the lazy worker request.
    for (const name of ["text", "innerText"]) {
      const opts = { parameters: { [name]: "𠮷".repeat(48) + "!" } };
      await assert.rejects(prepareSVG(leaves[0], opts), /Invalid text/);
      assert.equal(
        await page.evaluate(
          async ([leaf, opts]) => {
            try {
              await window.pkg.prepareSVG(leaf, opts);
              return false;
            } catch (error) {
              return error.message;
            }
          },
          [leaves[0], opts],
        ),
        "Invalid text",
      );
    }
    assert.deepEqual(requests, ["/", "/client.js"]);
    const cases = [];
    for (const i of [0, 1, 95, 96])
      for (const j of [0, 1, 95, 96])
        cases.push({
          text: "夏の特別販売".repeat(16).slice(0, i),
          innerText: "officeAV".repeat(12).slice(0, j),
        });
    cases.push(
      { text: "𠮷".repeat(48), innerText: "AV office" },
      { text: "か\u3099e\u0301!", innerText: "ㄓ\u0301" },
      { text: "x\u0301" },
      { text: "👋" },
      { innerText: "👋" },
      { text: "1\r\n\r\n2" },
      { text: "a\nb\nc\nd" },
      { text: "\n".repeat(96) },
      { text: "<&>{}", innerText: "夏。" },
    );
    const duplicate = "ㄓ\u0301\u0301";
    for (const field of ["text", "innerText"])
      for (const value of [
        duplicate,
        "ㄓ\u0301",
        "ㄓ\u0301ㄓ\u0301",
        "ㄓ\u0301\u0300",
        "か\u3099e\u0301 office",
      ])
        cases.push({ [field]: value });
    const inputs = cases.map((parameters, i) => [
      leaves[i % leaves.length],
      {
        parameters: { ...parameters, fontSize: [8, 14, 48][i % 3] },
        theme: i % 2 ? "dark" : "light",
        mode: i % 4 < 2 ? "mono" : "color",
      },
    ]);
    const guardSamples = [];
    for (const theme of ["light", "dark"])
      for (const mode of ["color", "mono"]) {
        const leaf = leaves.at(-1);
        const opts = {
          theme,
          mode,
          parameters: {
            text: "夏の特別販売".repeat(16),
            innerText: "夏の特別販売".repeat(16),
            color: "#ac3172",
          },
        };
        const { plan, svg, jsx } = await prepareSVG(leaf, opts);
        assert.equal(plan.mode, "tracks");
        assert.equal(jsx, toTSX({ ...leaf, lettering: plan }, opts));
        guardSamples.push(svg);
        inputs.push([leaf, opts]);
      }
    await guards(browser, guardSamples);
    const expected = [];
    for (const [leaf, options] of inputs) {
      const result = await prepareSVG(leaf, options);
      if (expected.length < 16)
        assert(result.svg && result.jsx && !result.svg.includes("<text"));
      for (const field of ["text", "innerText"]) {
        const raw = options.parameters[field];
        if (raw === duplicate) {
          assert.equal(result.plan.mode, "unrenderable");
          assert.equal(result.plan.reason, "coincident-mark");
          assert.equal(result.plan.field, field);
          assert(!result.svg && !result.jsx);
        } else if (raw?.includes("ㄓ") || raw?.includes("か"))
          assert(result.svg && result.jsx);
      }
      expected.push(digest(result));
    }
    const result = await page.evaluate(async (rows) => {
      const hashes = [],
        timings = [];
      // Supersede an edit during cold start, then require one worker request.
      const controller = new AbortController();
      const stale = window.pkg.prepareSVG(
        rows[0][0],
        { parameters: { text: "stale" } },
        controller.signal,
      );
      controller.abort();
      const result = await stale.then(
        () => false,
        (e) => e.name === "AbortError",
      );
      if (!result) throw Error("Cold cancellation failed");
      for (const [leaf, opts] of rows) {
        const time = performance.now();
        const prepared = await window.pkg.prepareSVG(leaf, opts);
        timings.push(performance.now() - time);
        const bytes = new TextEncoder().encode(JSON.stringify(prepared));
        const hash = await crypto.subtle.digest("SHA-256", bytes);
        hashes.push(
          Array.from(new Uint8Array(hash), (x) =>
            x.toString(16).padStart(2, "0"),
          ).join(""),
        );
      }
      return { hashes, timings };
    }, inputs);
    assert.deepEqual(result.hashes, expected);
    assert.deepEqual(requests.slice(2), ["/lettering-worker.js"]);
    const cancelled = await page.evaluate(async (leaf) => {
      const controller = new AbortController();
      const preparing = window.pkg.prepareSVG(
        leaf,
        { parameters: { text: "stale" } },
        controller.signal,
      );
      controller.abort();
      try {
        await preparing;
        return false;
      } catch (e) {
        return e.name === "AbortError";
      }
    }, leaves[0]);
    assert(cancelled);
    for (fault of ["corrupt", "absent", ""]) {
      await page.reload();
      const status = await page.evaluate(async (leaf) => {
        try {
          return (
            await window.pkg.prepareSVG(leaf, { parameters: { text: "again" } })
          ).plan.mode;
        } catch (e) {
          return e.message;
        }
      }, leaves[0]);
      assert.equal(
        status,
        fault === "corrupt"
          ? "font-integrity"
          : fault === "absent"
            ? "Lettering worker unavailable"
            : "arc",
      );
    }
    // Exercise the module worker event boundary under this page's real CSP.
    // Each failure rejects the active and waiting edits before the 60 s timer.
    await page.reload();
    const malformed = badReplies();
    const start = requests.length;
    let slowest = 0;
    for (const source of malformed) {
      fault = { source };
      const timed = await page.evaluate(async (leaf) => {
        const t = performance.now();
        let timeout;
        try {
          const tasks = ["active", "queued"].map((text) =>
            window.pkg.prepareSVG(leaf, { parameters: { text } }),
          );
          const results = await Promise.race([
            Promise.allSettled(tasks),
            new Promise((_, reject) => {
              timeout = setTimeout(
                () => reject(Error("Worker response left pending")),
                8000,
              );
            }),
          ]);
          return {
            elapsed: performance.now() - t,
            errors: results.map((r) =>
              r.status === "rejected" ? r.reason.message : "accepted",
            ),
          };
        } finally {
          clearTimeout(timeout);
        }
      }, leaves[0]);
      assert.deepEqual(
        timed.errors,
        Array(2).fill("Lettering worker unavailable"),
        source,
      );
      slowest = Math.max(slowest, timed.elapsed);
    }
    // The next valid edit starts one fresh worker on the same page. A second
    // valid edit must reuse it, with no late reply from a broken predecessor.
    fault = "";
    assert(
      await page.evaluate(async (leaf) => {
        for (const text of ["again", "second"]) {
          const result = await window.pkg.prepareSVG(leaf, {
            parameters: { text },
          });
          if (!result.svg || !result.jsx || result.plan.mode !== "arc")
            return false;
        }
        return true;
      }, leaves[0]),
    );
    assert.deepEqual(
      requests.slice(start),
      Array(malformed.length + 1).fill("/lettering-worker.js"),
    );
    console.log(
      "Malformed worker rejections and recovery",
      malformed.length,
      "slowest ms",
      slowest,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Arc",
      browser.version(),
      expected.length,
      "exact plan/SVG/JSX comparisons",
      worker.length,
      "bytes",
      result.timings[0],
      "ms cold",
      digest(expected),
    );
  } finally {
    await page.close();
    server.close();
  }
}
if (import.meta.main) {
  const leaves = JSON.parse(readFileSync("arc.json"));
  for (const name of (
    process.env.ARC_ENGINES || "chromium firefox webkit"
  ).split(" ")) {
    const browser = await launch(name);
    try {
      await arcBrowser(
        browser,
        null,
        leaves,
        "default-src 'none'; script-src 'self'; img-src 'self' data:",
      );
    } finally {
      await browser.close();
    }
  }
}

// Use a separate blank raster page. A data:image test URL is not permitted
// on the site CSP page. Production paths have no clip or external resources.
async function guards(browser, svgs) {
  const page = await browser.newPage();
  try {
    const sizes = [64, 160, 480, 960];
    const count = await page.evaluate(
      async ({ sizes, svgs }) => {
        let count = 0;
        for (const svg of svgs) {
          const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
          const glyphs = Array.from(
            doc.querySelectorAll("g[fill][transform]"),
            (g) => g.outerHTML,
          ).join("");
          if (!glyphs || doc.querySelector("clipPath,text,image"))
            throw Error("Expected numeric glyphs");
          for (const size of sizes) {
            async function render(overflow, width) {
              const src =
                '<svg xmlns="http://www.w3.org/2000/svg" width="' +
                size +
                '" height="' +
                size +
                '" viewBox="0 0 160 160"><svg x="10" y="10" width="' +
                width +
                '" height="140" viewBox="10 10 ' +
                width +
                ' 140" overflow="' +
                overflow +
                '">' +
                glyphs +
                "</svg></svg>";
              const image = new Image();
              image.src =
                "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
              await image.decode();
              const c = document.createElement("canvas");
              c.width = c.height = size;
              const ctx = c.getContext("2d");
              ctx.drawImage(image, 0, 0);
              return new Uint32Array(
                ctx.getImageData(0, 0, size, size).data.buffer,
              );
            }
            const open = await render("visible", 140),
              closed = await render("hidden", 140),
              cut = await render("hidden", 70);
            if (
              !open.some((v) => v) ||
              !open.every((v, i) => v === closed[i]) ||
              !open.some((v, i) => v !== cut[i])
            )
              throw Error("Guard comparison " + size);
            count++;
          }
        }
        return count;
      },
      { svgs, sizes },
    );
    assert.equal(count, sizes.length * svgs.length);
    console.log("Lettering guards and deliberate clips", count);
  } finally {
    await page.close();
  }
}

// Only fixed local fixtures are served by the loopback test server.
function badReplies() {
  const both = ["null", "undefined", "[]", "true", "42", "'wrong'", "{}"];
  const startup = [
    ...both,
    "{ready:1}",
    "{ready:'true'}",
    "{ready:true,error:'bad'}",
    "{error:{}}",
  ];
  const replies = [
    ...both,
    "{id:id+1,plan:{}}",
    "{id:String(id),plan:{}}",
    "{plan:{}}",
    "{id}",
    "{id,error:0}",
    "{id,plan:null}",
    "{id,plan:undefined}",
    "{id,plan:[]}",
    "{id,plan:true}",
    "{id,plan:{mode:'unrenderable'}}",
    "{id,plan:{mode:'arc'}}",
    "{id,plan:{},error:'bad'}",
    "{ready:true}",
  ];
  return [
    ...startup.map((payload) => "self.postMessage(" + payload + ");"),
    ...replies.map(
      (payload) =>
        "self.onmessage=({data:{id}})=>self.postMessage(" +
        payload +
        ");self.postMessage({ready:true});",
    ),
  ];
}
