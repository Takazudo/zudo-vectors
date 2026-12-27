import { resolve, fields } from "../contract/geometry.js";
import { scene } from "../review/render.js";

export function geometry(leaf, parameters, placement) {
  return resolve(leaf.subject, leaf.cell, parameters, placement);
}
export function toSVG(leaf, options = {}) {
  fields(options, "", "size parameters theme mode");
  const { size, parameters, theme = "light", mode = "color" } = options;
  if (size !== undefined && (!Number.isFinite(size) || size <= 0))
    throw new TypeError("Expected size to be a positive number");
  if (!["light", "dark"].includes(theme) || !["mono", "color"].includes(mode))
    throw new TypeError("Unknown theme or mode");
  // Bootstrap's empty viewBox probe is not a drawable vector.
  if (!leaf.subject) {
    if (leaf.nodes?.length !== 0) throw new TypeError("Unknown shape");
    if (
      !Array.isArray(leaf.viewBox) ||
      leaf.viewBox.length !== 4 ||
      !leaf.viewBox.every(Number.isFinite)
    )
      throw new TypeError("Expected viewBox");
    return `<svg viewBox="${leaf.viewBox.join(" ")}"/>`;
  }
  const r = geometry(leaf, parameters);
  const width = size ?? r.width,
    height = size === undefined ? r.height : size / r.aspect;
  if (!Number.isFinite(height) || height <= 0)
    throw new TypeError("Invalid height");
  return scene(
    { ...r, outlines: leaf.outlines, lettering: leaf.lettering },
    theme,
    mode,
  )
    .replace("<svg ", '<svg aria-hidden="true" focusable="false" ')
    .replace(
      `width="${r.width}" height="${r.height}"`,
      `width="${width}" height="${height}"`,
    );
}
// Return a standalone expression for both JSX parsers. Escape braces in
// edited text as entities so text can never become a JavaScript expression.
export function toJSX(leaf, options) {
  return toSVG(leaf, options)
    .replace(
      /\b(fill-rule|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|font-family|font-size|text-rendering|xml:space)(?==")/g,
      (name) => name.replace(/[-:](.)/, (_, c) => c.toUpperCase()),
    )
    .replaceAll("{", "&#123;")
    .replaceAll("}", "&#125;");
}
export const toTSX = toJSX;
