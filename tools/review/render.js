import { layout, pinnedFace } from "./layout.js";
import { reviewLettering } from "./lettering/node.js";
import { glyphMarkup, validatePlan } from "./lettering/replay.js";
import { Resvg } from "@resvg/resvg-js";
import { escapeXML, requireValue as check } from "../contract/geometry.js";
import { existsSync } from "node:fs";

export const papers = { light: "#f7f6f3", dark: "#161513" };
const darkColors = {
  "#332e28": "#faf7f1",
  "#f7f6f3": "#161513",
  "#9a4919": "#e9aa79",
  "#196fa1": "#77caf0",
  "#6649ac": "#bcabff",
  "#ad4924": "#ffa580",
  "#167462": "#69daba",
  "#ab3b6c": "#ffa3c8",
  "#946207": "#f6c462",
};
const bare = { loadSystemFonts: false };
const fonts = {
  loadSystemFonts: false,
  fontFiles: ["Sans", "Serif"].map(
    (f) => `/usr/share/fonts/opentype/noto/Noto${f}CJK-Regular.ttc`,
  ),
  sansSerifFamily: "Noto Sans CJK JP",
  serifFamily: "Noto Serif CJK JP",
  monospaceFamily: "Noto Sans Mono CJK JP",
  defaultFontFamily: "Noto Sans CJK JP",
};
const wrap = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const metrics = new Map();
let cachedBytes = 0;
function shape(n, text) {
  const glyphs = `<text font-size="${n.fontSize}" font-family="${n.fontFamily ? pinnedFace(n.fontFamily) : "sans-serif"}" xml:space="preserve">${escapeXML(text)}</text>`;
  if (!metrics.has(glyphs)) {
    check(
      fonts.fontFiles.every((f) => existsSync(f)),
      "Install fonts-noto-cjk",
    );
    const probe = new Resvg(wrap(100, 100, glyphs), { font: fonts });
    const b = probe.getBBox();
    check(b?.width > 0 && b.height > 0, "Missing text");

    // Keep measured glyph paths in memory so each raster uses identical shaping.
    const outlines = probe
      .toString()
      .split("</defs>")
      .at(-1)
      .replace(/^<svg[^>]*>\s*<defs\s*\/>/, "")
      .replace("</svg>", "")
      .replaceAll('fill="#000000" stroke="none"', "");
    check(
      outlines.includes("<path") && !outlines.includes("<svg"),
      "Glyph conversion",
    );
    const bytes = 2 * (glyphs.length + outlines.length);
    if (metrics.size >= 256 || cachedBytes + bytes > 8_000_000) {
      metrics.clear();
      cachedBytes = 0;
    }
    const ink = { x: b.x, y: b.y, width: b.width, height: b.height, outlines };
    if (bytes <= 8_000_000) {
      metrics.set(glyphs, ink);
      cachedBytes += bytes;
    }
    return ink;
  }
  return metrics.get(glyphs);
}
export function textLines(n, r) {
  const box = r.regions[n.region].box;
  const [x, y, w, h] = box;
  const prefix = n.tilt ? `rotate(${n.tilt} ${x + w / 2} ${y + h / 2}) ` : "";
  return layout(n, box, (text) => shape(n, text))
    .lines.filter((l) => l.ink)
    .map((l) => ({
      ...l,
      transform: prefix + `translate(${l.tx} ${l.ty}) scale(${l.scale})`,
    }));
}
function type(n, r, paint) {
  if (!n.text.trim()) return "";
  const [x, y, w, h] = r.regions[n.region].box;
  const body = textLines(n, r)
    .map(
      ({ transform, ink }) =>
        `<g ${paint} transform="${transform}">${ink.outlines}</g>`,
    )
    .join("");
  const bounds = new Resvg(wrap(r.width, r.height, body), {
    font: bare,
  }).getBBox();
  check(
    bounds &&
      bounds.x >= x - 0.001 &&
      bounds.y >= y - 0.001 &&
      bounds.x + bounds.width <= x + w + 0.001 &&
      bounds.y + bounds.height <= y + h + 0.001,
    "Text escaped safe box",
  );
  return body;
}
export function checkText(r) {
  if (r.regions.text?.arc) {
    const plan = validatePlan(r, reviewLettering(r));
    check(plan.mode !== "box-fallback", "Perimeter lettering required");
    return plan;
  }
  const occupied = [];
  for (const n of r.nodes) {
    if (n.kind !== "text" || !n.text.trim()) continue;
    const [x, y, w, h] = r.regions[n.region].box;
    let lastBottom = -Infinity;
    for (const { ink, tx, ty, scale } of textLines(n, r)) {
      const margin = 2 * (n.strokeWidth ?? 0);
      let left = tx + scale * (ink.x - margin),
        top = ty + scale * (ink.y - margin);
      let right = left + scale * (ink.width + 2 * margin),
        bottom = top + scale * (ink.height + 2 * margin);
      check(top >= lastBottom, "Overlapping text lines");
      lastBottom = bottom;
      if (n.tilt) {
        const cx = x + w / 2,
          cy = y + h / 2;
        const dx = (left + right) / 2 - cx,
          dy = (top + bottom) / 2 - cy;
        const sign = Math.sign(n.tilt);
        const u = cx + (dx - sign * dy) * Math.SQRT1_2,
          v = cy + (dy + sign * dx) * Math.SQRT1_2;
        const half = ((right - left + bottom - top) * Math.SQRT1_2) / 2;
        left = u - half;
        right = u + half;
        top = v - half;
        bottom = v + half;
      }
      check(
        left >= x && top >= y && right <= x + w && bottom <= y + h,
        "Text escaped safe box",
      );
      for (const b of occupied)
        check(
          n === b.node ||
            right <= b.left ||
            left >= b.right ||
            bottom <= b.top ||
            top >= b.bottom,
          "Overlapping text",
        );
      occupied.push({ node: n, left, top, right, bottom });
    }
  }
}
export function scene(r, theme, mode, omit) {
  const plan =
    r.regions?.text?.arc && r.nodes.some((n) => n.kind === "text")
      ? validatePlan(r, selectPlan(r))
      : null;
  const color = (k) => {
    if (!k) return "none";
    if (mode === "mono") return theme === "dark" ? "#faf7f1" : "#332e28";
    const c = r.palette[k].toLowerCase();
    return theme === "dark" ? (darkColors[c] ?? c) : c;
  };
  const body = r.nodes
    .map((n) => {
      const paint = `fill="${color(n.fill)}" stroke="${color(n.stroke)}" stroke-width="${n.strokeWidth ?? 0}" opacity="${n.opacity ?? 1}"`;
      if (n.kind === "text" && (n === omit || omit === true)) return "";
      if (n.kind === "text" && plan) return glyphMarkup(n, plan, paint);
      if (n.kind === "text") return type(n, r, paint);
      if (n.kind === "path")
        return `<path ${paint} d="${n.d.map((op) => op.join(" ")).join(" ")}" fill-rule="${n.fillRule ?? "nonzero"}" stroke-linecap="${n.linecap ?? "butt"}" stroke-linejoin="${n.linejoin ?? "miter"}" stroke-dasharray="${n.dash?.join(" ") ?? "none"}"/>`;
      const names =
        n.kind === "circle"
          ? ["cx", "cy", "r"]
          : ["x", "y", "width", "height", "rx"];
      return `<${n.kind} ${paint} ${names.map((k) => k + '="' + n[k] + '"').join(" ")}/>`;
    })
    .join("");
  return wrap(
    r.width,
    r.height,
    `<g transform="matrix(${r.matrix.join(" ")})">${body}</g>`,
  );
}
// A transformed stroke can have a conservative bounding box. Inspect a padded
// raster once per scene before declaring an overflow.
function selectPlan(r) {
  return r.lettering ?? reviewLettering(r);
}
function extent(svg, renderer) {
  const b = renderer.getBBox();
  check(b, "Empty drawing");
  // scene() writes logical units. Resvg width/height are rounded device pixels.
  const box = /^<svg [^>]*viewBox="0 0 ([^ ]+) ([^"]+)"/.exec(svg);
  check(box, "Expected logical viewBox");
  const w = Number(box[1]),
    h = Number(box[2]);
  if (
    b.x >= -0.01 &&
    b.y >= -0.01 &&
    b.x + b.width <= w + 0.01 &&
    b.y + b.height <= h + 0.01
  )
    return;
  const scale = Math.min(4, 2048 / Math.max(w, h));
  // Align all four logical edges with pixel boundaries in the padded probe.
  const columns = Math.ceil(w * scale),
    rows = Math.ceil(h * scale);
  const pad = 8;
  const content = svg.slice(svg.indexOf(">") + 1, -6);
  const expanded = wrap(
    columns + 2 * pad,
    rows + 2 * pad,
    `<g transform="translate(${pad} ${pad}) scale(${columns / w} ${rows / h})">${content}</g>`,
  );
  const image = new Resvg(expanded, { font: bare }).render();
  const p = image.pixels;
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      if (x >= pad && x < pad + columns && y >= pad && y < pad + rows) continue;
      check(p[(y * image.width + x) * 4 + 3] <= 8, "Paint outside viewBox");
    }
}
// Called after structural resolution and (for Pixel) orthogonal grid validation.
// Text must fit its already enclosed local region. Filled linear paths stay in
// the convex hull of their checked vertices. Neither needs an extra raster.
export function paintCheck() {
  const cache = new Set();
  return (r) => {
    if (r.family === "pixel") return;
    for (const n of r.nodes) {
      if (n.kind === "text" || (!n.fill && !n.strokeWidth)) continue;
      if (n.kind !== "path") {
        if (!n.strokeWidth) continue;
        // A rounded rectangle is an inset rectangle plus a disk. Under an
        // affine map, project each onto the two output axes independently.
        const circle = n.kind === "circle";
        const x = circle ? n.cx : n.x + n.width / 2,
          y = circle ? n.cy : n.y + n.height / 2;
        const radius = circle ? n.r : n.rx;
        const half = n.strokeWidth / 2;
        const extra = radius ? 0 : half;
        const dx = circle ? 0 : n.width / 2 - radius + extra,
          dy = circle ? 0 : n.height / 2 - radius + extra;
        for (let i = 0; i < 2; i++) {
          const a = r.matrix[i],
            b = r.matrix[i + 2],
            center = a * x + b * y + r.matrix[i + 4];
          const reach =
            Math.abs(a) * dx +
            Math.abs(b) * dy +
            (radius ? (radius + half) * Math.hypot(a, b) : 0);
          check(
            center - reach >= -1e-9 &&
              center + reach <= (i ? r.height : r.width) + 1e-9,
            "Paint outside viewBox",
          );
        }
        continue;
      }
      if (!n.strokeWidth && !n.d.some(([cmd]) => "ACQ".includes(cmd))) continue;
      // Curves, miters, dashes and caps use the same transformed SVG projection
      // as review. Cache by exact geometry and canvas, independently per cell.
      const key = JSON.stringify([r.viewBox, r.matrix, n]);
      if (cache.has(key)) continue;
      const svg = scene(
        { ...r, nodes: [{ ...n, opacity: 1 }] },
        "light",
        "mono",
      );
      extent(svg, new Resvg(svg, { font: bare }));
      if (cache.size >= 1024) cache.clear();
      cache.add(key);
    }
  };
}
export function raster(svg, width, background, verify = true) {
  const renderer = new Resvg(svg, {
    font: bare,
    fitTo: { mode: "width", value: width },
    background,
  });
  if (verify) extent(svg, renderer);
  return renderer.render();
}

