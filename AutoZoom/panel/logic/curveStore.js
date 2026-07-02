(function (root) {
  "use strict";

  // params = [x1, y1, x2, y2] per CSS cubic-bezier. x values must stay in
  // 0..1 (keeps time monotonic); y may overshoot for punchy curves.
  const builtins = [
    { id: "linear", label: "Linear", params: [1 / 3, 1 / 3, 2 / 3, 2 / 3] },
    { id: "ease-out", label: "Ease Out", params: [0.215, 0.61, 0.355, 1] },
    { id: "ease-in-out", label: "Ease In-Out", params: [0.645, 0.045, 0.355, 1] },
    { id: "expo-out", label: "Expo Out", params: [0.19, 1, 0.22, 1] },
    { id: "punch", label: "Punch", params: [0.12, 0.9, 0.2, 1] },
  ];

  function validateParams(params) {
    if (!Array.isArray(params) || params.length !== 4) {
      throw new Error("Curve params must be [x1, y1, x2, y2].");
    }
    for (const v of params) {
      if (typeof v !== "number" || !isFinite(v)) {
        throw new Error("Curve params must be finite numbers.");
      }
    }
    if (params[0] < 0 || params[0] > 1 || params[2] < 0 || params[2] > 1) {
      throw new Error("Handle x values must be between 0 and 1.");
    }
  }

  const curveStore = {
    defaults() {
      return builtins.map((c) => ({ ...c, params: [...c.params], builtin: true }));
    },
    addPreset(list, label, params) {
      validateParams(params);
      let name = (label || "").trim();
      if (!name) {
        let n = 1;
        while (list.some((c) => c.label === "Custom " + n)) n++;
        name = "Custom " + n;
      }
      const id = "c" + Date.now().toString(36) + Math.floor(Math.random() * 1e4);
      return [...list, { id, label: name, params: [...params], builtin: false }];
    },
    removePreset(list, id) {
      const target = list.find((c) => c.id === id);
      if (target && target.builtin) {
        throw new Error("Built-in curves can't be removed.");
      }
      return list.filter((c) => c.id !== id);
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = curveStore;
  } else {
    root.curveStore = curveStore;
  }
})(typeof window !== "undefined" ? window : globalThis);
