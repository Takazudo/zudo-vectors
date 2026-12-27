export type Selection =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly family: Family;
      readonly ids: readonly Drawable[];
    };
export type Point = readonly [number, number];
export type Box = readonly [number, number, number, number];
export type Matrix = readonly [number, number, number, number, number, number];
export type Parameters = Readonly<Record<string, number | string | boolean>>;
export type Leaf<F extends Family = Family, K extends Drawable = Drawable> = {
  readonly id: K;
  readonly family: F;
  readonly viewBox: Box;
  readonly lettering?: import("./lettering.js").LetteringPlan;
  readonly subject: import("./metadata.js").Subject & { readonly id: K };
  readonly cell: {
    readonly id: K;
    readonly family: F;
    readonly author: string;
    readonly origin: string;
    readonly license: "MIT";
    readonly nodes: readonly Readonly<Record<string, unknown>>[];
    readonly palette: Readonly<
      Record<string, string | { readonly input: string }>
    >;
    readonly anchors: Readonly<Record<string, unknown>>;
    readonly regions: Readonly<Record<string, unknown>>;
    readonly transform?: readonly unknown[];
  };
};
