import { paintCheck, checkText } from "../review/render.js";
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
  "d1216894c420ce2ac4592a2f2949b28b7d50c6a5e6fea93de7a379aaf51e801f";
const planned = 5000;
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
    Array.isArray(subjects) && subjects.length === 500,
    "Expected 500 subjects",
  );
  const rows = subjects.map((s) => {
    const { id, category, width, height, parameters, connections } =
      metadata(s);
    return [id, category, width, height, Object.keys(parameters), connections];
  });
  check(digest(rows) === planDigest, "Fixed plan mismatch");
  check(
    digest(subjects.slice(0, 200)) ===
      "3cb37018a67870bdda060adac5cb37831480d994f5ef54dc6d3910a42f4127e2",
    "Original 200 registrations changed",
  );
  check(
    digest(subjects.slice(0, 300)) ===
      "04ff17e8e6475624f7794b614b3c5e0eaa210d1f25729a4113c0e3f0ae6e340a",
    "First 300 registrations changed",
  );
  check(
    digest(subjects) ===
      "1375ea78407d91cb6ca615f87c549060751a401ef86b90f84b81c578105d411c",
    "Catalog registration mismatch",
  );
  return subjects;
}

export function expected(subjects, assignment) {
  if (assignment !== undefined)
    check(
      /^V(0(0[1-9]|[1-9][0-9])|100)$/.test(string(assignment)),
      "Assignment",
    );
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
// The profile fixes the four disjoint strips and corner boxes, all outside
// [52,348] x [52,248]. Only the cross coordinate and depth can vary with t.
// Check the actual expanded output independently of the writer's formula.
function verifyEdges({ nodes, effective, regions, anchors }) {
  const window = regions.window.box;
  check(
    isDeepStrictEqual(window, [52, 52, 296, 196]) &&
      isDeepStrictEqual(anchors["inner-corners"], window.slice(0, 2)),
    "Repeat window alignment",
  );
  const reserved = [window];
  for (const x of [14, 358])
    for (const y of [14, 260]) reserved.push([x, y, 28, 26]);
  const { thickness: t, dashLength: d, gapLength: g } = effective;
  const rectangles = nodes.filter((n) => n.kind === "rect");
  let checked = 4;
  for (const [axis, origin, span, offset] of [
    ["x", 42, 316, 14],
    ["x", 42, 316, 286 - t],
    ["y", 40, 220, 14],
    ["y", 40, 220, 386 - t],
  ]) {
    const horizontal = axis === "x";
    const [x, y, w, h] = horizontal
      ? [origin, offset, span, t]
      : [offset, origin, t, span];
    for (const [a, b, c, e] of reserved)
      check(
        x + w <= a || a + c <= x || y + h <= b || b + e <= y,
        "Repeat envelope collision",
      );
    reserved.push([x, y, w, h]);
    const row = rectangles.filter(
      (n) =>
        n[horizontal ? "y" : "x"] === offset &&
        n[axis] >= origin &&
        n[axis] < origin + span,
    );
    check(row.length > 0, "Missing dashes");
    let end = origin;
    for (const n of row) {
      check(
        n[horizontal ? "height" : "width"] === t &&
          n[horizontal ? "width" : "height"] === d &&
          (n === row[0] || n[axis] - end === g),
        "Dash size or spacing",
      );
      end = n[axis] + d;
      checked++;
    }
    const left = row[0][axis] - origin,
      right = origin + span - end;
    check(
      left >= g &&
        right >= left &&
        right - left <= 1 &&
        left + right - 2 * g < d + g,
      "Dash margins or count",
    );
  }
  check(checked === nodes.length && checked <= 4096, "Expanded budget");
  return checked;
}

function proveRepeat(s, visit) {
  metadata(s);
  const { thickness, radius, dashLength, gapLength } = s.parameters;
  let envelopes = 0,
    patterns = 0,
    minNodes = Infinity,
    maxNodes = 0;
  for (const values of combinations({ thickness, radius }, true)) {
    verifyEdges(visit(values));
    envelopes++;
  }
  for (const values of combinations({ dashLength, gapLength }, true)) {
    const count = verifyEdges(visit(values));
    patterns++;
    minNodes = Math.min(minNodes, count);
    maxNodes = Math.max(maxNodes, count);
  }
  check(envelopes === 492 && patterns === 1024, "Incomplete repeat proof");
  return {
    envelopes,
    patterns,
    preflight: envelopes + patterns,
    equivalent: envelopes * patterns,
    minNodes,
    maxNodes,
  };
}

export function inspect(expectedCells, entries, checkGeometry, reportProof) {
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
      function visit(values) {
        const result = resolve(s, cell, values);
        if (f === "pixel") gridCheck(result);
        try {
          if (result.regions.text?.arc) checkText(result);
          paint(result);
        } catch (error) {
          throw new Error(error.message + " at " + JSON.stringify(values), {
            cause: error,
          });
        }
        checkGeometry?.(result);
        return result;
      }
      if (cell.nodes.some((n) => Object.hasOwn(n, "repeat"))) {
        const proof = proveRepeat(s, visit);
        reportProof?.(path, proof);
      } else
        for (const values of combinations(s.parameters, f === "pixel"))
          visit(values);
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
  reportProof,
) {
  const full = plan(subjects);
  const receipts = inspect(
    expected(full, assignment),
    entries,
    checkGeometry,
    reportProof,
  );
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
        receipts.length === planned &&
        isDeepStrictEqual(receipts, admitted),
      "Admission mismatch",
    );
  }
  return {
    planned,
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
  const proofs = {};
  const status = validate(
    payload,
    undefined,
    (path, proof) => (proofs[path] = proof),
  );
  console.log(
    JSON.stringify({
      ...status,
      ...(Object.keys(proofs).length ? { proofs } : {}),
      binding: payload.binding,
    }),
  );
}
