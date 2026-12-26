import type { Selection, Leaf } from "./validate.js";
export declare function resolve(
  selection?: Selection,
): Promise<readonly Leaf[]>;
import type { Id, Family } from "./validate.js";
export declare function getVector<K extends Id, F extends Family>(
  id: K,
  family: F,
): Promise<Leaf<F, K>>;
