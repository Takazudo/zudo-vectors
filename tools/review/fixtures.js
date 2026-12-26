// Original optical probes only. Never import from a catalog or package.
import { families } from "../contract/geometry.js";

const path = (d, props = { fill: "ink" }) => ({ kind: "path", d, ...props });
const rect = (x, y, width, height, rx = 0, fill = "ink") => ({
  kind: "rect",
  x,
  y,
  width,
  height,
  rx,
  fill,
});
const polygon = (...points) =>
  points.map(([x, y], i) => [i ? "L" : "M", x, y]).concat([["Z"]]);
const ring = polygon([8, 16], [16, 16], [16, 24], [8, 24]);
const slot = polygon([24, 10], [100, 10], [100, 30], [24, 30]);
const cut = (...loops) =>
  path(loops.flat(), { fill: "ink", fillRule: "evenodd" });
const line = { stroke: "ink", strokeWidth: 1.5, linejoin: "round" };

export function strip(family) {
  const subject = {
    id: "proof-strip",
    width: 120,
    height: 40,
    connections: [["eye"], ["end"]],
    parameters: {
      label: { type: "text", default: "Type 試験", min: 0, max: 32 },
    },
  };
  const palette = { ink: "#332e28" };
  const anchors = { eye: [12, 20], end: [108, 20] };
  const regions = {
    eye: { kind: "negative", box: [10, 18, 4, 4] },
    label: { kind: "text", box: [30, 13, 60, 14] },
  };
  let nodes;
  switch (family) {
    case "fine-line":
      anchors.end = [104, 20];
      nodes = [
        path(
          [
            ["M", 17, 4],
            ["H", 110],
            ["L", 104, 20],
            ["L", 110, 36],
            ["H", 17],
            ["Q", 2, 32, 2, 20],
            ["Q", 2, 8, 17, 4],
            ["Z"],
          ],
          line,
        ),
        path(
          [
            ["M", 22, 10],
            ["V", 30],
            ["M", 97, 14],
            ["V", 26],
          ],
          line,
        ),
      ];
      break;
    case "rounded":
      nodes = [
        path(
          [
            ["M", 20, 3],
            ["H", 96],
            ["Q", 114, 3, 114, 20],
            ["Q", 114, 37, 96, 37],
            ["H", 20],
            ["C", -1, 37, -1, 3, 20, 3],
            ["Z"],
            ["M", 12, 15],
            ["A", 5, 5, 0, 1, 0, 12, 25],
            ["A", 5, 5, 0, 1, 0, 12, 15],
            ["Z"],
            ["M", 31, 10],
            ["H", 92],
            ["A", 10, 10, 0, 0, 1, 92, 30],
            ["H", 31],
            ["A", 10, 10, 0, 0, 1, 31, 10],
            ["Z"],
          ],
          { fill: "ink", fillRule: "evenodd" },
        ),
      ];
      break;
    case "chisel":
      nodes = [
        cut(
          polygon(
            [2, 16],
            [16, 2],
            [116, 2],
            [108, 14],
            [116, 14],
            [102, 38],
            [2, 38],
          ),
          polygon([6, 19], [11, 14], [18, 14], [18, 21], [13, 26], [6, 26]),
          polygon([21, 18], [29, 9], [103, 9], [92, 31], [21, 31]),
        ),
      ];
      break;
    case "solid":
      nodes = [
        cut(
          polygon([2, 8], [18, 2], [114, 2], [114, 38], [18, 38], [2, 32]),
          ring,
          slot,
        ),
      ];
      break;
    case "duotone":
      palette.back = "#196fa1";
      nodes = [
        path(polygon([94, 8], [116, 8], [108, 24], [116, 39], [94, 39]), {
          fill: "back",
          opacity: 0.55,
        }),
        cut(
          polygon([2, 20], [12, 4], [104, 4], [104, 36], [12, 36]),
          ring,
          slot,
        ),
      ];
      break;
    case "folded":
      nodes = [
        path(polygon([92, 12], [118, 12], [110, 25], [118, 38], [92, 38]), {
          fill: "ink",
          opacity: 0.4,
        }),
        path(polygon([92, 32], [106, 32], [92, 38]), {
          fill: "ink",
          opacity: 0.75,
        }),
        cut(
          polygon([2, 10], [12, 4], [106, 4], [106, 32], [2, 32]),
          ring,
          slot,
        ),
      ];
      break;
    case "pixel": {
      subject.parameters.tiles = {
        type: "integer",
        min: 3,
        default: 5,
        max: 7,
      };
      const end = { input: "tiles", scale: 12, offset: 34 };
      anchors.end = [end, 20];
      regions.label.box = [
        24,
        13,
        { input: "tiles", scale: 12, offset: -4 },
        14,
      ];
      nodes = [
        cut(
          polygon(
            [2, 12],
            [6, 12],
            [6, 6],
            [22, 6],
            [22, 34],
            [6, 34],
            [6, 28],
            [2, 28],
          ),
          ring,
        ),
        rect({ input: "tiles", scale: 12, offset: 22 }, 6, 8, 28),
        rect({ input: "tiles", scale: 12, offset: 30 }, 12, 4, 16),
      ];
      for (let i = 0; i < 7; i++) {
        const x = 22 + 12 * i;
        for (const tile of [
          rect(x, 6, 12, 4),
          rect(x, 30, 12, 4),
          rect(x + 4, 2, 4, 4),
        ]) {
          if (i < 3) nodes.push(tile);
          else
            for (let k = i + 1; k <= 7; k++)
              nodes.push({ ...tile, when: { input: "tiles", equals: k } });
        }
      }
      break;
    }
    case "reverse":
      nodes = [
        cut(
          polygon([1, 1], [118, 1], [118, 39], [1, 39]),
          polygon([5, 20], [12, 12], [19, 20], [12, 28]),
          polygon([22, 8], [94, 8], [108, 20], [94, 32], [22, 32], [27, 20]),
        ),
      ];
      regions.window = { kind: "negative", box: [96, 18, 4, 4] };
      break;
    case "copper":
      palette.spot = "#9A4919";
      nodes = [
        path(
          [
            ["M", 16, 11],
            ["L", 22, 6],
            ["H", 111],
            ["V", 34],
            ["H", 22],
            ["L", 16, 29],
          ],
          { stroke: "ink", strokeWidth: 4 },
        ),
        path(
          [
            ...polygon([2, 14], [12, 8], [22, 14], [22, 26], [12, 32], [2, 26]),
            ...ring,
          ],
          { fill: "spot", fillRule: "evenodd" },
        ),
      ];
      break;
    case "prism":
      Object.assign(palette, { sea: "#196fa1", plum: "#6649ac" });
      nodes = [
        cut(
          polygon(
            [1, 20],
            [10, 3],
            [39, 3],
            [32, 10],
            [23, 10],
            [23, 30],
            [31, 30],
            [25, 37],
            [10, 37],
          ),
          ring,
        ),
        path(
          polygon(
            [24, 4],
            [102, 4],
            [118, 20],
            [102, 36],
            [18, 36],
            [26, 30],
            [96, 30],
            [104, 20],
            [96, 10],
            [24, 10],
          ),
          { fill: "sea", opacity: 0.73 },
        ),
        path(polygon([94, 2], [116, 10], [108, 36], [96, 38], [105, 20]), {
          fill: "plum",
          opacity: 0.62,
        }),
      ];
      break;
  }
  nodes.push({
    kind: "text",
    content: ["label"],
    region: "label",
    fontSize: 12,
    fill: "ink",
  });
  return [
    subject,
    {
      id: subject.id,
      family,
      author: "Zudo Vectors contributors (Codex)",
      origin: "Original synthetic print proof for #6",
      license: "MIT",
      palette,
      anchors,
      regions,
      nodes,
    },
  ];
}
export const fixtures = () => families.map(strip);
