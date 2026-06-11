(function (root) {
  "use strict";

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  const anchorMath = {
    normFromClick(clickX, clickY, boxWidth, boxHeight) {
      if (!boxWidth || !boxHeight) return null;
      return {
        x: clamp01(clickX / boxWidth),
        y: clamp01(clickY / boxHeight),
      };
    },
    snapCenter() {
      return { x: 0.5, y: 0.5 };
    },
    snapUpperThird() {
      return { x: 0.5, y: 1 / 3 };
    },
    isValidAnchor(a) {
      return (
        !!a &&
        typeof a.x === "number" &&
        typeof a.y === "number" &&
        a.x >= 0 && a.x <= 1 &&
        a.y >= 0 && a.y <= 1
      );
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = anchorMath;
  } else {
    root.anchorMath = anchorMath;
  }
})(typeof window !== "undefined" ? window : globalThis);
