import { create, registerFormat } from "fontkit/core";
import { TTFFont } from "fontkit/formats/TTFFont";
import { getScript, isMark } from "unicode-properties";
import { graphemeSegments } from "unicode-segmenter/grapheme";

registerFormat(TTFFont);

import {
  fontDigest,
  engineVersion,
  key,
  freeze,
  validatePlan,
  checksum,
} from "./replay.js";
import { environment } from "./clearance.js";
import { fit } from "./fit.js";
function fail(code, index, cp) {
  throw Object.assign(new Error(code), { index, cp });
}
const length = (s) => new TextEncoder().encode(s).length;
// Each engine owns one verified face. Discard Fontkit's internal caches
// periodically, independently of the serialized glyph and plan byte caps.
export function engine(bytes) {
  let cacheBytes = 0,
    last,
    lastKey;
  const cache = new Map();
  let face,
    uses = 0;
  function fresh() {
    face = create(bytes);
    if (
      face.postscriptName !== "NotoSansCJKjp-Regular" ||
      face.unitsPerEm !== 1000 ||
      face.numGlyphs !== 65535 ||
      !face.version.startsWith("Version 2.004;")
    )
      fail("font-identity");
    uses = 0;
  }
  fresh();
  const op = { moveTo: 0, lineTo: 1, bezierCurveTo: 2, closePath: 3 },
    arity = [2, 2, 6, 0];
  function shape(raw, offset) {
    const runs = [];
    let active;
    for (const { segment, index } of graphemeSegments(raw)) {
      const cp = segment.codePointAt(0);
      if (segment === "\t") fail("unsupported-tab", offset + index, cp);
      if (
        /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\u{e0100}-\u{e01ef}]/u.test(
          segment,
        )
      )
        fail("unsupported-sequence", offset + index);
      if (!face.hasGlyphForCodePoint(cp))
        fail("missing-glyph", offset + index, cp);
      if (isMark(cp)) fail("orphan-mark", offset + index, cp);
      let script = {
        Latin: "latn",
        Han: "hani",
        Hiragana: "kana",
        Katakana: "kana",
        Common: active?.script || "latn",
        Bopomofo: "hani",
      }[getScript(cp)];
      if (!script) fail("unsupported-script", offset + index, cp);
      if (!active || active.script !== script)
        runs.push((active = { script, text: "", egcs: [] }));
      active.text += segment;
      active.egcs.push({
        s: segment,
        from: offset + index,
        to: offset + index + segment.length,
      });
    }
    const clusters = [];
    for (const { text, script, egcs } of runs) {
      const { glyphs, positions } = face.layout(
        text,
        {},
        script,
        "JAN ",
        "ltr",
      );
      if (glyphs.length > 192) fail("glyph-budget");
      let j = 0,
        k = 0;
      // Join only at boundaries shared by both the raw EGC and shaped code-point streams.
      while (j < egcs.length) {
        const from = egcs[j].from,
          gs = [],
          marks = new Set();
        let input = "",
          output = "",
          advance = 0;
        do {
          if (input.length <= output.length) {
            if (j === egcs.length) fail("source-map", from);
            input += egcs[j++].s.normalize("NFD");
          } else {
            if (k === glyphs.length) fail("source-map", from);
            const g = glyphs[k],
              p = positions[k++];
            if (!g.id) fail("missing-glyph", from, g.codePoints[0]);
            if (!g.codePoints.length) fail("source-map", from);
            const scalars = String.fromCodePoint(...g.codePoints);
            output += scalars.normalize("NFD");
            const pos = [p.xAdvance, p.yAdvance, p.xOffset, p.yOffset];
            if (
              !pos.every(
                (v) => Number.isSafeInteger(v) && Math.abs(v) <= 8192,
              ) ||
              pos[0] < 0 ||
              pos[1] !== 0
            )
              fail("position", from);
            let path = cache.get(g.id);
            if (!path) {
              path = g.path.commands.map(({ command, args }) => {
                if (
                  arity[op[command]] !== args.length ||
                  args.some(
                    (v) => !Number.isSafeInteger(v) || Math.abs(v) > 4096,
                  )
                )
                  fail("outline", g.id);
                return [op[command], ...args];
              });
              const size = length(JSON.stringify(path));
              if (cacheBytes + size > 1048576) {
                cacheBytes = 0;
                cache.clear();
              }
              cache.set(g.id, path);
              cacheBytes += size;
            }
            if (!pos[0] && !pos[2] && !pos[3])
              fail("unpositioned-mark", from, g.codePoints[0]);
            if (
              path.length > 512 ||
              (!path.length && !/^[ \u00a0\u3000]+$/u.test(scalars))
            )
              fail("outline", g.id);
            // Compare ink and actual pen origins, not code points. Different
            // marks may overlap, and the same mark may be correctly stacked.
            if (!pos[0]) {
              const ink = JSON.stringify([advance + pos[2], pos[3], path]);
              if (marks.has(ink))
                fail("coincident-mark", from, g.codePoints[0]);
              marks.add(ink);
            }
            gs.push({ gid: g.id, pos, path });
            advance += pos[0];
          }
        } while (input.length !== output.length);
        if (output.normalize("NFD") !== input || !advance)
          fail("source-map", from);
        const to = egcs[j - 1].to;
        clusters.push({ from, to, advance, gs });
      }
      if (k !== glyphs.length) fail("source-map");
    }
    return clusters;
  }
  function label(raw) {
    const lines = [];
    let begin = 0;
    for (const b of raw.matchAll(/\r\n|[\n\r\u2028\u2029]/gu)) {
      lines.push({
        from: begin,
        to: b.index,
        br: [b.index, b.index + b[0].length],
        clusters: shape(raw.slice(begin, b.index), begin),
      });
      begin = b.index + b[0].length;
    }
    lines.push({
      from: begin,
      to: raw.length,
      br: null,
      clusters: shape(raw.slice(begin), begin),
    });
    return lines;
  }
  return (r) => {
    const k = key(r);
    if (k === lastKey) return last;
    let field = "text";
    const base = { key: k, fontDigest, engineVersion };
    try {
      if (k.length > 131072) fail("geometry-budget");
      if (uses >= 8) fresh();
      uses++;
      const env = environment(r),
        outlines = {};
      const solve = (name, prior) => {
        field = name;
        const raw = r.values[name];
        if (typeof raw !== "string" || raw.length > 96) fail("invalid-text");
        const lines = label(raw);
        const breaks = lines.flatMap((l) => (l.br ? [l.br] : []));
        const node = r.nodes.find(
          (n) => n.kind === "text" && n.region === name,
        );
        const result = fit(
          raw,
          lines,
          shape,
          r.regions[name],
          node,
          env,
          prior,
          outlines,
        );
        return { ...result, breaks };
      };
      const { ink, ...text } = solve("text", []);
      const { ink: discard, ...innerText } = solve("innerText", ink);
      const used = {};
      for (const label of [text, innerText])
        for (const { gid } of label.placements) used[gid] = outlines[gid];
      const plan = {
        ...base,
        mode: text.mode,
        text,
        innerText,
        outlines: used,
      };
      plan.checksum = checksum(plan);
      validatePlan(r, plan);
      const size = length(JSON.stringify(plan));
      if (size > 4194304) fail("output-budget");
      freeze(plan);
      if (size <= 1048576) {
        lastKey = k;
        last = plan;
      }
      return plan;
    } catch (error) {
      return freeze({
        ...base,
        mode: "unrenderable",
        field,
        reason: error.message,
        index: error.index,
        codePoint: error.cp,
      });
    }
  };
}
