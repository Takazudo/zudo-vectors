import { paintCheck } from "../review/render.js";
import { gridCheck } from "./grid.js";
import { combinations } from "./controls.js";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  families,
  fields,
  keys,
  number,
  string,
  requireValue as check,
  resolve,
} from "./geometry.js";
import { inputs } from "./inputs.js";

const planDigest =
  "298b2d26d698a8b44240db6de7ec2a0397f8be94eeb94a8a20fb023645f2ae3b";
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  return value;
}
function digest(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function metadata(s) {
  fields(
    s,
    "id category width height connections name description aliases features uses parameters",
  );
  check(/^[a-z][a-z0-9-]*$/.test(string(s.id)), "Subject ID");
  string(s.category);
  for (const v of [s.width, s.height]) number(v, 1, 10000);
  check(
    Array.isArray(s.connections) && s.connections.length > 0,
    "Connections",
  );
  const seen = new Set();
  for (const c of s.connections) {
    check(Array.isArray(c) && [1, 3].includes(c.length), "Connection");
    const [k, ...coords] = c;
    string(k);
    keys({ [k]: true });
    check(!seen.has(k), "Duplicate anchor");
    seen.add(k);
    coords.forEach((v) => number(v, 0, 100));
  }
  for (const key of ["name", "description", "aliases", "features", "uses"]) {
    fields(s[key], "en ja");
    for (const v of Object.values(s[key])) {
      if (["name", "description"].includes(key)) string(v);
      else {
        check(Array.isArray(v) && v.length && v.length <= 64, key);
        v.forEach((x) => string(x));
      }
    }
  }
  check(
    isDeepStrictEqual(s.parameters, inputs(s.id, s.width, s.height)),
    "Parameter schema " + s.id,
  );
  return s;
}
export function plan(subjects) {
  check(
    Array.isArray(subjects) && subjects.length === 200,
    "Expected 200 subjects",
  );
  const rows = subjects.map((s) => {
    const { id, category, width, height, parameters, connections } =
      metadata(s);
    return [id, category, width, height, Object.keys(parameters), connections];
  });
  check(digest(rows) === planDigest, "Fixed plan mismatch");
  check(
    digest(subjects) ===
      "3cb37018a67870bdda060adac5cb37831480d994f5ef54dc6d3910a42f4127e2",
    "Catalog registration mismatch",
  );
  return subjects;
}

export function expected(subjects, assignment) {
  if (assignment !== undefined)
    check(/^V0(0[1-9]|[1-3][0-9]|40)$/.test(string(assignment)), "Assignment");
  const n = assignment ? Number(assignment.slice(1)) : 0;
  const start = Math.floor((n - 1) / 2) * 10;
  const tones = n
    ? n % 2
      ? families.slice(0, 5)
      : families.slice(5)
    : families;
  const rows = n ? subjects.slice(start, start + 10) : subjects;
  return new Map(
    rows.flatMap((s) => tones.map((f) => [s.id + "/" + f + ".json", [s, f]])),
  );
}

function samples(spec) {
  const min = {},
    max = {},
    edges = [];
  for (const [k, p] of Object.entries(spec)) {
    const choices =
      p.values ??
      (p.type === "boolean"
        ? [false, true]
        : p.type === "text"
          ? ["", "長".repeat(p.max)]
          : p.type === "color"
            ? ["#ffffff", "#000000"]
            : [p.min, p.max]);
    min[k] = choices[0];
    max[k] = choices.at(-1);
    for (const v of choices) edges.push({ [k]: v });
  }
  return edges.concat([min, max]);
}
export function inspect(expectedCells, entries, checkGeometry) {
  const remaining = new Map(expectedCells),
    seen = new Set(),
    review = [];
  for (const [path, cell] of entries) {
    try {
      check(remaining.has(path), "Duplicate or unexpected path");
      const [s, f] = remaining.get(path);
      remaining.delete(path);
      check(cell.family === f, "Wrong family");
      for (const values of samples(s.parameters)) resolve(s, cell, values);
      const paint = paintCheck();
      for (const values of combinations(s.parameters, f === "pixel")) {
        const result = resolve(s, cell, values);
        if (f === "pixel") gridCheck(result);
        try {
          paint(result);
        } catch (error) {
          throw new Error(error.message + " at " + JSON.stringify(values), {
            cause: error,
          });
        }
        checkGeometry?.(result);
      }
      const geometry = resolve(s, cell)
        .nodes.filter((n) => n.kind !== "text")
        .map(({ fill, stroke, strokeWidth, opacity, ...shape }) => shape);
      const fingerprint = digest(canonical([s.id, geometry]));
      check(!seen.has(fingerprint), "Repeated geometry across tones");
      seen.add(fingerprint);
      review.push([path, digest([s, cell])]);
    } catch (error) {
      throw new Error(path + " — " + error.message, { cause: error });
    }
  }
  check(
    !remaining.size,
    "Missing " +
      remaining.size +
      " cells including " +
      remaining.keys().next().value,
  );
  return review.sort(([a], [b]) => (a < b ? -1 : 1));
}

export function checkAdmission(admitted, binding, receipts) {
  check(
    binding && isDeepStrictEqual(admitted, { binding, receipts }),
    "Stale or unbound admission",
  );
}
export function validate(
  { subjects, assignment, entries, binding, admitted = [] },
  checkGeometry,
) {
  const full = plan(subjects);
  const receipts = inspect(expected(full, assignment), entries, checkGeometry);
  if (!Array.isArray(admitted) || admitted.length) {
    check(!assignment, "Partial admission");
    checkAdmission(admitted, binding, receipts);
    return status(receipts, admitted.receipts, assignment);
  }
  return status(receipts, [], assignment);
}

export function status(receipts, admitted, assignment) {
  check(Array.isArray(admitted), "Admission list");
  if (admitted.length) {
    check(
      !assignment &&
        receipts.length === 2000 &&
        isDeepStrictEqual(receipts, admitted),
      "Admission mismatch",
    );
  }
  return {
    planned: 2000,
    checked: receipts.length,
    admitted: admitted.length,
    release: "HOLD",
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const payload = JSON.parse(readFileSync(0, "utf8"));
  console.log(
    JSON.stringify({ ...validate(payload), binding: payload.binding }),
  );
}
