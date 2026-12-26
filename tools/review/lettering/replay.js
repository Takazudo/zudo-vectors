// Shared by both generated scenes. The legacy outline-string grammar never
// receives a command from this path. Op codes are M, L, C, Z, respectively.
export const fontDigest =
  "68a3fc98800b2a27b371f2fb79991daf3633bd89309d4ffaa6946fd587f375b5";
export const engineVersion =
  "fontkit-3.1.1/unicode-segmenter-0.17.3/NotoSansCJKjp-Regular/1";
export function key(r) {
  return JSON.stringify([
    fontDigest,
    engineVersion,
    r.id,
    r.family,
    r.values,
    r.effective,
    r.matrix,
    r.regions,
    r.nodes,
  ]);
}
export function freeze(v) {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    for (const x of Object.values(v)) freeze(x);
    Object.freeze(v);
  }
  return v;
}
function check(ok) {
  if (!ok) throw new TypeError("Invalid lettering plan");
}
function numbers(a, n, limit, integer = true) {
  check(Array.isArray(a) && a.length === n);
  for (const v of a)
    check(
      (integer ? Number.isSafeInteger(v) : Number.isFinite(v)) &&
        Math.abs(v) <= limit,
    );
}
// Detect accidental damage in cached numeric data, even a finite translation.
// This is an error check only. Only the trusted builder and worker create plans.
export function checksum({ text, innerText, outlines }) {
  const source = JSON.stringify([text, innerText, outlines]);
  check(source.length <= 4194304);
  let h = 2166136261;
  for (let i = 0; i < source.length; i++)
    h = Math.imul(h ^ source.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function validatePlan(r, p) {
  check(
    p?.key === key(r) &&
      p.fontDigest === fontDigest &&
      p.engineVersion === engineVersion,
  );
  if (p.mode === "unrenderable")
    throw new TypeError("Unrenderable lettering: " + p.reason);
  check(p.mode === p.text.mode);
  let commands = 0;
  for (const name of ["text", "innerText"]) {
    const label = p[name],
      raw = r.values[name];
    check(
      (name === "text"
        ? ["empty", "arc", "tracks", "box-fallback"]
        : ["empty", "box"]
      ).includes(label.mode),
    );
    check(
      Number.isFinite(label.fittedSize) &&
        label.fittedSize >= 0 &&
        label.fittedSize <= r.values.fontSize,
    );
    check(
      Array.isArray(label.placements) &&
        label.placements.length <= 192 &&
        Array.isArray(label.breaks) &&
        label.breaks.length <= 96,
    );
    check((label.mode === "empty") === !raw);
    check(
      label.rows.length <=
        (label.mode === "arc"
          ? 1
          : label.mode === "tracks"
            ? r.regions.text.arc.tracks
            : 6),
    );
    for (const row of label.rows) numbers(row, 2, 96);
    for (const br of label.breaks) numbers(br, 2, 96);
    const marks = new Set();
    let i = 0,
      prev = -1;
    const skip = () => {
      while (i < raw.length && /[\r\n\u2028\u2029]/.test(raw[i])) i++;
    };
    for (const { gid, from, to, advance, offset, matrix } of label.placements) {
      if (from !== prev) skip();
      check(
        Number.isInteger(from) &&
          Number.isInteger(to) &&
          from >= 0 &&
          from < to &&
          to <= raw.length,
      );
      if (from === prev) check(to === i);
      else {
        check(from === i);
        i = to;
        prev = from;
      }
      check(Number.isInteger(gid) && gid > 0 && gid < 65535);
      numbers(matrix, 6, 512, false);
      check(
        matrix[0] === -matrix[3] &&
          matrix[1] === matrix[2] &&
          Math.abs(Math.hypot(matrix[0], matrix[1]) - label.fittedSize / 1000) <
            1e-8 &&
          label.fittedSize > 0,
      );
      numbers(advance, 2, 8192);
      numbers(offset, 2, 8192);
      const path = p.outlines[gid];
      check(
        Array.isArray(path) &&
          path.length <= 512 &&
          (path.length
            ? path[0][0] === 0
            : /^[ \u00a0\u3000]+$/u.test(raw.slice(from, to))),
      );
      // Older serialized plans can contain duplicate ink even when their
      // checksum is intact. Scope the check to zero-advance glyphs in one cluster.
      if (!advance[0]) {
        const ink = JSON.stringify([from, matrix, path]);
        if (marks.has(ink)) throw new TypeError("coincident-mark");
        marks.add(ink);
      }
      commands += path.length;
      check(commands <= 98304);
      for (const op of path) {
        check(
          Array.isArray(op) &&
            op.length <= 7 &&
            Number.isInteger(op[0]) &&
            op[0] >= 0 &&
            op[0] <= 3,
        );
        numbers(op.slice(1), [2, 2, 6, 0][op[0]], 4096);
      }
    }
    skip();
    check(i === raw.length);
    check(
      JSON.stringify(label.breaks) ===
        JSON.stringify(
          [...raw.matchAll(/\r\n|[\r\n\u2028\u2029]/gu)].map((m) => [
            m.index,
            m.index + m[0].length,
          ]),
        ),
    );
  }
  check(checksum(p) === p.checksum);
  return p;
}
export function projectLabel(n, plan) {
  const label = plan[n.region];
  return label.placements.flatMap(({ gid, matrix }) => {
    const path = plan.outlines[gid];
    if (!path.length) return [];
    const d = path.map(([op, ...v]) => "MLCZ"[op] + v.join(" ")).join("");
    return [
      {
        kind: "glyphs",
        transform: "matrix(" + matrix.join(" ") + ")",
        paths: [d],
        fill: n.fill,
        stroke: n.stroke,
        strokeWidth:
          n.strokeWidth === undefined
            ? undefined
            : (n.strokeWidth * 1000) / label.fittedSize,
        opacity: n.opacity,
      },
    ];
  });
}
export function glyphMarkup(n, plan, paint) {
  return projectLabel(n, plan)
    .map(({ transform, paths, strokeWidth }) => {
      const style =
        strokeWidth === undefined
          ? paint
          : paint.replace(
              /stroke-width="[^"]+"/,
              'stroke-width="' + strokeWidth + '" stroke-linejoin="round"',
            );
      return (
        "<g " +
        style +
        ' transform="' +
        transform +
        '"><path d="' +
        paths[0] +
        '"/></g>'
      );
    })
    .join("");
}
