import { gridCheck } from "../contract/grid.js";
import { choices as states } from "../contract/controls.js";
import { requireValue as check } from "../contract/geometry.js";
import { scene, raster, papers } from "./render.js";

function diagonal({ d = [] }) {
  let x, y, start;
  for (const [cmd, ...args] of d) {
    if (cmd === "M") start = args;
    if (cmd === "H") x = args[0];
    else if (cmd === "V") y = args[0];
    else {
      const [u, v] = cmd === "Z" ? start : args.slice(-2);
      if ((cmd === "L" || cmd === "Z") && u !== x && v !== y) return true;
      x = u;
      y = v;
    }
  }
  return false;
}

export function grammar(r) {
  const shapes = r.nodes.filter((n) => n.kind !== "text");
  const commands = shapes.flatMap((n) => n.d ?? []).map(([cmd]) => cmd);
  const colors = new Set(
    shapes
      .flatMap((n) => [n.fill, n.stroke])
      .filter(Boolean)
      .map((k) => r.palette[k].toLowerCase()),
  );
  const fills = shapes.filter((n) => n.fill);
  const translucent = fills.some((n) => n.opacity < 1);
  switch (r.family) {
    case "fine-line":
      check(
        shapes.some((n) => n.strokeWidth > 0) ||
          commands.filter((c) => c === "M").length > 1,
        "Linework",
      );
      break;
    case "rounded":
      check(
        shapes.some(
          (n) =>
            n.rx ||
            n.kind === "circle" ||
            n.linejoin === "round" ||
            n.linecap === "round",
        ) || commands.some((c) => "ACQ".includes(c)),
        "Curvature",
      );
      break;
    case "chisel":
      check(shapes.some(diagonal), "Chisel cuts");
      break;
    case "solid":
      check(fills.length, "Solid mass");
      break;
    case "duotone":
      check(
        fills.length >= 2 && (colors.size >= 2 || translucent),
        "Two planes",
      );
      break;
    case "folded":
      check(
        fills.length >= 3 && (colors.size >= 2 || translucent),
        "Face, return and shadow",
      );
      break;
    case "pixel":
      gridCheck(r);
      break;
    case "reverse":
      check(
        fills.length &&
          Object.values(r.regions).some((x) =>
            ["negative", "inner"].includes(x.kind),
          ),
        "Declare reverse opening",
      );
      break;
    case "copper":
      check(
        colors.size >= 2 &&
          shapes.some((n) => [n.fill, n.stroke].includes("spot")),
        "Copper spot",
      );
      break;
    case "prism":
      check(
        fills.length >= 3 && colors.size >= 3 && translucent,
        "Prism planes",
      );
      break;
  }
}

// Reject hidden accents and coincident layers whose paint never affects the proof.
export function layers(r) {
  if (!["duotone", "folded", "copper", "prism"].includes(r.family)) return;
  const shapes = r.nodes.filter((n) => n.kind !== "text");
  const draw = (nodes) =>
    raster(scene({ ...r, nodes }, "light", "color"), 160, undefined, false)
      .pixels;
  const full = draw(shapes);
  if (r.family === "copper") {
    const muted = draw(
      shapes.map((n) => ({
        ...n,
        fill: n.fill === "spot" ? undefined : n.fill,
        stroke: n.stroke === "spot" ? undefined : n.stroke,
      })),
    );
    let area = 0,
      changed = 0;
    for (let i = 0; i < full.length; i += 4) {
      if (full[i + 3] > 16) area++;
      if (
        Math.abs(full[i] - muted[i]) +
          Math.abs(full[i + 1] - muted[i + 1]) +
          Math.abs(full[i + 2] - muted[i + 2]) +
          Math.abs(full[i + 3] - muted[i + 3]) >
        32
      )
        changed++;
    }
    check(changed > 0 && changed < area / 2, "Hidden or dominant copper spot");
    return;
  }
  let visible = 0;
  const required = r.family === "duotone" ? 2 : 3;
  // Bound work for complex art. Group by role and opacity before removing planes.
  const planes = new Map();
  for (const n of shapes)
    if (n.fill) {
      const k = r.palette[n.fill] + "/" + (n.opacity ?? 1);
      if (!planes.has(k)) planes.set(k, new Set());
      planes.get(k).add(n);
    }
  for (const group of [...planes.values()].slice(0, 16)) {
    const rest = shapes.filter((n) => !group.has(n));
    if (rest.length && !full.equals(draw(rest))) visible++;
    if (visible >= required) return;
  }
  check(visible >= 2, "Hidden depth planes");
}

