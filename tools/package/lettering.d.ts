import type { Leaf, Matrix, Point } from "./validate.js";
import type { SVGOptions } from "./svg.js";
export type Placement = {
  readonly gid: number;
  readonly from: number;
  readonly to: number;
  readonly advance: Point;
  readonly offset: Point;
  readonly matrix: Matrix;
};
export type Label = {
  readonly mode: "empty" | "arc" | "tracks" | "box-fallback" | "box";
  readonly reason?: string;
  readonly fittedSize: number;
  readonly breaks: readonly Point[];
  readonly rows: readonly Point[];
  readonly placements: readonly Placement[];
};
export type LetteringPlan = {
  readonly key: string;
  readonly fontDigest: string;
  readonly engineVersion: string;
} & (
  | {
      readonly mode: "empty" | "arc" | "tracks" | "box-fallback";
      readonly checksum: number;
      readonly outlines: Readonly<
        Record<number, readonly (readonly number[])[]>
      >;
      readonly text: Label;
      readonly innerText: Label;
    }
  | {
      readonly mode: "unrenderable";
      readonly reason: string;
      readonly field: "text" | "innerText";
      readonly index?: number;
      readonly codePoint?: number;
    }
);
export declare function prepareSVG(
  leaf: Leaf,
  options?: SVGOptions,
  signal?: AbortSignal,
): Promise<{
  readonly plan: LetteringPlan;
  readonly svg?: string;
  readonly jsx?: string;
}>;
