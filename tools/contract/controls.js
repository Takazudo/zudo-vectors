// Discrete geometry states. Decimal controls use hundredths in the Pixel family.
export function units(key) {
  return ["depth", "curvature"].includes(key) ? 100 : 1;
}
// Compare the original number against the correctly rounded decimal midpoint.
// Multiplication alone can move an exact tie one ULP below the midpoint.
export function quantize(key, value) {
  const u = units(key);
  if (u === 1) return Math.round(value);
  const low = Math.floor(value * u);
  return (value < (low + 0.5) / u ? low : low + 1) / u;
}
export function choices(key, p, pixel = false) {
  if (p.type === "enum") return p.values;
  if (p.type === "boolean") return [false, true];
  if (
    p.type === "integer" ||
    (pixel && p.type === "number" && key !== "fontSize")
  ) {
    const u = units(key),
      lo = Math.round(p.min * u),
      hi = Math.round(p.max * u);
    return Array.from({ length: hi - lo + 1 }, (_, i) => (lo + i) / u);
  }
  if (p.type === "number") return [...new Set([p.min, p.default, p.max])];
  return [];
}

export function* combinations(spec, pixel) {
  const axes = Object.entries(spec)
    .map(([key, p]) => [key, choices(key, p, pixel)])
    .filter(([, values]) => values.length);
  function* visit(i, values) {
    if (i === axes.length) {
      yield values;
      return;
    }
    const [key, list] = axes[i];
    for (const v of list) yield* visit(i + 1, { ...values, [key]: v });
  }
  yield* visit(0, {});
}
