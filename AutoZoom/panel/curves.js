"use strict";

// Curve preset row + 2-handle bezier editor. Exposes window.curveUI.
// Selection drives what applyZoom bakes; "linear" means "no baking".
const curveUI = (() => {
  const CURVES_KEY = "az.curves";
  const SELECTED_KEY = "az.curveSelected";
  const THUMB_W = 68, THUMB_H = 46;
  const PAD = 18; // editor canvas padding, leaves room for overshoot handles

  let curves = [];
  let selectedId = "linear";
  let editing = false; // true while the curve editor (pencil) is open
  let dragHandle = null; // 1 | 2 | null

  const els = {};
  const listeners = [];

  function notify() {
    for (const fn of listeners) fn(selectedId);
  }

  function load() {
    try {
      const raw = localStorage.getItem(CURVES_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved) && saved.length > 0) return saved;
      }
    } catch (e) { /* corrupted storage falls through to defaults */ }
    return curveStore.defaults();
  }

  function save() {
    localStorage.setItem(CURVES_KEY, JSON.stringify(curves));
    localStorage.setItem(SELECTED_KEY, selectedId);
  }

  function selected() {
    // Falling back to a linear stand-in (never curves[0]) guarantees a bad
    // stored id can't silently bake the first visible curve.
    return curves.find((c) => c.id === selectedId)
      || { id: "linear", label: "Linear", params: [1 / 3, 1 / 3, 2 / 3, 2 / 3], builtin: true };
  }

  // --- drawing ---------------------------------------------------------------

  function drawCurve(ctx, w, h, pad, params, color) {
    const [x1, y1, x2, y2] = params;
    const X = (x) => pad + x * (w - 2 * pad);
    const Y = (y) => h - pad - y * (h - 2 * pad);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    ctx.bezierCurveTo(X(x1), Y(y1), X(x2), Y(y2), X(1), Y(1));
    ctx.stroke();
  }

  function drawThumb(canvas, params, isActive) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, THUMB_W, THUMB_H);
    drawCurve(ctx, THUMB_W, THUMB_H, 6, params, isActive ? "#7db8f0" : "#8a8a8a");
  }

  function drawEditor() {
    const canvas = els.canvas;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const [x1, y1, x2, y2] = selected().params;
    const X = (x) => PAD + x * (w - 2 * PAD);
    const Y = (y) => h - PAD - y * (h - 2 * PAD);

    ctx.clearRect(0, 0, w, h);
    // unit box + diagonal reference
    ctx.strokeStyle = "#3a3a3a";
    ctx.lineWidth = 1;
    ctx.strokeRect(X(0), Y(1), w - 2 * PAD, h - 2 * PAD);
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    ctx.lineTo(X(1), Y(1));
    ctx.stroke();

    // handle arms
    ctx.strokeStyle = "#c9973a";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(x1), Y(y1));
    ctx.moveTo(X(1), Y(1)); ctx.lineTo(X(x2), Y(y2));
    ctx.stroke();

    drawCurve(ctx, w, h, PAD, selected().params, "#7db8f0");

    // handle knobs
    for (const pt of [[x1, y1], [x2, y2]]) {
      ctx.fillStyle = "#c9973a";
      ctx.beginPath();
      ctx.arc(X(pt[0]), Y(pt[1]), 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- rendering ---------------------------------------------------------------

  function renderPresets() {
    els.presets.innerHTML = "";
    for (const c of curves) {
      // Linear IS the deselected state — it never renders as a chip, so an
      // empty selection shows a blank row instead of highlighting a graph.
      if (c.id === "linear") continue;
      const btn = document.createElement("button");
      btn.title = c.label;
      btn.classList.toggle("active", c.id === selectedId);
      const thumb = document.createElement("canvas");
      thumb.width = THUMB_W;
      thumb.height = THUMB_H;
      btn.appendChild(thumb);
      btn.addEventListener("click", () => {
        // Clicking the active curve deselects it back to Linear, so a plain
        // 2-key zoom is always one click away.
        selectedId = c.id === selectedId ? "linear" : c.id;
        save();
        renderPresets();
        drawEditor();
        notify();
      });
      if (editing && !c.builtin) {
        const del = document.createElement("span");
        del.className = "del";
        del.textContent = "×";
        del.addEventListener("click", (event) => {
          event.stopPropagation();
          curves = curveStore.removePreset(curves, c.id);
          if (selectedId === c.id) selectedId = "linear";
          save();
          renderPresets();
          drawEditor();
          notify();
        });
        btn.appendChild(del);
      }
      els.presets.appendChild(btn);
      drawThumb(thumb, c.params, c.id === selectedId);
    }
  }

  // --- editor interaction --------------------------------------------------------

  function canvasToCurve(event) {
    const rect = els.canvas.getBoundingClientRect();
    const w = els.canvas.width, h = els.canvas.height;
    const cx = (event.clientX - rect.left) * (w / rect.width);
    const cy = (event.clientY - rect.top) * (h / rect.height);
    return {
      x: (cx - PAD) / (w - 2 * PAD),
      y: (h - PAD - cy) / (h - 2 * PAD),
    };
  }

  function nearestHandle(pt) {
    const [x1, y1, x2, y2] = selected().params;
    const d1 = Math.hypot(pt.x - x1, pt.y - y1);
    const d2 = Math.hypot(pt.x - x2, pt.y - y2);
    if (Math.min(d1, d2) > 0.18) return null;
    return d1 <= d2 ? 1 : 2;
  }

  function bindEditor() {
    els.canvas.addEventListener("mousedown", (event) => {
      dragHandle = nearestHandle(canvasToCurve(event));
    });
    window.addEventListener("mousemove", (event) => {
      if (!dragHandle) return;
      const pt = canvasToCurve(event);
      const params = [...selected().params];
      const xi = dragHandle === 1 ? 0 : 2;
      params[xi] = Math.min(1, Math.max(0, pt.x));
      params[xi + 1] = Math.min(1.5, Math.max(-0.5, pt.y));
      // Dragging edits the selected object in place (a scratch copy for the
      // session); the shape only persists when saved as a preset.
      selected().params = params;
      renderPresets();
      drawEditor();
    });
    window.addEventListener("mouseup", () => { dragHandle = null; });

    els.editToggle.addEventListener("click", () => {
      const hidden = els.editor.classList.toggle("hidden");
      els.editToggle.setAttribute("aria-expanded", String(!hidden));
      // Edit mode adds a × to saved (non-builtin) chips so they can be removed.
      editing = !hidden;
      renderPresets();
      if (!hidden) drawEditor();
    });

    els.saveBtn.addEventListener("click", () => {
      try {
        curves = curveStore.addPreset(curves, els.name.value, selected().params);
        selectedId = curves[curves.length - 1].id;
        els.name.value = "";
        save();
        renderPresets();
        drawEditor();
        notify();
      } catch (e) {
        showBanner(e.message);
      }
    });
  }

  // --- public API ------------------------------------------------------------------

  return {
    init() {
      els.presets = document.getElementById("curve-presets");
      els.editor = document.getElementById("curve-editor");
      els.canvas = document.getElementById("curve-canvas");
      els.name = document.getElementById("curve-name");
      els.saveBtn = document.getElementById("btn-save-curve");
      els.editToggle = document.getElementById("curve-edit-toggle");
      curves = load();
      selectedId = localStorage.getItem(SELECTED_KEY) || "linear";
      if (!curves.some((c) => c.id === selectedId)) selectedId = "linear";
      bindEditor();
      renderPresets();
    },
    getLUT() {
      return curveUI.lutFor(selectedId);
    },
    // Styles store a curve by id, so the LUT has to be reachable without
    // touching the chip selection - applying a style must not move the
    // custom section's curve out from under the user.
    lutFor(curveId) {
      const c = curves.find((x) => x.id === curveId);
      if (!c || c.id === "linear") return null;
      return bezierEase.toLUT(c.params[0], c.params[1], c.params[2], c.params[3], 101);
    },
    paramsFor(curveId) {
      const c = curves.find((x) => x.id === curveId);
      return c ? [...c.params] : null;
    },
    labelFor(curveId) {
      const c = curves.find((x) => x.id === curveId);
      return c ? c.label : "Linear";
    },
    selectedId() {
      return selectedId;
    },
    // Shared with the style grid so both draw the same shape the same way.
    // `color` lets a caller tint the stroke (style tiles colour it by direction);
    // without it the chip's own active/inactive blue-grey is used.
    drawInto(canvas, params, isActive, color) {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const stroke = color || (isActive ? "#7db8f0" : "#8a8a8a");
      drawCurve(ctx, canvas.width, canvas.height, 5, params, stroke);
    },
    onChange(fn) {
      listeners.push(fn);
    },
  };
})();
