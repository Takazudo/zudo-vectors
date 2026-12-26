import { choices, quantize } from "./controls.js";
// Browser-safe interpreter for plain JSON data. No filesystem or catalog imports.
export const families = Object.freeze(
  "fine-line rounded chisel solid duotone folded pixel reverse copper prism".split(
    " ",
  ),
);
export function requireValue(ok, message) {
  if (!ok) throw new TypeError(message);
}
const check = requireValue;
export function keys(o) {
  check(
    o !== null &&
      typeof o === "object" &&
      Object.getPrototypeOf(o) === Object.prototype,
    "Expected JSON record",
  );
  const names = Object.keys(o);
  for (const k of names)
    check(
      /^[a-z][a-zA-Z0-9-]*$/.test(k) &&
        !(k in Object.prototype) &&
        k !== "prototype",
      "Invalid field " + k,
    );
  return names;
}
export function fields(o, required, optional = "") {
  const names = keys(o),
    allowed = (required + " " + optional).split(" ");
  for (const key of required.split(" ").filter(Boolean))
    check(names.includes(key), "Missing " + key);
  for (const key of names) check(allowed.includes(key), "Unexpected " + key);
}
export function number(v, min = -1e5, max = 1e5) {
  check(Number.isFinite(v) && v >= min && v <= max, "Number outside bounds");
  return v;
}
export function string(v, min = 1, max = 1024) {
  check(
    typeof v === "string" &&
      v.length >= min &&
      v.length <= max &&
      (!min || v.trim()) &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(
        v,
      ),
    "Invalid text",
  );
  return v;
}
export function escapeXML(text) {
  return string(text, 0, 4096).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c],
  );
}
function color(v) {
  check(/^#[a-fA-F0-9]{6}$/.test(string(v)), "Expected hex color");
  return v;
}
function parameter(spec, v) {
  switch (spec.type) {
    case "color":
      return color(v);
    case "boolean":
      check(typeof v === "boolean", "Expected boolean");
      break;
    case "enum":
      check(spec.values.includes(v), "Unknown option");
      break;
    case "text":
      return string(v, spec.min, spec.max);
    case "integer":
      check(Number.isInteger(v), "Expected integer"); // fall through
    case "number":
      return number(v, spec.min, spec.max);
    default:
      throw new TypeError("Unknown parameter");
  }
  return v;
}
function tuple(a, n) {
  check(Array.isArray(a) && a.length === n, "Expected tuple of length " + n);
  return a;
}
function checkPath(d, point) {
  let x = 0,
    y = 0,
    start;
  for (const [cmd, ...args] of d) {
    if (cmd === "Z") {
      [x, y] = start;
      continue;
    }
    if (cmd === "H") x = args[0];
    else if (cmd === "V") y = args[0];
    else [x, y] = args.slice(-2);
    if (cmd === "M") start = [x, y];
    point(x, y);
  }
}
const arities = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, A: 7, Z: 0 };
const identity = [1, 0, 0, 1, 0, 0];

// The proof in validate.js relies on this closed profile. Keep the browser
// resolver equally strict even when a caller supplies an untrusted leaf.
function repeatProfile(subject, cell) {
  const spec = subject.parameters;
  check(
    subject.id === "frame-dashed" &&
      cell.family === "pixel" &&
      subject.width === 400 &&
      subject.height === 300 &&
      subject.category === "frames" &&
      JSON.stringify(subject.connections) === '[["inner-corners"]]',
    "Repeat profile",
  );
  fields(spec, "color thickness radius dashLength gapLength");
  fields(spec.color, "type default");
  check(
    spec.color.type === "color" && spec.color.default === "#332e28",
    "Repeat color",
  );
  for (const [key, min, def, max] of [
    ["thickness", 1, 3, 12],
    ["radius", 0, 8, 40],
    ["dashLength", 1, 8, 32],
    ["gapLength", 1, 4, 32],
  ]) {
    const p = spec[key];
    fields(p, "type min default max");
    check(
      p.type === "number" &&
        p.min === min &&
        p.default === def &&
        p.max === max,
      "Repeat parameters",
    );
  }
  check(
    cell.transform === undefined ||
      tuple(cell.transform, 6).every((x, i) => x === identity[i]),
    "Repeat transform",
  );
  fields(cell.regions, "window");
  check(
    cell.regions.window.kind === "inner" &&
      tuple(cell.regions.window.box, 4).every(
        (x, i) => x === [52, 52, 296, 196][i],
      ),
    "Repeat window",
  );
  check(
    tuple(cell.anchors["inner-corners"], 2).every((x) => x === 52),
    "Repeat anchor",
  );
  fields(cell.palette, "ink");
  fields(cell.palette.ink, "input");
  check(cell.palette.ink.input === "color", "Repeat paint");
}

