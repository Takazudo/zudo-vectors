// Edited text uses actual browser font metrics. The nested viewport also clips
// after a font swap or when opening a download on a different system.
function measure(n, r, paint) {
  const [x, y, w, h] = r.regions[n.region].box;
  const font = n.fontFamily ?? "sans-serif";
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.font = n.fontSize + "px " + font;
  const m = ctx.measureText(n.text);
  const left = m.actualBoundingBoxLeft,
    top = m.actualBoundingBoxAscent;
  const width = left + m.actualBoundingBoxRight,
    height = top + m.actualBoundingBoxDescent;
  const pad = 4 * (n.strokeWidth ?? 0);
  const scale = Math.min(
    1,
    (0.96 * w) / (width + pad),
    (0.96 * h) / (height + pad),
  );
  const tx = w / 2 + scale * (left - width / 2),
    ty = h / 2 + scale * (top - height / 2);
  return `<svg x="${x}" y="${y}" width="${w}" height="${h}" overflow="hidden"><text ${paint} transform="translate(${tx} ${ty}) scale(${scale})" font-family="${escapeXML(font)}" font-size="${n.fontSize}" xml:space="preserve">${escapeXML(n.text)}</text></svg>`;
}
