import { readFileSync } from "node:fs";

// Deliberately simple synthetic elbows. No staged data or admission path.
export function repeatFixture() {
  const subject = JSON.parse(
    readFileSync(new URL("../../contract/subjects.json", import.meta.url)),
  ).find((s) => s.id === "frame-dashed");
  const depth = { input: "thickness" };
  const nodes = [];
  for (const x of [14, 386])
    for (const y of [14, 286]) {
      const dx = x === 14 ? 1 : -1,
        dy = y === 14 ? 1 : -1;
      const w = { ...depth, scale: dx, offset: x },
        h = { ...depth, scale: dy, offset: y };
      const inset = { input: "radius", scale: dx / 4, offset: x + dx };
      nodes.push({
        kind: "path",
        fill: "ink",
        d: [
          ["M", x, y],
          ["H", x + dx * 28],
          ["V", h],
          ["H", x],
          ["Z"],
          ["M", x, y],
          ["H", w],
          ["V", y + dy * 26],
          ["H", x],
          ["Z"],
          ["M", x, y],
          ["H", inset],
          ["V", y + dy * 3],
          ["H", x],
          ["Z"],
        ],
      });
    }
  for (const axis of ["x", "y"])
    for (const far of [false, true]) {
      const offset = far
        ? { ...depth, scale: -1, offset: axis === "x" ? 286 : 386 }
        : 14;
      nodes.push({
        kind: "rect",
        fill: "ink",
        rx: 0,
        ...(axis === "x"
          ? { x: 42, y: offset, width: 316, height: depth }
          : { x: offset, y: 40, width: depth, height: 220 }),
        repeat: {
          axis,
          length: { input: "dashLength" },
          gap: { input: "gapLength" },
        },
      });
    }
  const cell = {
    id: subject.id,
    family: "pixel",
    author: "Contract tests",
    origin: "Synthetic repeat probe",
    license: "MIT",
    palette: { ink: { input: "color" } },
    anchors: { "inner-corners": [52, 52] },
    regions: { window: { kind: "inner", box: [52, 52, 296, 196] } },
    nodes,
  };
  return { subject, cell };
}