function repeatPlan(nodes, d, g) {
  for (const v of [d, g])
    check(Number.isInteger(v) && v >= 1 && v <= 32, "Repeat grid");
  const plans = new Map(),
    sides = new Set();
  let total = 0;
  for (const n of nodes) {
    check(n.fill === "ink", "Repeat fill");
    if (!Object.hasOwn(n, "repeat")) {
      fields(n, "kind d fill");
      check(
        n.kind === "path" && Array.isArray(n.d) && n.d.length <= 160,
        "Repeat corner",
      );
      total++;
    } else {
      fields(n, "kind x y width height rx fill repeat");
      check(n.kind === "rect" && n.rx === 0, "Repeat rectangle");
      fields(n.repeat, "axis length gap");
      const { axis, length, gap } = n.repeat;
      fields(length, "input");
      fields(gap, "input");
      check(
        length.input === "dashLength" &&
          gap.input === "gapLength" &&
          (axis === "x" || axis === "y"),
        "Repeat binding",
      );
      const horizontal = axis === "x",
        size = horizontal ? "width" : "height",
        cross = horizontal ? "y" : "x";
      const span = n[size],
        origin = n[axis];
      check(
        Number.isInteger(origin) &&
          Number.isInteger(span) &&
          span >= 96 &&
          span >= d + 2 * g,
        "Repeat span",
      );
      const near = n[cross] === 14,
        far = horizontal ? 286 : 386;
      if (!near) {
        fields(n[cross], "input scale offset");
        check(
          n[cross].input === "thickness" &&
            n[cross].scale === -1 &&
            n[cross].offset === far,
          "Repeat offset",
        );
      }
      const depth = n[horizontal ? "height" : "width"];
      fields(depth, "input");
      check(
        depth.input === "thickness" &&
          origin === (horizontal ? 42 : 40) &&
          span === (horizontal ? 316 : 220),
        "Repeat envelope",
      );
      sides.add(axis + near);
      const count = Math.floor((span - g) / (d + g));
      const first = origin + g + Math.floor((span - g - count * (d + g)) / 2);
      check(count >= 1, "Repeat count");
      total += count;
      plans.set(n, { axis, size, count, first, step: d + g, d });
    }
    check(total <= 4096, "Expanded node count");
  }
  check(
    nodes.length === 8 && plans.size === 4 && sides.size === 4,
    "Four repeat edges and corners",
  );
  return plans;
}

