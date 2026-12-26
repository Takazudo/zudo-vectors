import { icon } from "../tools/consumer/render.js";

// All geometry, including measured text, has already been reduced to paths.
// Path strings may exceed the contract's user-input length limit.
function attribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
function write(tag, attrs, children) {
  if (tag === "svg")
    attrs = {
      xmlns: "http://www.w3.org/2000/svg",
      ...attrs,
      focusable: "false",
    };
  const start =
    "<" +
    tag +
    Object.entries(attrs)
      .map(([key, value]) => " " + key + '="' + attribute(value) + '"')
      .join("");
  return children.length
    ? start + ">" + children.join("") + "</" + tag + ">"
    : start + "/>";
}
export function markup(leaf, mode = "light") {
  return icon(write, leaf, mode)
    .replaceAll("><", ">\n  <")
    .replace("  </svg>", "</svg>");
}
