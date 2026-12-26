// Edited browser text uses locally available fonts. The inner viewport is a
// guard against font substitution when a saved SVG moves to a different host.
function measure(n, r, paint) {
  const box = r.regions[n.region].box;
  const [x, y, w, h] = box;
  const font = n.fontFamily ?? "sans-serif";
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.font = n.fontSize + "px " + font;
  const { lines } = layout(n, box, (text) => {
    const m = ctx.measureText(text.replaceAll("\t", " "));
    return {
      x: -m.actualBoundingBoxLeft,
      y: -m.actualBoundingBoxAscent,
      width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
      height: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
    };
  });
  const body = lines
    .filter((l) => l.ink)
    .map(
      ({ tx, ty, scale, text }) =>
        `<text ${paint} transform="translate(${tx - x} ${ty - y}) scale(${scale})" font-family="${escapeXML(font)}" font-size="${n.fontSize}" xml:space="preserve">${escapeXML(text)}</text>`,
    )
    .join("");
  return `<svg x="${x}" y="${y}" width="${w}" height="${h}" overflow="hidden">${body}</svg>`;
}
