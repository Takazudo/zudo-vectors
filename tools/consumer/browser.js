import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { build } from "esbuild";
import { chromium } from "playwright";
import { resolve } from "@takazudo/zudo-vectors/build";
import { renderToString, islandRoot } from "@takazudo/zfb/zudo-react/server";
import { render } from "preact-render-to-string";
import { identity, preact, zudo } from "./frameworks.js";

const assets = new Map(),
  serverHits = [];
const server = createServer((req, res) => {
  const path = req.url.slice(1);
  serverHits.push(path);
  if (!assets.has(path)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    "content-type": path.endsWith(".js")
      ? "text/javascript"
      : path.endsWith(".svg")
        ? "image/svg+xml"
        : "text/html; charset=utf-8",
    "cache-control": path.endsWith(".html")
      ? "no-store"
      : "public,max-age=3600",
    "content-security-policy":
      "default-src 'none'; script-src 'self'; img-src 'self' data:",
  });
  res.end(assets.get(path));
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const report = {
  node: process.version,
  chromium: browser.version(),
  cases: {},
};
const sizes = (data) => ({
  raw: data.length,
  gzip: gzipSync(data).length,
  brotli: brotliCompressSync(data).length,
});
const base = "@takazudo/zudo-vectors/styles/";
const { subjects, fixture: synthetic } = JSON.parse(
  readFileSync("expected.json"),
);
const [first, second, third = first] = subjects.map((s) => s.id);
const assignments = [first, second, third, first];
const pkg = "@takazudo/zudo-vectors/";
const projection = [
  "svg",
  "geometry",
  "controls",
  "browser-scene",
  "lettering-replay",
].map((n) => pkg + n + ".js");
const main = "<button>Launch</button>";
const readme =
  '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Vectors</title>';
async function bundle(name, source, wanted) {
  const result = await build({
    stdin: { contents: source, resolveDir: process.cwd() },
    format: "esm",
    platform: "browser",
    bundle: true,
    minify: true,
    metafile: true,
    write: false,
  });
  const inputs = Object.keys(result.metafile.inputs);
  const modules = inputs
    .filter((path) => path.startsWith("node_modules/@takazudo/zudo-vectors/"))
    .map((path) => path.slice("node_modules/".length))
    .sort();
  assert.deepEqual(modules, wanted.sort());
  const bytes = result.outputFiles[0].contents;
  assets.set(name + ".js", bytes);
  return inputs;
}
async function fixture(name, config, ids = []) {
  assets.clear();
  const selected = await resolve(config);
  const graph = {};
  let markup = main;
  if (selected.length) {
    assert(selected.every((c) => c.family === config.family));
    const paths = selected.map((c) => base + c.family + "/vectors/" + c.id);
    assert.deepEqual(
      selected.map((c) => c.id),
      [...new Set(ids)].sort(),
    );
    const source = paths
      .map((path, i) => `import i${i} from "${path}"`)
      .join("\n");
    graph.app = await bundle(
      "app",
      source +
        `
   import {draw} from './vector.js'
   import {toSVG,toJSX} from '@takazudo/zudo-vectors/svg'
   const leaves=[${paths.map((_, i) => "i" + i)}]
   if(${synthetic}){
    const opts={parameters:{height:70,label:'{alert(1)} <script> 日本語'}};
    const markup=toSVG(i0,opts);
    if(!markup.includes('&lt;script&gt;')||markup.includes('<script>')||toJSX(i0,opts).includes('{alert'))throw Error('text escape')
    if(toSVG(i0).includes('<text'))throw Error('missing reviewed glyphs')
   }
   for(const id of ${JSON.stringify(ids)}){
    const leaf=leaves.find(l=>l.id===id)
    const el=draw(leaf);el.dataset.id=leaf.id;el.dataset.family=leaf.family
    document.querySelector('button').append(el)
   }`,
      [...projection, ...paths.map((p) => p + ".js")],
    );
  } else if (name === "external") {
    assets.set(
      "sample.svg",
      readFileSync(
        new URL(
          import.meta.resolve(base + "rounded/vectors/" + first + ".svg"),
        ),
      ),
    );
    markup += '<img alt="" src="sample.svg"><img alt="" src="sample.svg">';
  } else if (name === "hydrate") {
    markup +=
      '<div id="preact">' +
      render(preact()) +
      "</div>" +
      renderToString(islandRoot(zudo(), { identity }));
    graph.app = await bundle("app", "import './hydrate.js'", []);
  } else if (name === "switch") {
    for (const family of ["rounded", "folded"]) {
      const registry = base + family + "/registry";
      const all = Object.keys((await import(registry)).default);
      graph[family] = await bundle(
        family,
        `export {default} from "${registry}"`,
        [
          registry + ".js",
          ...all.map((k) => base + family + "/vectors/" + k + ".js"),
        ],
      );
    }
    await bundle("renderer", "export {draw} from './vector.js'", [
      ...projection,
    ]);
    assets.set(
      "app.js",
      Buffer.from(`import {draw} from './renderer.js';const ids=${JSON.stringify(assignments)};
  let revision=0;
  async function choose(load){
    const token=++revision
    const {default:registry}=await load()
    if(token!==revision)return
    const cells=ids.map(id=>registry[id])
    document.querySelector('button').replaceChildren('Launch',...cells.map(draw))
    document.querySelector('button').dataset.ids=cells.map(c=>c.id).join(',')
    document.body.dataset.family=cells[0].family
  }
  const rounded=()=>import('./rounded.js'), folded=()=>import('./folded.js')
  document.querySelector('button').onclick=()=>choose(document.body.dataset.family==='rounded'?folded:rounded)
  choose(rounded)`),
    );
  }
  if (assets.has("app.js"))
    markup += '<script type="module" src="app.js"></script>';
  assets.set("index.html", Buffer.from(readme + markup));
  const files = Object.fromEntries([...assets].map(([k, v]) => [k, sizes(v)]));
  const context = await browser.newContext();
  const page = await context.newPage(),
    errors = [],
    requests = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (["warning", "error"].includes(msg.type())) errors.push(msg.text());
  });
  page.on("request", (req) =>
    requests.push(new URL(req.url()).pathname.slice(1)),
  );
  page.on("requestfailed", (req) => errors.push(req.url()));
  page.setDefaultTimeout(5000);
  serverHits.length = 0;
  await page.goto("http://127.0.0.1:" + server.address().port + "/index.html");
  assert.deepEqual(errors, []);
  const button = page.getByRole("button", { name: "Launch", exact: true });
  await page.keyboard.press("Tab");
  assert(await button.evaluate((b) => b === document.activeElement));
  if (name === "switch") {
    await page.waitForSelector("body[data-family=rounded]");
    assert(!requests.includes("folded.js"));
    const initial = await button.innerHTML();
    for (const family of ["folded", "rounded"]) {
      await page.keyboard.press("Enter");
      await page.waitForSelector("body[data-family=" + family + "]");
      assert.equal(await button.locator("svg").count(), 4);
      assert.equal(
        (await button.innerHTML()) === initial,
        family === "rounded",
      );
      assert.equal(
        await button.getAttribute("data-ids"),
        assignments.join(","),
      );
    }
  } else if (name === "external") {
    assert(
      await page
        .locator("img")
        .evaluateAll(
          (images) =>
            images.length === 2 && images.every((i) => i.naturalWidth > 0),
        ),
    );
  } else if (name === "hydrate") {
    assert.equal(await page.locator("body").getAttribute("data-ready"), "true");
    assert.equal(await page.locator("svg[aria-hidden=true]").count(), 2);
  } else {
    assert.deepEqual(
      await page
        .locator("svg[aria-hidden=true]")
        .evaluateAll((nodes) =>
          nodes.map((n) => [n.dataset.id, n.dataset.family]),
        ),
      ids.map((id) => [id, config.family]),
    );
    if (ids.length) {
      const boxes = await page
        .locator("button svg")
        .evaluateAll((nodes) =>
          nodes.map((n) => [n.viewBox.baseVal.width, n.viewBox.baseVal.height]),
        );
      assert.deepEqual(
        boxes,
        ids.map((id) => {
          const s = subjects.find((s) => s.id === id);
          return [s.width, s.height];
        }),
      );
    }
  }
  const cold = [...requests],
    hits = serverHits.splice(0);
  assert.deepEqual(cold.slice().sort(), Object.keys(files).sort());
  assert.deepEqual(hits.sort(), Object.keys(files).sort());
  requests.length = 0;
  await page.goto(page.url());
  assert.deepEqual(serverHits, ["index.html"]);
  assert.deepEqual(errors, []);
  const totals = Object.fromEntries(
    ["raw", "gzip", "brotli"].map((unit) => [
      unit,
      Object.values(files).reduce((s, file) => s + file[unit], 0),
    ]),
  );
  const delta = Object.fromEntries(
    Object.entries(totals).map(([unit, value]) => [
      unit,
      value - (report.cases.absent?.totals[unit] ?? value),
    ]),
  );
  report.cases[name] = {
    totals,
    delta,
    graph,
    files,
    cold,
    warm: requests,
    warmServer: [...serverHits],
  };
  await context.close();
  console.log(name, cold);
}
try {
  // Prove an unused second leaf contributes zero output bytes even when imported.
  const keep = base + "rounded/vectors/" + first;
  const unused = base + "rounded/vectors/" + second;
  const shaken = await build({
    stdin: {
      contents: `import one from "${keep}"; import two from "${unused}"; export default one`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: "esm",
    platform: "browser",
    write: false,
    metafile: true,
  });
  const [output] = Object.values(shaken.metafile.outputs);
  assert.deepEqual(
    Object.keys(output.inputs).filter((p) => p.startsWith("node_modules/")),
    ["node_modules/" + keep + ".js"],
  );
  // The installed resolver must fail at the browser import, before loaders enter the graph.
  await assert.rejects(
    build({
      stdin: {
        contents:
          'import { resolve } from "@takazudo/zudo-vectors/build"; export { resolve };',
        resolveDir: process.cwd(),
      },
      platform: "browser",
      format: "esm",
      bundle: true,
      write: false,
      logLevel: "silent",
    }),
    ({ errors }) =>
      errors?.length === 1 &&
      errors[0].text === 'Could not resolve "@takazudo/zudo-vectors/build"',
  );
  for (const subpath of ["metadata", "validate", "svg"]) {
    report[subpath] = await bundle(
      subpath,
      `export * from "@takazudo/zudo-vectors/${subpath}"`,
      subpath === "svg"
        ? [...projection]
        : subpath === "metadata"
          ? [pkg + "metadata.js", pkg + "search.js"]
          : [pkg + "validate.js"],
    );
  }
  await fixture("absent");
  await fixture("disabled", { enabled: false });
  assert.deepEqual(report.cases.absent, report.cases.disabled);
  for (const [name, family, ids] of [
    ["single", "rounded", [first]],
    ["repeat", "rounded", [first, first]],
    ["selection", "rounded", assignments],
    ["switched", "folded", assignments],
  ])
    await fixture(name, { enabled: true, family, ids }, ids);
  for (const name of ["external", "switch", "hydrate"]) await fixture(name);
  writeFileSync("browser.json", JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  server.close();
}
