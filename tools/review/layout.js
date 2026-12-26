// Both hosts supply ink rectangles in requested font units. Keep source slices
// separate from composed values. Break only at extended grapheme boundaries.
const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
const opening = /[（『「【〈《〔［“‘(\[]$/u;
const closing =
  /^[・、。，．！？：；）』」】〉》〕］”’ーぁぃぅぇぉっゃゅょァィゥェォッャュョ.,!?:;)\]]/u;
function wrapParagraph(parts, capacity) {
  const lines = [];
  for (let start = 0; start < parts.length;) {
    let end = Math.min(parts.length, start + capacity);
    if (end < parts.length) {
      let fallback;
      for (let i = end; i > start; i--) {
        const a = parts[i - 1],
          b = parts[i];
        if (opening.test(a) || closing.test(b)) continue;
        fallback ??= i;
        if (
          /\s|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}-]/u.test(
            a + b,
          )
        ) {
          fallback = i;
          break;
        }
      }
      end = fallback ?? end;
    }
    lines.push(parts.slice(start, end).join(""));
    start = end;
  }
  return lines.length ? lines : [""];
}

export function layout(n, [x, y, w, h], measure) {
  if (n.tilt) {
    // A diagonal strip with width + height = sqrt(2) * shorter side
    // rotates entirely inside the original safe box at either diagonal.
    const unit = (Math.SQRT2 * Math.min(w, h)) / 5;
    x += (w - 4 * unit) / 2;
    y += (h - unit) / 2;
    w = 4 * unit;
    h = unit;
  }
  const pad = 4 * (n.strokeWidth ?? 0);
  const gap = n.fontSize * 0.16;
  const paragraphs = n.text.split(/\r\n|[\r\n\u2028\u2029]/u);
  function fit(strings) {
    let width = 0,
      height = 0;
    const rows = strings.map((text) => {
      const ink = text.trim() ? measure(text) : null;
      if (text.trim() && !(ink?.width > 0 && ink.height > 0))
        throw new Error("Missing text span");
      const top = height;
      height += (ink?.height ?? n.fontSize) + pad + gap;
      width = Math.max(width, (ink?.width ?? 0) + pad);
      return { text, ink, top };
    });
    height -= gap;
    const scale = Math.min(1, (0.96 * w) / width, (0.96 * h) / height);
    return {
      scale,
      lines: rows.map(({ text, ink, top }) => ({
        text,
        ink,
        scale,
        tx: ink ? x + w / 2 - scale * (ink.x + ink.width / 2) : x,
        ty: ink ? y + h / 2 - scale * (ink.y + height / 2 - top - pad / 2) : y,
      })),
    };
  }
  let best = fit(paragraphs);
  if (best.scale === 1) return best;
  // Estimate the useful row count from measured advance across the block.
  // Evaluate nearby wraps with fully shaped lines, never additive glyph widths.
  const parts = paragraphs.map((p) =>
    Array.from(segmenter.segment(p), (s) => s.segment),
  );
  const count = parts.reduce((sum, p) => sum + p.length, 0);
  const total = best.lines.reduce((s, l) => s + (l.ink?.width ?? 0), 0);
  const target = Math.sqrt((total * h) / (w * (n.fontSize + pad)));
  if (!count || target < 1) return best;
  const tried = new Set();
  for (const delta of [0, -1, 1, -2, 2]) {
    const rows = Math.max(2, Math.round(target) + delta);
    const capacity = Math.max(1, Math.ceil(count / rows));
    if (tried.has(capacity)) continue;
    tried.add(capacity);
    const candidate = fit(
      parts.flatMap((p, i) => {
        const lines = wrapParagraph(p, capacity);
        if (lines.join("") !== paragraphs[i])
          throw new Error("Missing text span");
        return lines;
      }),
    );
    if (candidate.scale > best.scale) best = candidate;
    if (best.scale === 1) break;
  }
  return best;
}

// In Resvg 2.6.2 the three generic names can all resolve to the default.
// These are the family names embedded in Debian's two Noto CJK collections.
export function pinnedFace(name) {
  const family = {
    "sans-serif": "Noto Sans CJK JP",
    serif: "Noto Serif CJK JP",
    monospace: "Noto Sans Mono CJK JP",
  };
  if (!Object.hasOwn(family, name)) throw new TypeError("Unknown font family");
  return family[name];
}