// Domain deliberately restricted to the two horizontal labels on a circular stamp.
function letteringProfile(subject, cell, arc, point) {
  const spec = subject.parameters;
  check(
    subject.id === "stamp-circular" &&
      subject.category === "stickers" &&
      subject.width === 160 &&
      subject.height === 160 &&
      JSON.stringify(subject.connections) === '[["center"]]',
    "Arc profile",
  );
  fields(spec, "text innerText color fontSize");
  for (const k of ["text", "innerText"]) {
    fields(spec[k], "type min max default");
    check(
      spec[k].type === "text" &&
        spec[k].min === 0 &&
        spec[k].max === 96 &&
        spec[k].default === (k === "text" ? "Hi" : ""),
      "Arc label",
    );
  }
  fields(spec.fontSize, "type min max default");
  fields(spec.color, "type default");
  check(
    spec.fontSize.type === "number" &&
      spec.fontSize.min === 8 &&
      spec.fontSize.max === 48 &&
      spec.fontSize.default === 14 &&
      spec.color.type === "color" &&
      spec.color.default === "#332e28",
    "Arc controls",
  );
  check(
    !Object.hasOwn(cell, "transform") ||
      tuple(cell.transform, 6).every((v, i) => v === identity[i]),
    "Arc transform",
  );
  fields(arc, "center inner outer start sweep direction padding tracks");
  const { center, inner, outer, start, sweep, direction, padding, tracks } =
    arc;
  tuple(center, 2);
  check(
    center.every((v, i) => v === 80 && v === cell.anchors.center[i]),
    "Arc center",
  );
  number(inner, 0.001, 80);
  number(outer, 0.001, 80);
  number(padding, 0, 40);
  number(start, 0, 360);
  number(sweep, 0.001, 360);
  check(
    start < 360 &&
      outer - inner - 2 * padding >= 0.001 &&
      (direction === "cw" || direction === "ccw") &&
      Number.isInteger(tracks) &&
      tracks >= 1 &&
      tracks <= 3,
    "Arc dimensions",
  );
  const labels = cell.nodes.filter((n) => n.kind === "text");
  check(
    labels.length === 2 &&
      cell.nodes.length <= 128 &&
      keys(cell.regions).length <= 8,
    "Arc complexity",
  );
  for (const key of ["text", "innerText"]) {
    const n = labels.find((n) => n.region === key);
    check(n && cell.regions[key]?.kind === "text", "Arc binding");
    fields(
      n,
      "kind region content fontSize fill",
      "opacity stroke strokeWidth",
    );
    // Both stamp labels must remain opaque at every control value.
    check(
      !Object.hasOwn(n, "opacity") || n.opacity === 1,
      "Arc label opacity must be 1",
    );
    fields(n.fontSize, "input", "scale offset");
    check(
      tuple(n.content, 1)[0] === key &&
        n.fontSize.input === "fontSize" &&
        (!Object.hasOwn(n.fontSize, "scale") || n.fontSize.scale === 1) &&
        (!Object.hasOwn(n.fontSize, "offset") || n.fontSize.offset === 0),
      "Arc label binding",
    );
  }
  // External affine placement sends the unit circle to the ellipse spanned by these two basis vectors.
  const origin = point(...center),
    delta = (p) => p.map((v, i) => v - origin[i]);
  return {
    arc: {
      center: [...center],
      inner,
      outer,
      start,
      sweep,
      direction,
      padding,
      tracks,
    },
    placedArc: {
      origin,
      xAxis: delta(point(81, 80)),
      yAxis: delta(point(80, 81)),
    },
  };
}

