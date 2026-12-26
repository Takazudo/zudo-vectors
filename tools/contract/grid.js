import { requireValue as check } from "./geometry.js";
function grid(n) {
  check(
    !n.stroke && !n.rx && ["rect", "path"].includes(n.kind),
    "Pixel needs filled orthogonal steps",
  );
  if (n.kind === "rect") {
    check([n.x, n.y, n.width, n.height].every(Number.isInteger), "Pixel grid");
    return;
  }
  let x, y, a, b;
  for (const [cmd, ...args] of n.d) {
    check(args.every(Number.isInteger), "Pixel grid");
    if (cmd === "M") {
      if (a !== undefined) check(a === x || b === y, "Diagonal closure");
      [a, b] = [x, y] = args;
    } else if (cmd === "H") x = args[0];
    else if (cmd === "V") y = args[0];
    else {
      check(cmd === "Z" || cmd === "L", "Pixel curve");
      const [u, v] = cmd === "Z" ? [a, b] : args;
      check(u === x || v === y, "Pixel diagonal");
      x = u;
      y = v;
    }
  }
  check(x === a || y === b, "Diagonal closure");
}
export function gridCheck(r) {
  const shapes = r.nodes.filter((n) => n.kind !== "text");
  check(
    r.matrix.every(Number.isInteger) &&
      r.matrix[0] * r.matrix[1] === 0 &&
      r.matrix[2] * r.matrix[3] === 0,
    "Pixel transform",
  );
  shapes.forEach(grid);
}
