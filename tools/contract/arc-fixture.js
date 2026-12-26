import { readFileSync } from "node:fs";
import { resolve, families } from "./geometry.js";
import { checkText } from "../review/render.js";

// Independent synthetic geometry only. No artwork or admission records.
export function arcFixture(family = "rounded") {
  const subject = JSON.parse(
    readFileSync(new URL("../../contract/subjects.json", import.meta.url)),
  ).find((s) => s.id === "stamp-circular");
  const wide = families.indexOf(family) < 5;
  const arc = {
    center: [80, 80],
    inner: 44,
    outer: 62,
    start: 195,
    sweep: 150,
    direction: "cw",
    padding: 1,
    tracks: 3,
  };
  const regions = {
    text: {
      kind: "text",
      box: wide ? [46, 26, 68, 14] : [49, 28, 62, 14],
      arc,
    },
    innerText: {
      kind: "text",
      box: wide ? [54, 70, 52, 30] : [62, 68, 36, 24],
    },
  };
  if (family === "reverse")
    regions.window = { kind: "negative", box: [76, 131, 8, 6] };
  const circle = (r, cy = 80) => ({
    kind: "circle",
    cx: 80,
    cy,
    r,
    stroke: "ink",
    strokeWidth: 2,
  });
  const nodes =
    family === "pixel"
      ? [4, 152].map((y) => ({
          kind: "rect",
          x: 6,
          y,
          width: 148,
          height: 4,
          rx: 0,
          fill: "ink",
        }))
      : [circle(75), circle(wide ? 40 : 34, wide ? 85 : 80)];
  if (family === "duotone")
    nodes.unshift({
      kind: "circle",
      cx: 80,
      cy: 80,
      r: 71,
      opacity: 0.2,
      fill: "ink",
    });
  for (const region of ["text", "innerText"])
    nodes.push({
      kind: "text",
      fill: "ink",
      region,
      content: [region],
      fontSize: { input: "fontSize" },
    });
  const cell = {
    id: subject.id,
    family,
    author: "Contract tests",
    origin: "Synthetic lettering probe",
    license: "MIT",
    palette: { ink: { input: "color" } },
    anchors: { center: [80, 80] },
    regions,
    nodes,
  };
  return [subject, cell];
}
export function arcLeaf(family) {
  const [subject, cell] = arcFixture(family);
  const r = resolve(subject, cell);
  return {
    id: subject.id,
    family,
    subject,
    cell,
    viewBox: r.viewBox,
    outlines: [],
    lettering: checkText(r),
  };
}
