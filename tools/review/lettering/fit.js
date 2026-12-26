import { verify } from "./clearance.js";
const round = (x) => Math.round(x * 1e8) / 1e8;
const gap = 90;
function bounds(clusters) {
  let top = 0,
    bottom = 0;
  for (const c of clusters)
    for (const g of c.gs)
      for (const op of g.path)
        for (let i = 2; i < op.length; i += 2) {
          const y = op[i] + g.pos[3];
          top = Math.max(top, y);
          bottom = Math.min(bottom, y);
        }
  return [top, bottom];
}
// The initial run supplies only admissible breaks. Never split a ligature,
// surrogate, combining sequence or CRLF. Preserve consecutive empty rows.
function partition(raw, lines, limits) {
  const rows = [];
  for (const line of lines) {
    const cs = line.clusters;
    let i = 0;
    do {
      if (rows.length >= limits.length) return;
      let j = i,
        word = i,
        width = 0;
      while (j < cs.length) {
        width += cs[j].advance + (j === i ? 0 : gap);
        if (width > limits[rows.length]) break;
        ++j;
        if (j === cs.length || /\s/.test(raw[cs[j - 1].to - 1])) word = j;
      }
      if (i === j && i < cs.length) return;
      if (j < cs.length) {
        if (word > i && word - i >= (j - i) * 0.65) j = word;
        while (
          j > i &&
          (/[「『（【〈《［〔“‘(]/u.test(raw[cs[j - 1].to - 1]) ||
            /[、。！？，．」』）】〉》］〕”’ーぁぃぅぇぉっゃゅょァィゥェォッャュョ,.)!?]/u.test(
              raw[cs[j].from],
            ))
        )
          j--;
        if (i === j) return;
      }
      rows.push({
        from: cs[i]?.from ?? line.from,
        to: cs[j - 1]?.to ?? line.to,
        cs: cs.slice(i, j),
      });
      i = j;
    } while (i < cs.length);
  }
  return rows;
}
function place(rows, band, box, arc, size, stroke, outlines) {
  const scale = size / 1000,
    placements = [];
  const sign = arc?.direction === "ccw" ? -1 : 1;
  for (const [i, row] of rows.entries()) {
    const [top, bottom] = bounds(row.cs);
    if ((top - bottom) * scale + stroke + 0.04 > band) return;
    const shift = ((top + bottom) * scale) / 2;
    const radius = arc
      ? arc.outer - arc.padding - (i + 0.5) * band - sign * shift
      : 0;
    const width = row.cs.reduce((w, c) => w + c.advance + gap, -gap);
    if (
      arc &&
      (radius <= 0 ||
        width * scale > (radius * arc.sweep * Math.PI) / 180 - 2 * arc.padding)
    )
      return;
    let pen = -width / 2;
    for (const { from, to, advance, gs } of row.cs) {
      const mid = (pen + advance / 2) * scale;
      const theta = arc
        ? ((arc.start + (sign * arc.sweep) / 2) * Math.PI) / 180 +
          (sign * mid) / radius
        : 0;
      const ux = Math.cos(theta),
        uy = Math.sin(theta);
      const tx = arc ? -sign * uy : 1,
        ty = arc ? sign * ux : 0;
      const x = arc ? 80 + radius * ux : box[0] + box[2] / 2 + mid;
      const y = arc
        ? 80 + radius * uy
        : box[1] + 0.25 + (i + 0.5) * band + shift;
      let local = -advance / 2;
      for (const {
        gid,
        pos: [ax, ay, dx, dy],
        path,
      } of gs) {
        outlines[gid] = path;
        // All glyphs in a cluster share one rigid tangent frame.
        const matrix = [
          scale * tx,
          scale * ty,
          scale * ty,
          -scale * tx,
          x + scale * (tx * (local + dx) + ty * dy),
          y + scale * (ty * (local + dx) - tx * dy),
        ].map(round);
        placements.push({
          gid,
          from,
          to,
          advance: [ax, ay],
          offset: [dx, dy],
          matrix,
        });
        local += ax;
      }
      pen += advance + gap;
    }
  }
  return placements;
}
export function fit(raw, lines, shape, region, node, env, prior, outlines) {
  if (!raw)
    return { mode: "empty", fittedSize: 0, rows: [], placements: [], ink: [] };
  const { box, arc } = region,
    stroke = node.strokeWidth ?? 0;
  const cache = new Map();
  function search(track) {
    let best;
    const limit = track ? track.tracks : 6;
    for (let n = lines.length; n <= limit; n++) {
      const band =
        (track ? track.outer - track.inner - 2 * track.padding : box[3] - 0.5) /
        n;
      if (band <= stroke) continue;
      function candidate(size) {
        const scale = size / 1000;
        const capacities = Array.from({ length: n }, (_, i) => {
          const width = track
            ? ((track.outer -
                track.padding -
                (i + 0.5) * band -
                (track.direction === "cw" ? 1 : -1) * 0.35 * size) *
                track.sweep *
                Math.PI) /
                180 -
              2 * track.padding
            : box[2] - 0.5;
          return (width - stroke) / scale;
        });
        const rows = partition(raw, lines, capacities);
        if (!rows) return;
        if (rows.length < n) return "underfilled";
        for (const row of rows) {
          const k = row.from + "-" + row.to;
          if (!cache.has(k)) {
            if (cache.size >= 192) throw Error("line-budget");
            cache.set(k, shape(raw.slice(row.from, row.to), row.from));
          }
          row.cs = cache.get(k);
        }
        const placements = place(
          rows,
          band,
          box,
          track,
          size,
          stroke,
          outlines,
        );
        if (!placements) return;
        const ink = verify(
          placements,
          outlines,
          box,
          track,
          stroke,
          env,
          prior,
        );
        if (!ink) return;
        return {
          mode: track
            ? n === 1
              ? "arc"
              : "tracks"
            : arc
              ? "box-fallback"
              : "box",
          fittedSize: size,
          rows: rows.map(({ from, to }) => [from, to]),
          placements,
          ink,
        };
      }
      // Bounds are intentionally conservative. Choose the largest verified
      // candidate, retaining the best earlier fit even for non-monotone ink.
      let low = Math.floor((best?.fittedSize ?? 0) * 10) + 1,
        high = Math.ceil(node.fontSize * 10);
      while (low <= high) {
        const mid = Math.floor((low + high) / 2),
          plan = candidate(Math.min(mid / 10, node.fontSize));
        if (plan === "underfilled") low = mid + 1;
        else if (plan) {
          best = plan;
          low = mid + 1;
        } else high = mid - 1;
      }
      if (best?.fittedSize === node.fontSize) break;
    }
    return best;
  }
  if (arc) {
    const fitted = search(arc);
    if (fitted) return fitted;
  }
  const fallback = search(null);
  if (!fallback)
    throw Error(lines.length > 6 ? "too-many-lines" : "no-clearance");
  if (arc)
    fallback.reason =
      lines.length > arc.tracks ? "hard-breaks" : "no-sector-fit";
  return fallback;
}
