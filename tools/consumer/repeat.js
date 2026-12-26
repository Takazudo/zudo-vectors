// A synthetic leaf exercises the installed resolver without registering
// another subject in the fixture archive or weakening package admission.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium, firefox, webkit } from "playwright";
import { geometry, toSVG } from "@takazudo/zudo-vectors/svg";

const leaf = JSON.parse(readFileSync("repeat.json"));
const bundle = await build({
  stdin: {
    contents: 'export {geometry,toSVG} from "@takazudo/zudo-vectors/svg"',
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "vectors",
  write: false,
});
for (const engine of [chromium, firefox, webkit]) {
  const browser = await engine.launch({
    executablePath: engine === chromium ? process.env.CHROMIUM_PATH : undefined,
  });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    for (const parameters of [
      {},
      { dashLength: 1, gapLength: 1 },
      { dashLength: 32, gapLength: 32, thickness: 12, radius: 40 },
      { dashLength: 7.5, gapLength: 3.49 },
    ]) {
      const actual = await page.evaluate(
        ({ leaf, parameters }) => {
          const svg = vectors.toSVG(leaf, { parameters });
          const image = new DOMParser().parseFromString(
            svg,
            "image/svg+xml",
          ).documentElement;
          document.body.replaceChildren(document.importNode(image, true));
          const rectangles = [...document.querySelectorAll("rect")].map((r) => {
            const { x, y, width, height } = r.getBBox();
            return [x, y, width, height];
          });
          return {
            svg,
            rectangles,
            record: vectors.geometry(leaf, parameters),
          };
        },
        { leaf, parameters },
      );
      const record = geometry(leaf, parameters);
      assert.deepEqual(actual.record, record);
      assert.equal(actual.svg, toSVG(leaf, { parameters }));
      assert.deepEqual(
        actual.rectangles,
        record.nodes
          .filter((n) => n.kind === "rect")
          .map(({ x, y, width, height }) => [x, y, width, height]),
      );
    }
    console.log("Synthetic repeat", engine.name(), browser.version());
  } finally {
    await browser.close();
  }
}