// Compare actual masks at a uniform stroke weight, ignoring colors, text and depth.
export function silhouette(r) {
  const clean = {
    ...r,
    nodes: r.nodes
      .filter((n) => n.kind !== "text")
      .map((n) => ({
        ...n,
        opacity: 1,
        strokeWidth: n.stroke ? 1 : undefined,
      })),
  };
  const { pixels } = raster(
    scene(clean, "light", "mono"),
    160,
    undefined,
    false,
  );
  const mask = Buffer.alloc(pixels.length / 4);
  for (let i = 0; i < mask.length; i++) mask[i] = pixels[4 * i + 3];
  return mask;
}
export function compare(mask, others) {
  for (const [family, previous] of others) {
    let delta = 0,
      union = 0;
    for (let i = 0; i < mask.length; i++) {
      delta += Math.abs(mask[i] - previous[i]);
      union += Math.max(mask[i], previous[i]);
    }
    check(
      union && delta / union > 0.01,
      "Near identical silhouette to " + family,
    );
  }
}
export function* casesFor(spec) {
  const presets = [
      ["default", {}],
      ["min", {}],
      ["max", {}],
    ],
    edges = [],
    strings = [];
  for (const [k, p] of Object.entries(spec)) {
    if (p.type === "text") {
      strings.push([k, p]);
      continue;
    }
    if (p.type === "color") {
      edges.push(["custom-" + k, { [k]: "#ac3172" }]);
      continue;
    }
    const choices =
      p.type === "integer"
        ? states(k, p)
        : (p.values ?? (p.type === "boolean" ? [false, true] : [p.min, p.max]));
    presets[1][1][k] = choices[0];
    presets[2][1][k] = choices.at(-1);
    for (const value of choices) edges.push([k + "-" + value, { [k]: value }]);
  }
  const texts = [
    ["empty", ""],
    ["en", "Sale"],
    ["ja", "見本"],
    ["long-en", "Summer market "],
    ["long-ja", "夏の特別販売"],
  ];
  yield presets[0];
  for (const [label, values] of presets) {
    if (!strings.length) {
      if (label !== "default" && Object.keys(values).length)
        yield [label, values];
      continue;
    }
    for (const [key, text] of texts) {
      const v = { ...values };
      for (const [k, p] of strings)
        v[k] = key.startsWith("long")
          ? text.repeat(Math.ceil(p.max / text.length)).slice(0, p.max)
          : text.slice(0, p.max);
      yield [label + "-" + key, v];
    }
  }
  yield* edges;
}

// Retain the all-blank gate and isolate each label against the actual scene.
export function visibility(r, theme, paint, pixels) {
  const labels = r.nodes.filter((n) => n.kind === "text" && n.text.trim());
  const warnings = [];
  for (const omitted of labels.length > 1 ? [null, ...labels] : [null]) {
    const nodes = r.nodes.filter((n) =>
      omitted ? n !== omitted : n.kind !== "text",
    );
    const before = raster(
      r.regions.text?.arc
        ? scene(r, theme, paint, omitted ?? true)
        : scene({ ...r, nodes }, theme, paint),
      160,
      papers[theme],
      false,
    ).pixels;
    let change = 0;
    for (let i = 0; i < pixels.length && change < 4; i += 4) {
      if ([0, 1, 2].some((k) => Math.abs(pixels[i + k] - before[i + k]) >= 24))
        change++;
    }
    if (change < 4) {
      const region =
        omitted?.region ?? (labels.length === 1 ? labels[0].region : "all");
      check(
        !r.regions.text?.arc || !labels.length,
        "Insufficient visible stamp ink: " + region,
      );
      warnings.push(region);
    }
  }
  return warnings;
}
