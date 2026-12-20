// Path data back to absolute points, for the tests (not a test file: tests/*.test.mjs only). The hub writes a chart's
// paths short since Dec 20, 2026 (lib/hub/viz/marks.ts pathPen): each subpath's first point absolute, every later one
// relative to the point before it, on the 1/10 px grid. These helpers read both that form and the old absolute one
// (M, L, H, V, A, Q, Z), so a test checks the points drawn, never how they are spelled.

/** The numbers and commands of path data, as the SVG grammar splits them ("1.5.5" is 1.5 and .5, "1-2" is 1 and -2). */
function tokens(d) {
  const out = d.match(/[MmLlHhVvZzAaQq]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
  // nothing else may be in the string but separators
  const rest = d.replace(/[MmLlHhVvZzAaQq]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g, "").replace(/[\s,]/g, "");
  if (rest) throw new Error(`unexpected characters in path data: ${JSON.stringify(rest)} in ${d.slice(0, 80)}`);
  return out;
}

/**
 * Every command of the path with its end point in absolute tenths of a px: [{ c: "M" | "L" | "Z" | "A" | "Q", x, y }]
 * (H and V become L, relative commands absolute). Coordinates are summed as whole tenths, so a relative path that
 * draws the same points as an absolute one reads exactly the same here.
 */
export function pathCommands(d) {
  const t = tokens(d);
  const T = (s) => Math.round(Number(s) * 10);
  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  const out = [];
  const isCmd = (s) => /^[A-Za-z]$/.test(s);
  const num = () => {
    if (i >= t.length || isCmd(t[i])) throw new Error(`a number expected at ${i} in ${d.slice(0, 80)}`);
    return T(t[i++]);
  };
  while (i < t.length) {
    if (isCmd(t[i])) cmd = t[i++];
    else if (!cmd || /[Zz]/.test(cmd)) throw new Error(`a number without a command in ${d.slice(0, 80)}`);
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case "M": {
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        sx = cx;
        sy = cy;
        out.push({ c: "M", x: cx, y: cy });
        // a bare pair after a moveto is a lineto of the same kind
        cmd = rel ? "l" : "L";
        break;
      }
      case "L": {
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        out.push({ c: "L", x: cx, y: cy });
        break;
      }
      case "H": {
        const x = num();
        cx = rel ? cx + x : x;
        out.push({ c: "L", x: cx, y: cy });
        break;
      }
      case "V": {
        const y = num();
        cy = rel ? cy + y : y;
        out.push({ c: "L", x: cx, y: cy });
        break;
      }
      case "Z":
        cx = sx;
        cy = sy;
        out.push({ c: "Z", x: cx, y: cy });
        break;
      case "A": {
        const a = [num(), num(), num(), num(), num()];
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        out.push({ c: "A", a, x: cx, y: cy });
        break;
      }
      case "Q": {
        const qx = num();
        const qy = num();
        const x = num();
        const y = num();
        const q = rel ? [cx + qx, cy + qy] : [qx, qy];
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        out.push({ c: "Q", q, x: cx, y: cy });
        break;
      }
      default:
        throw new Error(`unknown command ${cmd}`);
    }
  }
  return out;
}

/** The path as one canonical string of absolute commands in tenths ("M12,34 L15,30 Z"): equal when two paths draw the same. */
export function pathKey(d) {
  return pathCommands(d)
    .map((p) => (p.c === "Z" ? "Z" : p.c === "A" ? `A${p.a.join(",")},${p.x},${p.y}` : p.c === "Q" ? `Q${p.q.join(",")},${p.x},${p.y}` : `${p.c}${p.x},${p.y}`))
    .join(" ");
}

/** The points of a path in px ([x, y] pairs, the end of every command but Z), as the old absolute form printed them. */
export function pathPoints(d) {
  return pathCommands(d)
    .filter((p) => p.c !== "Z")
    .map((p) => [p.x / 10, p.y / 10]);
}

/** How many subpaths (movetos) a path has: one per run of a line, more where it breaks at a gap. */
export function subpaths(d) {
  return pathCommands(d).filter((p) => p.c === "M").length;
}