// subject is trusted, validated planned metadata. A cell never declares its own input schema.
export function resolve(subject, cell, overrides = {}, placement = identity) {
  const { id, width, parameters: spec } = subject;
  fields(
    cell,
    "id family author origin license palette anchors regions nodes",
    "transform",
  );
  check(cell.id === id && families.includes(cell.family), "Cell identity");
  string(cell.author);
  string(cell.origin);
  check(cell.license === "MIT", "License");
  check(
    Array.isArray(cell.nodes) &&
      cell.nodes.length > 0 &&
      cell.nodes.length <= 4096,
    "Node count",
  );
  const repeating = cell.nodes.some((n) => Object.hasOwn(n, "repeat"));
  if (repeating) repeatProfile(subject, cell);
  const used = new Set();
  const displayed = new Set();
  function input(name, ...types) {
    check(
      typeof name === "string" &&
        Object.hasOwn(spec, name) &&
        types.includes(spec[name].type),
      "Wrong binding " + name,
    );
    used.add(name);
    return effective[name];
  }
  const names = keys(spec);
  fields(overrides, "", names.join(" "));
  const values = Object.fromEntries(
    names.map((k) => [
      k,
      parameter(
        spec[k],
        Object.hasOwn(overrides, k) ? overrides[k] : spec[k].default,
      ),
    ]),
  );
  const pixel = cell.family === "pixel";
  const effective = { ...values };
  if (pixel)
    for (const k of names) {
      if (spec[k].type === "number" && k !== "fontSize") {
        effective[k] = quantize(k, values[k]);
      }
    }
  let plans;
  if (repeating) {
    plans = repeatPlan(
      cell.nodes,
      input("dashLength", "number"),
      input("gapLength", "number"),
    );
  }
  const height = effective.height ?? subject.height;
  function scalar(v, context) {
    if (repeating)
      check(
        v?.input !== "dashLength" && v?.input !== "gapLength",
        "Repeat dependency",
      );
    if (pixel && v?.input === "fontSize")
      check(context === "font", "Pixel fontSize is typographic");
    if (typeof v === "number") return number(v);
    if (Object.hasOwn(v, "cases")) {
      fields(v, "input cases");
      const selected = input(
        v.input,
        "enum",
        "boolean",
        "integer",
        ...(pixel && v.input !== "fontSize" ? ["number"] : []),
      );
      const options = choices(v.input, spec[v.input], pixel);
      tuple(v.cases, options.length).forEach((x) => number(x));
      return v.cases[options.indexOf(selected)];
    }
    fields(v, "input", "scale offset");
    const value = number(
      input(v.input, "number", "integer") *
        number(v.scale === undefined ? 1 : v.scale) +
        number(v.offset === undefined ? 0 : v.offset),
    );
    return pixel && context !== "font" && context !== "opacity"
      ? Math.round(value)
      : value;
  }
  const matrix = tuple(
    cell.transform === undefined ? identity : cell.transform,
    6,
  ).map(scalar);
  function project(m, x, y) {
    const [a, b, c, d, e, f] = m;
    check(Math.abs(a * d - b * c) > 1e-10, "Singular transform");
    return [
      number(a * x + c * y + e, -1e8, 1e8),
      number(b * x + d * y + f, -1e8, 1e8),
    ];
  }
  tuple(placement, 6).forEach((x) => number(x));
  const point = (x, y) => {
    const [u, v] = project(matrix, x, y);
    number(u, 0, width);
    number(v, 0, height);
    return project(placement, u, v);
  };
  const anchors = {};
  fields(cell.anchors, subject.connections.map(([key]) => key).join(" "));
  for (const [key, px, py] of subject.connections) {
    const args = tuple(cell.anchors[key], 2).map(scalar);
    // Inspect local coordinates before the caller's placement. Fixed anchors
    // must retain the exact percentages checked in drawing space below.
    if (pixel && px === undefined)
      check(args.every(Number.isInteger), "Pixel anchor grid " + key);
    anchors[key] = point(...args);
    const [x, y] = project(matrix, ...args);
    if (px !== undefined)
      check(
        Math.abs(x - (width * px) / 100) < 1e-6 &&
          Math.abs(y - (height * py) / 100) < 1e-6,
        "Fixed anchor " + key,
      );
    if (key === "hole") check(Math.hypot(x - 9, y - 28) <= 1, "Price tag hole");
  }
  const regions = {};
  const kinds = new Set();
  check(keys(cell.regions).length <= 128, "Region count");
  for (const key of keys(cell.regions)) {
    const r = cell.regions[key];
    fields(r, "kind box", key === "text" ? "arc" : "");
    check(["inner", "text", "negative"].includes(r.kind), "Region kind");
    kinds.add(r.kind);
    const box = tuple(r.box, 4).map(scalar);
    if (pixel) check(box.every(Number.isInteger), "Pixel region grid " + key);
    const [x, y, w, h] = box;
    number(w, 0.001);
    number(h, 0.001);
    regions[key] = {
      kind: r.kind,
      ...(Object.hasOwn(r, "arc")
        ? letteringProfile(subject, cell, r.arc, point)
        : {}),
      box: [x, y, w, h],
      corners: [
        point(x, y),
        point(x + w, y),
        point(x + w, y + h),
        point(x, y + h),
      ],
    };
  }
  if (regions.text?.arc) {
    for (const [k, r] of Object.entries(regions))
      check(
        k === "text" || k === "innerText" || r.kind === "negative",
        "Arc region",
      );
    check(
      cell.nodes.reduce(
        (s, n) => s + (n.kind === "path" ? n.d.length : 1),
        0,
      ) <= 2048,
      "Arc obstacle budget",
    );
  }
  if (id.startsWith("frame-")) check(kinds.has("inner"), "Missing window");
  if (anchors["inner-corners"]) {
    check(
      Object.values(regions).some(
        (r) =>
          r.kind === "inner" &&
          r.corners[0].every((v, i) => v === anchors["inner-corners"][i]),
      ),
      "Window origin",
    );
  }
  for (const {
    kind,
    box: [x, y, w, h],
  } of Object.values(regions)) {
    if (kind !== "text") continue;
    for (const {
      kind: other,
      box: [a, b, c, d],
    } of Object.values(regions)) {
      if (other === "negative")
        check(
          x + w <= a || a + c <= x || y + h <= b || b + d <= y,
          "Text overlaps opening",
        );
    }
  }
  if (id === "label-price-tag") {
    const [hx, hy] = cell.anchors.hole.map(scalar);
    check(
      Object.values(regions).some(
        ({ kind, box: [x, y, w, h] }) =>
          kind === "negative" && hx > x && hx < x + w && hy > y && hy < y + h,
      ),
      "Missing opening",
    );
  }
  if (anchors.start && anchors.tip)
    check(
      anchors.start.some((v, i) => v !== anchors.tip[i]),
      "Coincident endpoints",
    );
  const palette = {};
  for (const role of keys(cell.palette)) {
    const v = cell.palette[role];
    if (typeof v === "string") palette[role] = color(v);
    else {
      fields(v, "input");
      palette[role] = input(v.input, "color");
    }
  }
  const roles = new Set();
  function paint(role) {
    check(
      typeof role === "string" && Object.hasOwn(palette, role),
      "Unknown paint",
    );
    roles.add(role);
    return role;
  }
  const nodes = [];
  for (const n of cell.nodes) {
    const plan = plans?.get(n);
    const shape = {
      circle: "cx cy r",
      rect: "x y width height rx",
      path: "d",
      text: "region content fontSize",
    };
    check(
      typeof n.kind === "string" && Object.hasOwn(shape, n.kind),
      "Unknown shape",
    );
    fields(
      n,
      "kind " + shape[n.kind],
      "fill stroke strokeWidth opacity when" +
        (plan ? " repeat" : "") +
        (n.kind === "text" ? " fontFamily uppercase tilt" : "") +
        (n.kind === "path" ? " fillRule linecap linejoin dash" : ""),
    );
    let visible = true;
    if (Object.hasOwn(n, "when")) {
      if (Object.hasOwn(n.when, "atLeast")) {
        fields(n.when, "input atLeast");
        const k = n.when.input;
        check(pixel && k !== "fontSize", "Pixel tile threshold");
        visible =
          input(k, "integer", "number") >= parameter(spec[k], n.when.atLeast);
      } else {
        fields(n.when, "input equals");
        const k = n.when.input;
        visible =
          input(
            k,
            "enum",
            "boolean",
            "integer",
            ...(pixel && k !== "fontSize" ? ["number"] : []),
          ) === parameter(spec[k], n.when.equals);
      }
    }
    const node = { kind: n.kind };
    check(
      Object.hasOwn(n, "fill") || Object.hasOwn(n, "stroke"),
      "Unpainted node",
    );
    if (Object.hasOwn(n, "fill")) node.fill = paint(n.fill);
    if (Object.hasOwn(n, "stroke")) {
      node.stroke = paint(n.stroke);
      node.strokeWidth = number(
        scalar(n.strokeWidth),
        0,
        Math.max(width, height),
      );
    } else check(!Object.hasOwn(n, "strokeWidth"), "Stroke without role");
    if (Object.hasOwn(n, "opacity"))
      node.opacity = number(scalar(n.opacity, "opacity"), 0.001, 1);
    if (n.kind === "path") {
      check(
        Array.isArray(n.d) &&
          n.d.length >= 2 &&
          n.d.length <= 8192 &&
          n.d[0][0] === "M",
        "Path data",
      );
      let drawn = false;
      node.d = n.d.map((op) => {
        const cmd = op[0];
        check(
          typeof cmd === "string" && Object.hasOwn(arities, cmd),
          "Path command",
        );
        const a = tuple(op, arities[cmd] + 1)
          .slice(1)
          .map(scalar);
        if (cmd === "A") {
          number(a[0], 0.001);
          number(a[1], 0.001);
          for (const flag of a.slice(3, 5))
            check(flag === 0 || flag === 1, "Arc flag");
        }
        if (cmd !== "M" && cmd !== "Z") drawn = true;
        return [cmd, ...a];
      });
      check(drawn, "Empty path");
      for (const [key, choices] of Object.entries({
        fillRule: ["evenodd", "nonzero"],
        linecap: ["butt", "round", "square"],
        linejoin: ["miter", "round", "bevel"],
      })) {
        if (Object.hasOwn(n, key)) {
          check(choices.includes(n[key]), key);
          node[key] = n[key];
        }
      }
      if (Object.hasOwn(n, "dash"))
        node.dash = tuple(n.dash, 2).map((v) => number(scalar(v), 0.001));
    } else if (n.kind === "text") {
      check(
        typeof n.region === "string" && regions[n.region]?.kind === "text",
        "Unsafe text region",
      );
      node.region = n.region;
      if (Object.hasOwn(n, "tilt")) {
        // Only a literal diagonal or a position-selected diagonal. Never
        // change the cell matrix, anchors, nontext grid or parameter schema.
        if (typeof n.tilt !== "number") {
          fields(n.tilt, "input cases");
          check(
            n.tilt.input === "position" &&
              Array.isArray(n.tilt.cases) &&
              n.tilt.cases.every((a) => a === 45 || a === -45),
            "Text tilt",
          );
        }
        node.tilt = scalar(n.tilt);
        check(node.tilt === 45 || node.tilt === -45, "Text tilt");
      }
      node.fontSize = number(scalar(n.fontSize, "font"), 1, 256);
      if (Object.hasOwn(n, "fontFamily")) {
        check(n.fontFamily === "fontFamily", "Font");
        node.fontFamily = input(n.fontFamily, "enum");
      }
      check(
        Array.isArray(n.content) &&
          n.content.length > 0 &&
          n.content.length <= 8,
        "Text bindings",
      );
      let text = n.content
        .map((k) => String(input(k, "text", "integer")))
        .join("");
      if (Object.hasOwn(n, "uppercase") && input(n.uppercase, "boolean"))
        text = text.toUpperCase();
      node.text = string(text, 0, 4096);
      if (visible) for (const key of n.content) displayed.add(key);
    } else {
      for (const k of shape[n.kind].split(" ")) node[k] = scalar(n[k]);
      if (n.kind === "circle") number(node.r, 0.001);
      else {
        number(node.width, 0.001);
        number(node.height, 0.001);
        number(node.rx, 0, Math.min(node.width, node.height) / 2);
      }
    }
    if (visible) {
      if (n.kind === "path") checkPath(node.d, point);
      if (n.kind === "circle") {
        const { cx, cy, r } = node;
        for (const dx of [-r, r])
          for (const dy of [-r, r]) point(cx + dx, cy + dy);
      }
      if (n.kind === "rect") {
        const { x, y, width: w, height: h } = node;
        for (const u of [x, x + w]) for (const v of [y, y + h]) point(u, v);
      }
      nodes.push(node);
    }
  }
  if (repeating)
    checkCorners(
      nodes.filter((n) => n.kind === "path"),
      effective.thickness,
    );
  check(
    nodes.some((n) => n.kind !== "text" && (n.fill || n.strokeWidth > 0)),
    "Empty drawing",
  );
  for (const role of keys(palette))
    check(roles.has(role), "Unused paint " + role);
  for (const k of names) {
    check(used.has(k), "Unused input " + k);
    if (spec[k].type === "text" && values[k].trim())
      check(displayed.has(k), "Missing text span " + k);
  }
  // All envelope vertices passed point(). Every dash is inside its
  // convex envelope, including under independent affine placement.
  const expanded = repeating ? [] : nodes;
  if (repeating)
    for (const [i, node] of nodes.entries()) {
      const plan = plans.get(cell.nodes[i]);
      if (!plan) expanded.push(node);
      else
        for (let j = 0; j < plan.count; j++)
          expanded.push({
            ...node,
            [plan.axis]: plan.first + j * plan.step,
            [plan.size]: plan.d,
          });
    }
  return {
    id,
    family: cell.family,
    width,
    height,
    aspect: width / height,
    viewBox: [0, 0, width, height],
    values,
    effective,
    palette,
    anchors,
    regions,
    nodes: expanded,
    matrix,
    placement: [...placement],
  };
}

