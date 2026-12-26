function selectPlan(r) {
  return r.lettering;
}
// Both hosts replay the reviewed default glyphs. Accept only the numeric
// translate/scale and plain path groups emitted by the pinned renderer.
function type(n, r, paint) {
  if (!n.text.trim()) return "";
  const key = JSON.stringify([n, r.regions[n.region].box]);
  const hit = r.outlines.find(([k]) => k === key);
  if (!hit) return measure(n, r, paint);
  const rows = Array.isArray(hit[1]) ? hit[1] : [hit[1]];
  if (!rows.length) throw new TypeError("Invalid glyph outline");
  return rows
    .map((data) => {
      if (
        typeof data !== "string" ||
        !/^transform="(?:rotate\(-?45 [-+.0-9e]+ [-+.0-9e]+\) )?translate\([-+.0-9e ]+\) scale\([-+.0-9e]+\)">/.test(
          data,
        ) ||
        data
          .slice(data.indexOf(">") + 1)
          .replace(/<\/?g>|<path +d="[MLCQZ0-9e+. -]+"\/>/g, "")
          .trim()
      )
        throw new TypeError("Invalid glyph outline");
      return "<g " + paint + " " + data;
    })
    .join("");
}
