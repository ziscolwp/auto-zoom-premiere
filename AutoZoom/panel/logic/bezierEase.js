(function (root) {
  "use strict";

  // Cubic bezier from (0,0) to (1,1) with control points (x1,y1), (x2,y2) —
  // same model as CSS cubic-bezier(). Solve t for a given x (Newton with
  // bisection fallback), then evaluate y(t).
  const A = (a1, a2) => 1.0 - 3.0 * a2 + 3.0 * a1;
  const B = (a1, a2) => 3.0 * a2 - 6.0 * a1;
  const C = (a1) => 3.0 * a1;

  const calc = (t, a1, a2) => ((A(a1, a2) * t + B(a1, a2)) * t + C(a1)) * t;
  const slope = (t, a1, a2) =>
    3.0 * A(a1, a2) * t * t + 2.0 * B(a1, a2) * t + C(a1);

  function solveT(x, x1, x2) {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const s = slope(t, x1, x2);
      if (Math.abs(s) < 1e-6) break;
      t -= (calc(t, x1, x2) - x) / s;
    }
    if (t >= 0 && t <= 1 && Math.abs(calc(t, x1, x2) - x) < 1e-7) return t;
    // Bisection fallback: x(t) is monotonic for x1,x2 in [0,1].
    let lo = 0, hi = 1;
    t = x;
    while (hi - lo > 1e-7) {
      if (calc(t, x1, x2) < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  }

  const bezierEase = {
    ease(x1, y1, x2, y2, x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      return calc(solveT(x, x1, x2), y1, y2);
    },
    toLUT(x1, y1, x2, y2, n = 101) {
      const lut = [];
      for (let i = 0; i < n; i++) {
        lut.push(bezierEase.ease(x1, y1, x2, y2, i / (n - 1)));
      }
      return lut;
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = bezierEase;
  } else {
    root.bezierEase = bezierEase;
  }
})(typeof window !== "undefined" ? window : globalThis);
