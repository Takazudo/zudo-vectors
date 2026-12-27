import { geometry, toSVG, toJSX } from "./svg.js";
import { shape } from "./node-prepare.js";
import { freeze, key, validatePlan } from "../review/lettering/replay.js";

// Public preparation takes a complete leaf. A host never supplies a worker
// URL, font or SVG fragment. Snapshot edits before crossing an await.
export async function prepareSVG(leaf, options = {}, signal) {
  signal?.throwIfAborted();
  const opts = { ...options, parameters: { ...options.parameters } };
  const r = geometry(leaf, opts.parameters);
  if (!r.regions.text?.arc) throw new TypeError("Expected an opted-in stamp");
  const plan =
    leaf.lettering?.key === key(r) ? leaf.lettering : await shape(r, signal);
  signal?.throwIfAborted();
  if (plan.mode === "unrenderable") return freeze({ plan });
  validatePlan(r, plan);
  const prepared = { ...leaf, lettering: plan };
  return freeze({
    plan,
    svg: toSVG(prepared, opts),
    jsx: toJSX(prepared, opts),
  });
}
