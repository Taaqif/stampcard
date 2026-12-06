// Stamp mark geometry. Plain JS so both the app (via stamp.d.mts) and scripts/brand.mjs (Node) use the same code.
// Tune these live at /brand-lab (dev), then paste the copied values into STAMP_DEFAULTS.

/**
 * Geometry in a 64×64 box, before the tilt. Outer edge per side: corner piece, then round notch / bump pairs, ending
 * on a corner piece. bumpHeight 0 = flat teeth; squareCorners = straight corner pieces instead of rounded teeth.
 */
export const STAMP_DEFAULTS = {
  lo: 8,
  hi: 56,
  teeth: 4,
  notchChord: 5.2,
  notchDepth: 2.3,
  bumpHeight: 1.3,
  squareCorners: true,
  frame: 6.2,
  windowRadius: 1.4,
  starR: 11.4,
  starRi: 5.7,
  starRound: 3.4,
  starCy: 32.6,
  tilt: -13,
};

const f = (n) => Math.round(n * 1000) / 1000;
const arcRadius = (chord, sagitta) => (chord * chord) / 4 / (2 * sagitta) + sagitta / 2;

/** Outer (perforated) edge, walked clockwise. */
export function outerPath(g = STAMP_DEFAULTS) {
  const L = (g.hi - g.lo) / g.teeth;
  const c = Math.min(g.notchChord, L - 0.01);
  const b = L - c;
  const rn = g.notchDepth > 0 ? arcRadius(c, g.notchDepth) : 0;
  const flat = !(g.bumpHeight > 0);
  const rb = flat ? 0 : arcRadius(b, g.bumpHeight);
  const rh = flat || g.squareCorners ? 0 : arcRadius(b / 2, g.bumpHeight * 0.55);
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let x = g.lo, y = g.lo, dx = 0, dy = 0;
  let d = `M${x},${y}`;
  const step = (len, r, sweep) => {
    x += dx * len;
    y += dy * len;
    d += r ? `A${f(r)},${f(r)} 0 0 ${sweep} ${f(x)},${f(y)}` : `L${f(x)},${f(y)}`; // r 0 → straight
  };
  for (const [ddx, ddy] of dirs) {
    [dx, dy] = [ddx, ddy];
    step(b / 2, rh, 1);
    for (let i = 0; i < g.teeth; i++) {
      step(c, rn, 0); // notch, curving in
      const last = i === g.teeth - 1;
      step(last ? b / 2 : b, last ? rh : rb, 1); // tooth / bump, curving out
    }
  }
  return d + "Z";
}

/** The stamp's window (rounded square). */
export function windowPath(g = STAMP_DEFAULTS) {
  const a = g.lo + g.frame, w = g.hi - g.lo - 2 * g.frame, r = Math.min(g.windowRadius, w / 2), e = a + w;
  return `M${f(a + r)},${f(a)}H${f(e - r)}A${r},${r} 0 0 1 ${f(e)},${f(a + r)}V${f(e - r)}A${r},${r} 0 0 1 ${f(e - r)},${f(e)}H${f(a + r)}A${r},${r} 0 0 1 ${f(a)},${f(e - r)}V${f(a + r)}A${r},${r} 0 0 1 ${f(a + r)},${f(a)}Z`;
}

export function starPoints(g = STAMP_DEFAULTS) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? g.starRi : g.starR;
    return `${f(32 + r * Math.cos(a))},${f(g.starCy + r * Math.sin(a))}`;
  }).join(" ");
}

/** Everything a renderer needs. */
export function stampPaths(g = STAMP_DEFAULTS) {
  return { tilt: g.tilt, outer: outerPath(g), window: windowPath(g), star: starPoints(g), starRound: g.starRound };
}
