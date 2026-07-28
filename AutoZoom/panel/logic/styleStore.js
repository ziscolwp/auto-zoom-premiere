(function (root) {
  "use strict";

  // A style is one click's worth of decisions: direction, amount, curve,
  // blur and how much of the clip to cover. Bundling them is the whole point —
  // the common case should never cost more than a single button press.
  const MIN_SCALE = 10;
  const MAX_SCALE = 1000;
  const MIN_SECONDS = 0.05;
  const MAX_SECONDS = 60;
  const TYPES = ["in", "out", "static"];
  const RANGE_MODES = ["clip", "playhead", "centered"];
  const DEFAULT_RANGE = { mode: "clip", seconds: 0.5 };

  const defaults = [
    { id: "s-punch", label: "Punch In", type: "in", scale: 120, curveId: "punch", blur: true },
    { id: "s-soft", label: "Soft In", type: "in", scale: 110, curveId: "ease-out", blur: true },
    { id: "s-big", label: "Big In", type: "in", scale: 150, curveId: "expo-out", blur: true },
    { id: "s-out", label: "Pull Out", type: "out", scale: 120, curveId: "ease-out", blur: true },
    { id: "s-static", label: "Static", type: "static", scale: 120, curveId: "linear", blur: false },
  ];

  function describe(style) {
    if (style.type === "static") return `${style.scale}% held`;
    return style.type === "in" ? `100 → ${style.scale}%` : `${style.scale} → 100%`;
  }

  function validateRange(range) {
    if (!range || typeof range !== "object" || !RANGE_MODES.includes(range.mode)) {
      throw new Error(`Style range must be one of: ${RANGE_MODES.join(", ")}.`);
    }
    if (typeof range.seconds !== "number" || !isFinite(range.seconds)) {
      throw new Error("Style duration must be a number.");
    }
    if (range.seconds < MIN_SECONDS || range.seconds > MAX_SECONDS) {
      throw new Error(`Style duration must be between ${MIN_SECONDS} and ${MAX_SECONDS}s.`);
    }
  }

  function validate(style) {
    if (!style || typeof style !== "object") throw new Error("Style must be an object.");
    if (!TYPES.includes(style.type)) {
      throw new Error(`Style type must be one of: ${TYPES.join(", ")}.`);
    }
    if (typeof style.scale !== "number" || !isFinite(style.scale)) {
      throw new Error("Style amount must be a number.");
    }
    if (style.scale < MIN_SCALE || style.scale > MAX_SCALE) {
      throw new Error(`Style amount must be between ${MIN_SCALE} and ${MAX_SCALE}.`);
    }
    if (typeof style.curveId !== "string" || !style.curveId) {
      throw new Error("Style must name a curve.");
    }
    if (typeof style.blur !== "boolean") throw new Error("Style blur must be true or false.");
    validateRange(style.range);
    return style;
  }

  const clone = (style) => ({ ...style, range: { ...style.range } });

  const styleStore = {
    DEFAULT_RANGE,
    RANGE_MODES,
    defaults() {
      return defaults.map((s) => clone({ ...s, range: DEFAULT_RANGE }));
    },
    validate,
    describe,
    addStyle(list, style) {
      const candidate = { ...style, range: { ...(style.range || DEFAULT_RANGE) } };
      candidate.label = String(candidate.label || "").trim() || describe(candidate);
      validate(candidate);
      const id = "s" + Date.now().toString(36) + Math.floor(Math.random() * 1e4);
      return [...list, { ...candidate, id }];
    },
    removeStyle(list, id) {
      return list.filter((s) => s.id !== id);
    },
    updateStyle(list, id, patch) {
      return list.map((s) => {
        if (s.id !== id) return s;
        const next = { ...s, ...patch, range: { ...s.range, ...(patch.range || {}) } };
        return validate(next) && next;
      });
    },
    // localStorage is user-editable and survives version changes, so anything
    // read back is untrusted: keep what still validates, drop what doesn't,
    // and never hand back an empty row the user can't recover from.
    sanitize(raw) {
      if (!Array.isArray(raw)) return styleStore.defaults();
      const clean = [];
      for (const entry of raw) {
        if (!entry || typeof entry !== "object") continue;
        const candidate = clone({ ...entry, range: { ...DEFAULT_RANGE, ...(entry.range || {}) } });
        try {
          validate(candidate);
        } catch (e) {
          continue;
        }
        if (typeof candidate.id !== "string" || !candidate.id) continue;
        if (clean.some((s) => s.id === candidate.id)) continue;
        clean.push(candidate);
      }
      return clean.length ? clean : styleStore.defaults();
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = styleStore;
  } else {
    root.styleStore = styleStore;
  }
})(typeof window !== "undefined" ? window : globalThis);