// Reflect each reserved 28 x 26 corner into the upper-left quadrant.
// Same winding makes the nonzero fill exactly the union of the boxes.
function checkCorners(paths, t) {
  const seen = new Set();
  for (const { d } of paths) {
    check(d.length % 5 === 0, "Corner components");
    const right = d[0][1] > 200,
      bottom = d[0][2] > 150;
    seen.add(right + ":" + bottom);
    const x = (v) => (right ? 386 - v : v - 14),
      y = (v) => (bottom ? 286 - v : v - 14);
    const boxes = [];
    for (let i = 0; i < d.length; i += 5) {
      const ops = d.slice(i, i + 5);
      check(ops.map((op) => op[0]).join("") === "MHVHZ", "Corner rectangle");
      const [m, h, v, end] = ops;
      const a = x(m[1]),
        b = y(m[2]),
        c = x(h[1]),
        e = y(v[1]);
      check(
        [a, b, c, e].every(Number.isInteger) &&
          end[1] === m[1] &&
          0 <= a &&
          a < c &&
          c <= 28 &&
          0 <= b &&
          b < e &&
          e <= 26,
        "Corner grid or containment",
      );
      boxes.push([a, b, c, e]);
    }
    // Each edge must meet exactly the thickness-wide terminal strip.
    for (let i = 0; i < 28; i++) {
      const touches = i < t;
      check(
        boxes.some(([a, b, c, e]) => c === 28 && b <= i && i < e) === touches &&
          boxes.some(([a, b, c, e]) => e === 26 && a <= i && i < c) === touches,
        "Corner contact",
      );
    }
    const connected = new Set([boxes[0]]);
    for (const [a, b, c, e] of connected)
      for (const box of boxes) {
        const [u, v, w, h] = box;
        const dx = Math.min(c, w) - Math.max(a, u),
          dy = Math.min(e, h) - Math.max(b, v);
        if (dx >= 0 && dy >= 0 && dx + dy > 0) connected.add(box);
      }
    check(connected.size === boxes.length, "Disconnected corner");
  }
  check(seen.size === 4, "Four distinct corners");
}