export function optics(r, image) {
  const { width: w, height: h, pixels: p } = image;
  const scale = w / r.width;
  check(Math.abs(h - w / r.aspect) <= 1, "Aspect");
  let mass = 0,
    peak = 0;
  for (let i = 3; i < p.length; i += 4) {
    mass += p[i];
    peak = Math.max(peak, p[i]);
  }
  check(peak >= 32 && mass > 255, "Invisible drawing");
  if (w >= 480) {
    const alpha = (x, y) => p[4 * (y * w + x) + 3];
    for (const [
      key,
      {
        kind,
        corners: [a, b, , d],
      },
    ] of Object.entries(r.regions)) {
      if (kind === "text") continue;
      const u = b.map((x, i) => (x - a[i]) * scale),
        v = d.map((x, i) => (x - a[i]) * scale);
      const nx = Math.ceil(Math.hypot(...u)),
        ny = Math.ceil(Math.hypot(...v));
      check(nx >= 2 && ny >= 2, "Unmeasurable opening " + key);
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          const [x, y] = a.map((c, k) =>
            Math.floor(
              c * scale + ((i + 0.5) * u[k]) / nx + ((j + 0.5) * v[k]) / ny,
            ),
          );
          check(alpha(x, y) <= 8, "Painted " + key);
        }
    }
    for (const [k, [cx, cy]] of Object.entries(r.anchors)) {
      if (!["tip", "tail", "start", "end"].includes(k)) continue;
      const radius = Math.ceil(2 * scale);
      let found = false;
      for (let i = -radius; i <= radius; i++)
        for (let j = -radius; j <= radius; j++) {
          const x = Math.floor(cx * scale) + i,
            y = Math.floor(cy * scale) + j;
          if (x >= 0 && y >= 0 && x < w && y < h && alpha(x, y) > 24)
            found = true;
        }
      check(found, "Detached " + k);
    }
  }
  return mass / (255 * w * h);
}
