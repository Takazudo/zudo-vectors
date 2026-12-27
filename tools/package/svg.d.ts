import type {
  Leaf,
  Box,
  Matrix,
  Parameters,
  Point,
  Family,
  Id,
} from "./validate.js";
export type SVGOptions = {
  readonly size?: number;
  readonly parameters?: Parameters;
  readonly mode?: "color" | "mono";
  readonly theme?: "light" | "dark";
};
export type Geometry = {
  readonly id: Id;
  readonly family: Family;
  readonly width: number;
  readonly height: number;
  readonly aspect: number;
  readonly viewBox: Box;
  readonly values: Parameters;
  readonly effective: Parameters;
  readonly matrix: Matrix;
  readonly placement: Matrix;
  readonly palette: Readonly<Record<string, string>>;
  readonly anchors: Readonly<Record<string, Point>>;
  readonly regions: Readonly<
    Record<
      string,
      {
        readonly kind: "inner" | "negative" | "text";
        readonly box: Box;
        readonly arc?: {
          readonly center: Point;
          readonly inner: number;
          readonly outer: number;
          readonly start: number;
          readonly sweep: number;
          readonly direction: "cw" | "ccw";
          readonly padding: number;
          readonly tracks: 1 | 2 | 3;
        };
        readonly placedArc?: {
          readonly origin: Point;
          readonly xAxis: Point;
          readonly yAxis: Point;
        };
        readonly corners: readonly Point[];
      }
    >
  >;
  readonly nodes: readonly Readonly<Record<string, unknown>>[];
};
export declare function geometry(
  leaf: Leaf,
  parameters?: Parameters,
  placement?: Matrix,
): Geometry;
export declare function toSVG(leaf: Leaf, options?: SVGOptions): string;
export declare const toJSX: typeof toSVG;
export declare const toTSX: typeof toSVG;
