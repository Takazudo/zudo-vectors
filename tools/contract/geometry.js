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
  const height = effective.height ?? subject.height;
  function scalar(v, context) {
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
    fields(r, "kind box");
    check(["inner", "text", "negative"].includes(r.kind), "Region kind");
    kinds.add(r.kind);
    const box = tuple(r.box, 4).map(scalar);
    if (pixel) check(box.every(Number.isInteger), "Pixel region grid " + key);
    const [x, y, w, h] = box;
    number(w, 0.001);
    number(h, 0.001);
    regions[key] = {
      kind: r.kind,
      box: [x, y, w, h],
      corners: [
        point(x, y),
        point(x + w, y),
        point(x + w, y + h),
        point(x, y + h),
      ],
    };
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
  check(
    Array.isArray(cell.nodes) &&
      cell.nodes.length > 0 &&
      cell.nodes.length <= 4096,
    "Node count",
  );
  const nodes = [];
  for (const n of cell.nodes) {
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
    nodes,
    matrix,
    placement: [...placement],
  };
}
