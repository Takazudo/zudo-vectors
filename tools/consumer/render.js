// Closed projection of trusted package nodes, shared by all three fixture hosts.
export function icon(h, leaf, accent = "currentColor") {
  if (leaf.palette) return vector(h, leaf, accent);
  function draw(n) {
    const attrs = {};
    if (n.opacity !== undefined) attrs.opacity = n.opacity;
    if (n.kind === "g") {
      if (n.transform)
        attrs.transform = n.transform
          .map(([op, ...args]) => op + "(" + args.join(" ") + ")")
          .join(" ");
      return h("g", attrs, n.children.map(draw));
    }
    const fields = {
      circle: ["cx", "cy", "r"],
      rect: ["x", "y", "width", "height", "rx"],
      path: ["fill-rule", "stroke-linecap", "stroke-linejoin"],
    };
    for (const field of [...fields[n.kind], "stroke-width"])
      if (n[field] !== undefined) attrs[field] = n[field];
    if (n.kind === "path") attrs.d = n.d.map((op) => op.join(" ")).join(" ");
    for (const field of ["fill", "stroke"])
      if (n[field])
        attrs[field] =
          n[field] === "none"
            ? "none"
            : n[field] === "ink"
              ? "currentColor"
              : accent;
    return h(n.kind, attrs, []);
  }
  return h(
    "svg",
    {
      "aria-hidden": "true",
      width: 18,
      height: 18,
      fill: "none",
      viewBox: leaf.viewBox.join(" "),
    },
    leaf.nodes.map(draw),
  );
}
export function dom(tag, attrs, children) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs))
    el.setAttribute(name, value);
  el.append(...children);
  return el;
}

// Match the contract review renderer. Unrecognised authored colours remain literal.
export const darkColors = {
  "#332e28": "#faf7f1",
  "#f7f6f3": "#161513",
  "#9a4919": "#e9aa79",
  "#196fa1": "#77caf0",
  "#6649ac": "#bcabff",
  "#ad4924": "#ffa580",
  "#167462": "#69daba",
  "#ab3b6c": "#ffa3c8",
  "#946207": "#f6c462",
};

// Only resolved records enter the site. Each viewport preserves its own proportions.
function vector(h, leaf, mode) {
  function color(role) {
    if (!role) return "none";
    const c = leaf.palette[role].toLowerCase();
    if (mode === "mono") return "currentColor";
    if (mode === "light") return c;
    if (mode === "dark") return darkColors[c] ?? c;
    return "var(--vector-mono,var(--v" + c.slice(1) + "," + c + "))";
  }
  const body = leaf.nodes.map((n) => {
    const attrs = { fill: color(n.fill) };
    if (n.stroke)
      Object.assign(attrs, {
        stroke: color(n.stroke),
        "stroke-width": n.strokeWidth,
      });
    if (n.opacity !== undefined) attrs.opacity = n.opacity;
    if (n.kind === "glyphs" && n.stroke && n.transform.startsWith("matrix("))
      attrs["stroke-linejoin"] = "round";
    if (n.kind === "glyphs")
      return h(
        "g",
        { ...attrs, transform: n.transform },
        n.paths.map((d) => h("path", { d }, [])),
      );
    if (n.kind === "path") {
      attrs.d = n.d.map((op) => op.join(" ")).join(" ");
      if (n.fillRule) attrs["fill-rule"] = n.fillRule;
      if (n.linecap) attrs["stroke-linecap"] = n.linecap;
      if (n.linejoin) attrs["stroke-linejoin"] = n.linejoin;
      if (n.dash) attrs["stroke-dasharray"] = n.dash.join(" ");
    } else {
      const fields = {
        rect: ["x", "y", "width", "height", "rx"],
        circle: ["cx", "cy", "r"],
      };
      for (const key of fields[n.kind]) attrs[key] = n[key];
    }
    return h(n.kind, attrs, []);
  });
  return h(
    "svg",
    {
      "aria-hidden": "true",
      width: leaf.width,
      height: leaf.height,
      fill: "none",
      viewBox: leaf.viewBox.join(" "),
    },
    [h("g", { transform: "matrix(" + leaf.matrix.join(" ") + ")" }, body)],
  );
}
