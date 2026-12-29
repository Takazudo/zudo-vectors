import type { Id, Family } from "./validate.js";
type Languages<T> = Readonly<Record<"en" | "ja", T>>;
export type Parameter =
  | {
      readonly type: "number" | "integer";
      readonly min: number;
      readonly max: number;
      readonly default: number;
    }
  | {
      readonly type: "text";
      readonly min: number;
      readonly max: number;
      readonly default: string;
    }
  | {
      readonly type: "enum";
      readonly values: readonly string[];
      readonly default: string;
    }
  | { readonly type: "color"; readonly default: string }
  | { readonly type: "boolean"; readonly default: boolean };
export type Subject = {
  readonly id: Id;
  readonly createdDate: string | null;
  readonly updatedDate: string | null;
  readonly name: Languages<string>;
  readonly description: Languages<string>;
  readonly category: string;
  readonly width: number;
  readonly height: number;
  readonly aliases: Languages<readonly string[]>;
  readonly features: Languages<readonly string[]>;
  readonly uses: Languages<readonly string[]>;
  readonly connections: readonly (
    readonly [string] | readonly [string, number, number]
  )[];
  readonly parameters: Readonly<Record<string, Parameter>>;
};
export declare const subjects: readonly Subject[];
export declare const families: readonly Family[];
export declare function getSubject(id: string): Subject | undefined;
export declare function search(query: string): readonly Subject[];
