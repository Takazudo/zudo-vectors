import { textLines } from "../review/render.js";

// Replay every declared face for the unedited label even without local fonts.
// Edited strings and boxes continue through the host's measurement adapter.
export function reviewedOutlines(subject, r) {
  if (r.regions.text?.arc) return [];
  const outlines = [];
  for (const node of r.nodes) {
    if (node.kind !== "text" || !node.text.trim()) continue;
    const variants = node.fontFamily
      ? subject.parameters.fontFamily.values.map((fontFamily) => ({
          ...node,
          fontFamily,
        }))
      : [node];
    for (const n of variants) {
      const data = textLines(n, r).map(
        ({ transform, ink }) => `transform="${transform}">${ink.outlines}</g>`,
      );
      outlines.push([
        JSON.stringify([n, r.regions[n.region].box]),
        data.length === 1 ? data[0] : data,
      ]);
    }
  }
  return outlines;
}
