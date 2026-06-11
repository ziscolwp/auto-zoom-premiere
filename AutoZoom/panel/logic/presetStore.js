(function (root) {
  "use strict";

  const MIN_SCALE = 10;
  const MAX_SCALE = 1000;

  const makePreset = (scale) => ({
    id: "p" + scale,
    label: scale + "%",
    scale,
  });

  const presetStore = {
    defaults() {
      return [110, 120, 135, 150].map(makePreset);
    },
    addPreset(list, scale) {
      if (typeof scale !== "number" || !isFinite(scale)) {
        throw new Error("Preset must be a number.");
      }
      if (scale < MIN_SCALE || scale > MAX_SCALE) {
        throw new Error(`Preset must be between ${MIN_SCALE} and ${MAX_SCALE}.`);
      }
      if (list.some((p) => p.scale === scale)) {
        throw new Error("That preset already exists.");
      }
      return [...list, makePreset(scale)];
    },
    removePreset(list, id) {
      return list.filter((p) => p.id !== id);
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = presetStore;
  } else {
    root.presetStore = presetStore;
  }
})(typeof window !== "undefined" ? window : globalThis);
