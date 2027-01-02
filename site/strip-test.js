import assert from "node:assert/strict";
import { buildSync } from "esbuild";

// Exercise the actual exported browser package, including fractional heights
// and explicit sizes that the gallery's text-only editor doesn't expose.
export async function checkStripText(browser) {
  const { families } = await import("../dist/metadata.js");
  const { resolve } = await import("../dist/build.js");
  const leaves = await Promise.all(
    families.map(async (family) => {
      const [leaf] = await resolve({
        enabled: true,
        family,
        ids: ["highlight-bar"],
      });
      return leaf;
    }),
  );
  const page = await browser.newPage();
  try {
    await page.setContent('<p lang="ja">夏の特別販売</p>');
    await page.addScriptTag({
      content: buildSync({
        entryPoints: ["dist/svg.js"],
        platform: "browser",
        bundle: true,
        globalName: "pkg",
        write: false,
      }).outputFiles[0].text,
    });
    const count = await page.evaluate(async (leaves) => {
      await document.fonts.ready;
      const latin = "A".repeat(96);
      const japanese = "夏の特別販売".repeat(16);
      let checked = 0;
      // #151's eight inputs, additional fractional heights that fail with
      // a separate scale transform, and the two #79 thumbnail cases.
      for (const [height, text, width, explicit] of [
        [25, latin, 160, true],
        [31, latin, 480],
        [53.5, "Sale", 960],
        [61.5, "見本", 960],
        [18, japanese, 960, true],
        [33.5, japanese, 960],
        [31, japanese, 480],
        [57, "見本", 960, true],
        [16.5, japanese, 480, true],
        [30.5, japanese, 960, true],
        [40.5, japanese, 480, true],
        [18.5, japanese, 64],
        [41.5, "Hi", 160, true],
      ]) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = Math.round((width * height) / 300);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        async function pixels(root) {
          const img = new Image();
          const xml = new XMLSerializer().serializeToString(root);
          img.src = "data:image/svg+xml," + encodeURIComponent(xml);
          await img.decode();
          ctx.clearRect(0, 0, width, canvas.height);
          ctx.drawImage(img, 0, 0, width, canvas.height);
          return ctx.getImageData(0, 0, width, canvas.height).data;
        }
        for (const leaf of leaves) {
          const label = [leaf.family, height, width, text.slice(0, 6)].join(
            " ",
          );
          const svg = pkg.toSVG(leaf, {
            parameters: { height, text },
            size: explicit ? width : undefined,
          });
          const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
          const viewport = doc.querySelector('svg[overflow="hidden"]');
          if (!viewport || viewport.textContent !== text)
            throw Error("Missing text or guard " + label);
          // Keep ancestor transforms and remove only the surrounding artwork.
          for (
            let node = viewport;
            node.parentElement;
            node = node.parentElement
          )
            node.parentElement.replaceChildren(node);
          const hidden = await pixels(doc);
          viewport.setAttribute("overflow", "visible");
          const visible = await pixels(doc);
          if (hidden.some((v, i) => v !== visible[i]))
            throw Error("Strip raster mismatch " + label);
          viewport.setAttribute("overflow", "hidden");
          viewport.setAttribute("height", "0.1");
          const cut = await pixels(doc);
          if (!hidden.some((v, i) => i % 4 === 3 && v > cut[i]))
            throw Error("Strip crop did not remove ink " + label);
          checked++;
        }
      }
      return checked;
    }, leaves);
    assert.equal(count, 130);
    console.log("Edited highlight-bar clip and crop checks", count);
  } finally {
    await page.close();
  }
}
