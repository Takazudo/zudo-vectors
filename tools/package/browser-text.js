// Edited browser text uses locally available fonts. The inner viewport is a
// guard against font substitution when a saved SVG moves to a different host.
function measure(n, r, paint) {
  const box = r.regions[n.region].box;
  const [x, y, w, h] = box;
  // Match the reviewer's default Noto face explicitly. Generic fallback
  // can initially report placeholder metrics even after document.fonts.ready.
  const family = n.fontFamily ?? "sans-serif";
  const font = pinnedFace(family) + ", " + family;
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
  const initial = layout(n, box, measureInk);
  let { lines } = initial;
  const [a, b, c, d, e, f] = r.matrix;
  const multi = lines.length > 1;
  const refit = multi || initial.scale < 1;
  // Canvas measures ink before SVG baseline hinting. At the smallest
  // thumbnail, convert one device pixel back through the drawing transform.
  // The same SVG is used at 160px and above where each pixel costs less.
  const pixelY = r.width / (64 * Math.hypot(c, d));
  const upright = !b && !c && d > 0 && !n.tilt;
  const shallow = upright && h < 8 * pixelY;
  let fullInset = false;
  if (shallow || refit) {
    const dx = refit
      ? Math.min(w * 0.12, r.width / (64 * Math.hypot(a, b)))
      : 0;
    // Keep the existing fit on large and rotated labels. On shallow rows
    // reserve up to one hinting pixel plus half a pixel of aspect rounding,
    // even if the requested single line fitted the unhinted box.
    const pair = shallow && lines.length === 2 && h < 3.5 * pixelY;
    const dy = shallow
      ? Math.min(h * (pair ? 0.26 : 0.3), 1.5 * pixelY)
      : multi
        ? Math.min(h * 0.18, 1.5 * pixelY)
        : Math.min(h * 0.12, pixelY);
    let shift = 0,
      shiftX = 0;
    if (pair) {
      // At the 160px visibility check, a narrow run can straddle the
      // pixel grid with too little contrast. Align the center of the
      // block to a pixel boundary, using only the horizontal inset.
      const pixel = r.width / 160;
      const mid = (a * (x + w / 2) + e) / pixel;
      const offset = ((Math.round(mid) - mid) * pixel) / a;
      shiftX = Math.max(-dx / 2, Math.min(dx / 2, offset));
      // At under 1.75 pixels per line, reducing scale alone can snap the
      // first baseline out of the clip. Bias the block toward a pixel
      // center plus 1/8px for ascent. These empirical limits keep both
      // rows within the inset budget and taper the adjustment as height grows.
      const center = ((d * (y + h / 2) + f) * 64) / r.width;
      const delta = (Math.floor(center) + 0.625 - center) * pixelY;
      shift = Math.max(
        -dy / 2,
        Math.min(delta, 0.625 * dy, 2.1 * pixelY - h / 2),
      );
    }
    lines = layout(
      n,
      [x + dx + shiftX, y + dy + shift, w - 2 * dx, h - 2 * dy],
      measureInk,
    ).lines;
    // Preserve the original viewport for an unscaled single line
    // that already fits with the full raster inset on both sides.
    fullInset =
      shallow &&
      !multi &&
      lines.length === 1 &&
      lines[0].scale === 1 &&
      dy === 1.5 * pixelY;
  }
  // A variable-height band can have less than a pixel of paper above or below
  // its text at 64px. Fractional viewport cuts then discard a whole
  // hinted row. Keep the measured fit inside the original region and
  // reserve one thumbnail pixel for raster coverage only. Never extend
  // past the drawing or into another label.
  const strip =
    Object.hasOwn(r.values, "height") &&
    upright &&
    d === 1 &&
    f === 0 &&
    w >= 4 * h &&
    h >= r.height / 2 &&
    r.nodes.filter((node) => node.kind === "text").length === 1 &&
    Object.entries(r.regions).every(([key, region]) => {
      if (key === n.region) return true;
      const [left, , width] = region.box;
      return left + width <= x || left >= x + w;
    });
  const band = strip && !fullInset;
  const top = band ? Math.max(0, y - pixelY) : y;
  const guardHeight = band ? Math.min(r.height, y + h + pixelY) - top : h;
  const prefix = n.tilt ? `rotate(${n.tilt} ${w / 2} ${h / 2}) ` : "";
  const body = lines
    .filter((l) => l.ink)
    .map(({ tx, ty, scale, text }) => {
      // A horizontal translation or scale can change glyph rasterization
      // under clipping. Use the fitted origin and font size directly for
      // plain strips. Keep the y transform for vertical baseline hinting
      // and the original scale for any strokes that must scale with text.
      const plainStrip = strip && !n.strokeWidth;
      const position = plainStrip
        ? `x="${tx - x}" transform="translate(0 ${ty - top})"`
        : `transform="${prefix}translate(${tx - x} ${ty - top}) scale(${scale})"`;
      const size = plainStrip ? n.fontSize * scale : n.fontSize;
      return `<text ${paint} text-rendering="geometricPrecision" ${position} font-family="${escapeXML(font)}" font-size="${size}" xml:space="preserve">${escapeXML(text)}</text>`;
    })
    .join("");
  return `<svg x="${x}" y="${top}" width="${w}" height="${guardHeight}" overflow="hidden">${body}</svg>`;
}
