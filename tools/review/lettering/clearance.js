// Chords approximate the *boundary* within EPS local units. Inflate both
// participants, then test contour crossings AND filled containment.
const EPS = 0.008,
  TAU = 2 * Math.PI;
const origin = [80, 80];
const sq = (x) => x * x;
function distance(p, a, b) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    u = p[0] - a[0],
    v = p[1] - a[1];
  const t = Math.max(0, Math.min(1, (x * u + y * v) / (x * x + y * y || 1)));
  return sq(u - t * x) + sq(v - t * y);
}
function turn(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
function touches(a, b, c, d, r) {
  if (
    Math.max(a[0], b[0]) + r < Math.min(c[0], d[0]) ||
    Math.max(c[0], d[0]) + r < Math.min(a[0], b[0]) ||
    Math.max(a[1], b[1]) + r < Math.min(c[1], d[1]) ||
    Math.max(c[1], d[1]) + r < Math.min(a[1], b[1])
  )
    return false;
  if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0)
    return true;
  return (
    Math.min(
      distance(a, c, d),
      distance(b, c, d),
      distance(c, a, b),
      distance(d, a, b),
    ) <=
    r * r
  );
}
function spend(work, n = 1) {
  if ((work.left -= n) < 0) throw Error("collision-budget");
}
function contour(work, margin, filled = true, even = false) {
  let first, last;
  const geom = {
    edges: [],
    seeds: [],
    left: Infinity,
    right: -Infinity,
    top: Infinity,
    bottom: -Infinity,
    margin: margin + EPS,
    filled,
    even,
  };
  function add(p) {
    spend(work);
    if (++work.vertices > 131072) throw Error("vertex-budget");
    if (!first) {
      first = p;
      geom.seeds.push(p);
    } else geom.edges.push([last, p]);
    last = p;
    geom.left = Math.min(geom.left, p[0]);
    geom.right = Math.max(geom.right, p[0]);
    geom.top = Math.min(geom.top, p[1]);
    geom.bottom = Math.max(geom.bottom, p[1]);
  }
  function close() {
    if (first && filled) add(first);
    first = last = null;
  }
  function curve(ps, depth = 0) {
    const end = ps.at(-1);
    // The control hull is inside the convex EPS capsule of the chord.
    if (ps.slice(1, -1).every((p) => distance(p, ps[0], end) <= EPS * EPS)) {
      add(end);
      return;
    }
    if (depth >= 12) throw Error("curve-budget");
    const lo = [],
      hi = [];
    while (ps.length) {
      lo.push(ps[0]);
      hi.unshift(ps.at(-1));
      ps = ps
        .slice(1)
        .map(([x, y], i) => [(x + ps[i][0]) / 2, (y + ps[i][1]) / 2]);
    }
    curve(lo, depth + 1);
    curve(hi, depth + 1);
  }
  function circle(cx, cy, r, start, sweep) {
    // Sagitta r*(1-cos(delta/2)) <= r*delta²/8.
    const count = Math.max(
      4,
      Math.ceil(Math.abs(sweep) * Math.sqrt(r / (8 * EPS))),
    );
    for (let i = 1; i <= count; i++) {
      const a = start + (sweep * i) / count;
      add([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  function draw(code, pts) {
    if (code === "M") {
      close();
      add(pts[0]);
    } else if (code === "Z") {
      if (!first) throw Error("obstacle-path");
      add(first);
    } else if (!first) throw Error("obstacle-path");
    else if (code === "L") add(pts[0]);
    else if (code === "Q" || code === "C") curve([last, ...pts]);
    else throw Error("obstacle-path");
  }
  function obstacle(n) {
    if (n.kind === "circle") {
      add([n.cx + n.r, n.cy]);
      circle(n.cx, n.cy, n.r, 0, TAU);
      add(first);
    } else if (n.kind === "rect") {
      // Bounding a filled rounded rectangle by the outer box is conservative.
      const { x, y, width: w, height: h } = n;
      add([x, y]);
      add([x + w, y]);
      add([x + w, y + h]);
      add([x, y + h]);
      add(first);
    } else
      for (const [op, ...args] of n.d) {
        if (op === "H") add([args[0], last[1]]);
        else if (op === "V") add([last[0], args[0]]);
        else if (op === "A") {
          // The stamp rings consist of exact horizontal circular diameters.
          const [r, ry, rotation, , cw, x, y] = args;
          if (
            r !== ry ||
            rotation !== 0 ||
            y !== last[1] ||
            Math.abs(last[0] - x) !== 2 * r
          )
            throw Error("unsupported-obstacle-arc");
          circle(
            (last[0] + x) / 2,
            y,
            r,
            x > last[0] ? Math.PI : 0,
            cw ? Math.PI : -Math.PI,
          );
          add([x, y]);
        } else {
          const pts = [];
          for (let i = 0; i < args.length; i += 2)
            pts.push(args.slice(i, i + 2));
          draw(op, pts);
        }
      }
    close();
    return geom;
  }
  return { geom, draw, close, obstacle };
}
function inside(g, p, work) {
  if (!g.filled) return false;
  spend(work, g.edges.length);
  let winding = 0;
  for (const [a, b] of g.edges) {
    if (a[1] <= p[1] && b[1] > p[1] && turn(a, b, p) > 0) winding++;
    if (a[1] > p[1] && b[1] <= p[1] && turn(a, b, p) < 0) winding--;
  }
  return g.even ? !!(winding % 2) : winding !== 0;
}
function overlaps(g, h, work) {
  const r = g.margin + h.margin;
  spend(work);
  if (
    g.right + r < h.left ||
    h.right + r < g.left ||
    g.bottom + r < h.top ||
    h.bottom + r < g.top
  )
    return false;
  spend(work, h.edges.length);
  for (const [a, b] of h.edges) {
    if (
      Math.max(a[0], b[0]) + r < g.left ||
      Math.min(a[0], b[0]) - r > g.right ||
      Math.max(a[1], b[1]) + r < g.top ||
      Math.min(a[1], b[1]) - r > g.bottom
    )
      continue;
    spend(work, g.edges.length);
    for (const [c, d] of g.edges) if (touches(a, b, c, d, r)) return true;
  }
  return (
    g.seeds.some((p) => inside(h, p, work)) ||
    h.seeds.some((p) => inside(g, p, work))
  );
}
function within(g, box, arc, work) {
  const r = g.margin;
  if (g.left < r || g.right > 160 - r || g.top < r || g.bottom > 160 - r)
    return false;
  if (!arc) {
    const [x, y, w, h] = box;
    return (
      g.left >= x + r &&
      g.top >= y + r &&
      g.right <= x + w - r &&
      g.bottom <= y + h - r
    );
  }
  const { inner, outer, start, sweep, direction, padding } = arc;
  const angle = (start * TAU) / 360,
    length = (sweep * TAU) / 360,
    sign = direction === "cw" ? 1 : -1;
  const rays = [angle, angle + sign * length].map((t) => [
    80 + 128 * Math.cos(t),
    80 + 128 * Math.sin(t),
  ]);
  const min = inner + padding + r,
    max = outer - padding - r;
  if (max <= min || inside(g, origin, work)) return false;
  for (const [a, b] of g.edges) {
    if (
      sq(a[0] - 80) + sq(a[1] - 80) > max * max ||
      distance(origin, a, b) < min * min
    )
      return false;
    if (sweep === 360) continue;
    const theta = sign * (Math.atan2(a[1] - 80, a[0] - 80) - angle);
    if (
      ((theta % TAU) + TAU) % TAU > length ||
      rays.some((p) => touches(a, b, origin, p, r + padding))
    )
      return false;
  }
  return true;
}
export function environment(r) {
  const work = { left: 24000000, vertices: 0 },
    obstacles = [];
  for (const [i, n] of r.nodes.entries()) {
    if (n.kind === "text") continue;
    if (
      i === 0 &&
      r.family === "duotone" &&
      n.kind === "circle" &&
      n.fill &&
      !n.stroke &&
      n.opacity <= 0.25 &&
      n.cx === 80 &&
      n.cy === 80 &&
      n.r >= r.regions.text.arc.outer &&
      ["text", "innerText"].every(
        (k) => r.regions[k].corners && covers(r.regions[k].box, n.r),
      )
    )
      continue;
    // Four half-widths cover SVG's default miter limit, including square caps.
    const pad = (n.strokeWidth || 0) * (n.kind === "circle" ? 0.5 : 2);
    obstacles.push(
      contour(work, pad, !!n.fill || !!n.rx, n.fillRule === "evenodd").obstacle(
        n,
      ),
    );
  }
  for (const {
    kind,
    box: [x, y, width, height],
  } of Object.values(r.regions))
    if (kind === "negative")
      obstacles.push(
        contour(work, 0).obstacle({ kind: "rect", x, y, width, height }),
      );
  return { work, obstacles };
}
function covers([x, y, w, h], r) {
  return (
    sq(Math.max(Math.abs(x - 80), Math.abs(x + w - 80))) +
      sq(Math.max(Math.abs(y - 80), Math.abs(y + h - 80))) <=
    r * r
  );
}
export function verify(
  placements,
  outlines,
  box,
  arc,
  stroke,
  env,
  prior = [],
) {
  const { work, obstacles } = env,
    ink = [];
  work.vertices = 0;
  for (const {
    gid,
    from,
    matrix: [a, b, c, d, e, f],
  } of placements) {
    if (outlines[gid].length === 0) continue;
    const pen = contour(work, stroke / 2);
    for (const [op, ...args] of outlines[gid]) {
      const pts = [];
      for (let i = 0; i < args.length; i += 2) {
        const x = args[i],
          y = args[i + 1];
        pts.push([a * x + c * y + e, b * x + d * y + f]);
      }
      pen.draw("MLCZ"[op], pts);
    }
    pen.close();
    const g = pen.geom;
    if (
      !within(g, box, arc, work) ||
      obstacles.some((h) => overlaps(g, h, work)) ||
      prior.some((h) => overlaps(g, h, work)) ||
      ink.some((h) => h.from !== from && overlaps(g, h, work))
    )
      return null;
    g.from = from;
    ink.push(g);
  }
  return ink;
}
