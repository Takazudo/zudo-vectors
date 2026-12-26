// Edited browser text uses locally available fonts. The inner viewport is a
// guard against font substitution when a saved SVG moves to a different host.
function measure(n, r, paint) {
  const box = r.regions[n.region].box;
  const [x, y, w, h] = box;
  const font = n.fontFamily
    ? pinnedFace(n.fontFamily) + ", " + n.fontFamily
    : "sans-serif";
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.font = n.fontSize + "px " + font;
  const measureInk = (text) => {
    const m = ctx.measureText(text.replaceAll("\t", " "));
    return {
      x: -m.actualBoundingBoxLeft,
      y: -m.actualBoundingBoxAscent,
      width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
      height: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
    };
  };
  let { lines, scale } = layout(n, box, measureInk);
  // SVG hinting can move an edge by a device pixel at thumbnail sizes.
  // Reserve a bounded antialiasing margin on the measured multiline block.
  if (lines.length > 1 || scale < 1) {
    const [a, b, c, d] = r.matrix;
    const dx = Math.min(w * 0.12, r.width / (64 * Math.hypot(a, b)));
    // A second baseline can put ink against both vertical clip edges.
    // Allow a half-pixel of rounding in addition to the hinting pixel,
    // in local units at 64px. Leave single lines and horizontal fit alone.
    const pixelY = r.width / (64 * Math.hypot(c, d));
    const dy =
      lines.length > 1
        ? Math.min(h * 0.18, 1.5 * pixelY)
        : Math.min(h * 0.12, pixelY);
    lines = layout(
      n,
      [x + dx, y + dy, w - 2 * dx, h - 2 * dy],
      measureInk,
    ).lines;
  }
  const prefix = n.tilt ? `rotate(${n.tilt} ${w / 2} ${h / 2}) ` : "";
  const body = lines
    .filter((l) => l.ink)
    .map(
      ({ tx, ty, scale, text }) =>
        `<text ${paint} text-rendering="geometricPrecision" transform="${prefix}translate(${tx - x} ${ty - y}) scale(${scale})" font-family="${escapeXML(font)}" font-size="${n.fontSize}" xml:space="preserve">${escapeXML(text)}</text>`,
    )
    .join("");
  return `<svg x="${x}" y="${y}" width="${w}" height="${h}" overflow="hidden">${body}</svg>`;
}
