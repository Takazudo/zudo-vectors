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
function type(n, r, paint) {
  if (!n.text.trim()) return "";
  const [x, y, w, h] = r.regions[n.region].box;
  const glyphs = `<text font-size="${n.fontSize}" font-family="${n.fontFamily ?? "sans-serif"}" xml:space="preserve">${escapeXML(n.text)}</text>`;
  if (!metrics.has(glyphs)) {
    check(
      fonts.fontFiles.every((f) => existsSync(f)),
      "Install fonts-noto-cjk",
    );
    const probe = new Resvg(wrap(100, 100, glyphs), { font: fonts });
    const b = probe.getBBox();
    check(b?.width > 0 && b.height > 0, "Missing text");
    if (metrics.size >= 256) metrics.clear();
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
    metrics.set(glyphs, { b, outlines });
  }
  const { b, outlines } = metrics.get(glyphs);
  const margin = (n.strokeWidth ?? 0) * 4;
  const scale = Math.min(
    1,
    (0.96 * w) / (b.width + margin),
    (0.96 * h) / (b.height + margin),
  );
  const tx = x + w / 2 - scale * (b.x + b.width / 2),
    ty = y + h / 2 - scale * (b.y + b.height / 2);
  const body = `<g ${paint} transform="translate(${tx} ${ty}) scale(${scale})">${outlines}</g>`;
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
export function scene(r, theme, mode) {
  const color = (k) => {
    if (!k) return "none";
    if (mode === "mono") return theme === "dark" ? "#faf7f1" : "#332e28";
    const c = r.palette[k].toLowerCase();
    return theme === "dark" ? (darkColors[c] ?? c) : c;
  };
  const body = r.nodes
    .map((n) => {
      const paint = `fill="${color(n.fill)}" stroke="${color(n.stroke)}" stroke-width="${n.strokeWidth ?? 0}" opacity="${n.opacity ?? 1}"`;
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
function extent(svg, renderer) {
  const b = renderer.getBBox();
  check(b, "Empty drawing");
  const w = renderer.width,
    h = renderer.height;
  if (
    b.x >= -0.01 &&
    b.y >= -0.01 &&
    b.x + b.width <= w + 0.01 &&
    b.y + b.height <= h + 0.01
  )
    return;
  const scale = Math.min(4, 2048 / Math.max(w, h));
  const pad = 8;
  const content = svg.slice(svg.indexOf(">") + 1, -6);
  const expanded = wrap(
    Math.ceil(w * scale) + 2 * pad,
    Math.ceil(h * scale) + 2 * pad,
    `<g transform="translate(${pad} ${pad}) scale(${scale})">${content}</g>`,
  );
  const image = new Resvg(expanded, { font: bare }).render();
  const p = image.pixels;
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      if (x >= pad && x < pad + w * scale && y >= pad && y < pad + h * scale)
        continue;
      check(p[(y * image.width + x) * 4 + 3] <= 8, "Paint outside viewBox");
    }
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
