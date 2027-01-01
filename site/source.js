import { reviewedOutlines } from "../tools/package/glyphs.js";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { datedSubjects } from "../tools/package/dates.js";
import registered from "../contract/subjects.json" with { type: "json" };
import { families, resolve } from "../tools/contract/geometry.js";
import { arcLeaf } from "../tools/contract/arc-fixture.js";
import { projectLabel } from "../tools/review/lettering/replay.js";
import { scene, textLines, checkText } from "../tools/review/render.js";
import design from "./design.json" with { type: "json" };

export const subjects = datedSubjects(registered);
export const names = design.families;
assert.deepEqual(Object.keys(names), families);
export const fixtureRoot = "evidence/site-fixture/";
export const productionRoot = "evidence/site/";
export function requireAdmission() {
  assert(
    existsSync("contract/admitted.json"),
    "HOLD: admitted drawings required",
  );
  const result = JSON.parse(
    execFileSync("python3", ["-B", "tools/check.py"], {
      encoding: "utf8",
      maxBuffer: 4_000_000,
    }),
  );
  assert.equal(
    result.admitted,
    subjects.length * families.length,
    "HOLD: incomplete admission",
  );
}

// Keep just the default drawing. Convert the measured text paths into data,
// never HTML. The renderer accepts only numeric transforms and path strings.
export function project(r, fixture = false) {
  const { id, family, width, height, viewBox, matrix, palette } = r;
  const plan = r.regions.text?.arc ? checkText(r) : null;
  const nodes = r.nodes.flatMap((n) => {
    if (n.kind !== "text") return [n];
    if (plan) return projectLabel(n, plan);
    if (!n.text.trim()) return [];
    return textLines(n, r).map(({ transform, ink }) => {
      const paths = Array.from(
        ink.outlines.matchAll(/<path +d="([MLCQZ0-9e+. -]+)"\/>/g),
        (m) => m[1],
      );
      assert(
        paths.length && paths.length === ink.outlines.split("<path").length - 1,
        "Unexpected text geometry",
      );
      const { fill, stroke, strokeWidth, opacity } = n;
      return {
        kind: "glyphs",
        transform,
        paths,
        fill,
        stroke,
        strokeWidth,
        opacity,
      };
    });
  });
  return {
    id,
    family,
    width,
    height,
    viewBox,
    matrix,
    palette,
    nodes,
    ...(fixture ? { fixture: true } : {}),
  };
}

// Package JSON writes -0 as 0. Compare the two JSON trees without changing
// either input to geometry resolution or serializing away other differences.
export function assertCellMatch(packaged, staged, path = "cell") {
  if (packaged === staged) return; // Includes both signs of numeric zero.
  if (
    packaged === null ||
    staged === null ||
    typeof packaged !== "object" ||
    typeof staged !== "object"
  ) {
    assert.equal(packaged, staged, path);
    return;
  }
  assert.equal(
    Object.getPrototypeOf(packaged),
    Object.getPrototypeOf(staged),
    path,
  );
  const keys = Reflect.ownKeys(staged);
  assert.deepEqual(Reflect.ownKeys(packaged), keys, path);
  for (const key of keys)
    assertCellMatch(packaged[key], staged[key], path + "." + String(key));
}

export async function catalog(fixture) {
  if (!fixture) requireAdmission();
  const result = {};
  for (const family of families) {
    if (fixture) {
      const { strip } = await import("../tools/review/fixtures.js");
      const proof = resolve(...strip(family), { label: "" });
      result[family] = Object.fromEntries(
        subjects.map(({ id, width, height }) => {
          if (id === "stamp-circular" && process.argv.includes("--arc")) {
            const leaf = arcLeaf(family);
            return [
              id,
              {
                ...project(resolve(leaf.subject, leaf.cell), true),
                editable: leaf,
              },
            ];
          }
          const k = Math.min(width / proof.width, height / proof.height);
          const example =
            id === "label-price-tag" ? resolve(...strip(family)) : proof;
          const drawing = project(
            {
              ...example,
              id,
              width,
              height,
              viewBox: [0, 0, width, height],
              matrix: [
                k,
                0,
                0,
                k,
                (width - proof.width * k) / 2,
                (height - proof.height * k) / 2,
              ],
            },
            true,
          );
          if (id === "label-price-tag") {
            const [subject, cell] = strip(family);
            drawing.editable = {
              subject: { ...subject, width, height },
              cell: { ...cell, transform: drawing.matrix },
              outlines: reviewedOutlines(subject, example),
            };
          }
          return [id, drawing];
        }),
      );
    } else {
      const { resolve: load } = await import("../dist/build.js");
      const { geometry, toSVG } = await import("../dist/svg.js");
      const { subjects: metadata } = await import("../dist/metadata.js");
      assert.deepEqual(metadata, subjects);
      const leaves = await load({
        enabled: true,
        family,
        ids: subjects.map((s) => s.id),
      });
      assert.equal(leaves.length, subjects.length);
      const registry = Object.fromEntries(
        leaves.map((leaf) => [leaf.id, leaf]),
      );
      for (const subject of subjects) {
        const leaf = registry[subject.id];
        const cell = JSON.parse(
          readFileSync(
            "contract/staged/" + subject.id + "/" + family + ".json",
            "utf8",
          ),
        );
        assert.equal(leaf.id, subject.id);
        assert.equal(leaf.family, family);
        assert.deepEqual(leaf.subject, subject);
        assertCellMatch(leaf.cell, cell, subject.id + "/" + family);
        const expected = resolve(subject, cell);
        const drawing = geometry(leaf);
        assert.deepEqual(drawing, expected);
        const svg = scene(expected, "light", "color").replace(
          "<svg ",
          '<svg aria-hidden="true" focusable="false" ',
        );
        assert.equal(toSVG(leaf), svg);
        assert.equal(
          readFileSync(
            "dist/styles/" + family + "/vectors/" + subject.id + ".svg",
            "utf8",
          ),
          svg,
        );
        const projected = project(drawing);
        if (Object.values(subject.parameters).some((p) => p.type === "text"))
          projected.editable = leaf;
        registry[subject.id] = projected;
      }
      result[family] = registry;
    }
  }
  return result;
}
