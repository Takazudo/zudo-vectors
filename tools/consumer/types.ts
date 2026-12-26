import type {
  Id,
  Drawable,
  Family,
  Leaf,
  VectorNode,
} from "@takazudo/zudo-vectors/validate";
import { isDrawable } from "@takazudo/zudo-vectors/validate";
import { subjects } from "@takazudo/zudo-vectors/metadata";
import { resolve } from "@takazudo/zudo-vectors/build";
import { toSVG } from "@takazudo/zudo-vectors/svg";
import rocket from "@takazudo/zudo-vectors/styles/rounded/vectors/rocket";
import registry from "@takazudo/zudo-vectors/styles/folded/registry";
const a: Leaf<"rounded", "rocket"> = rocket;
const b: Leaf<"folded", "rocket"> = registry.rocket;
const id: Id = "eye";
const nodes: readonly VectorNode[] = a.nodes;
for (const row of subjects)
  if (isDrawable(row.id))
    resolve({ enabled: true, family: "rounded", ids: [row.id] });
const k: Drawable = id;
const svg: string = toSVG(a);
toSVG(b, { size: 18, accent: "#1359ad" });
resolve().then((leaves) => leaves.map((leaf) => toSVG(leaf)));
// @ts-expect-error size belongs in the options object
toSVG(a, 32);
// @ts-expect-error unknown option
toSVG(a, { color: "red" });
// @ts-expect-error unknown ID
const invalid: Drawable = "unknown-subject";
// @ts-expect-error unknown family
const f: Family = "all";
// @ts-expect-error wrong shape
resolve({ enabled: false, ids: [] });
// @ts-expect-error unpublished leaf
import missing from "@takazudo/zudo-vectors/styles/rounded/vectors/unknown-subject";
