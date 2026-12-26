import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import design from "./design.json" with { type: "json" };
import { subjects, catalog } from "./source.js";
import { markup } from "./markup.js";

// Compare every static projection in one ink, then verify the full palette and geometry.
function pixels(svg) {
  return new Resvg(svg, {
    fitTo: { mode: "width", value: 96 },
    font: { loadSystemFonts: false },
  }).render().pixels;
}

export async function checkCatalog(
  root,
  fixture = process.argv.includes("--fixture"),
) {
  const expectedCatalog = await catalog(fixture);
  assert.equal(subjects.length, 200);
  const client = readFileSync(root + "/client.js", "utf8");
  const comparisons = subjects.map(({ id }) => {
    const bytes = readFileSync(root + "/compare/" + id + ".json");
    const digest = createHash("sha256").update(bytes).digest("hex");
    assert(client.includes(digest), "missing comparison digest for " + id);
    const resource = JSON.parse(bytes);

    assert.deepEqual(
      Object.keys(resource.drawings),
      Object.keys(design.families),
    );
    return resource.drawings;
  });
  for (const family of Object.keys(design.families)) {
    const pages = ["", "ja/"].map((prefix) => {
      const html = readFileSync(
        root + "/" + prefix + "browse/" + family + "/index.html",
        "utf8",
      );
      const rows = Array.from(
        html.matchAll(/<a id="row-([^"]+)"[^>]*>(<svg.*?<\/svg>)/gs),
      );
      const samples = Array.from(
        html.matchAll(/<div class="sample">(<svg.*?<\/svg>)/gs),
      );
      // The inspector exports these leaves directly. The grid, detail, and
      // comparison resource must agree even when geometry looks similar.
      const leaves = Array.from(
        html.matchAll(/data-leaf="([^"]+)"/g),
        ([, value]) =>
          JSON.parse(
            value
              .replaceAll("&quot;", '"')
              .replaceAll("&lt;", "<")
              .replaceAll("&gt;", ">")
              .replaceAll("&amp;", "&"),
          ),
      );
      assert.equal(leaves.length, 200);
      assert.equal(rows.length, 200);
      assert.equal(samples.length, 200);
      return { rows, samples, leaves };
    });
    for (const [index, { id }] of subjects.entries()) {
      const leaf = expectedCatalog[family][id];
      assert.deepEqual(
        comparisons[index][family],
        JSON.parse(JSON.stringify(leaf)),
      );
      const expected = pixels(markup(leaf, "mono"));
      for (const { rows, samples, leaves } of pages) {
        assert.equal(leaves[index].family, family);
        assert.equal(leaves[index].id, id);
        assert.deepEqual(leaves[index], comparisons[index][family]);
        assert.equal(rows[index][1], id);
        for (const svg of [rows[index][2], samples[index][1]]) {
          const mono = svg
            .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
            .replace(
              /var\(--vector-mono,var\(--v[0-9a-f]+,#[0-9a-f]+\)\)/g,
              "currentColor",
            )
            .replace(
              /width="\d+" height="\d+"/,
              `width="${leaf.width}" height="${leaf.height}"`,
            );
          assert(!mono.includes("var("), family + "/" + id);
          assert(expected.equals(pixels(mono)), family + "/" + id);
        }
      }
    }
  }
  console.log("EN/JA row and detail raster parity passed for 2000 cells");
}
