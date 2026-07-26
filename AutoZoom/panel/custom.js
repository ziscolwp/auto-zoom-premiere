"use strict";

// The "build one by hand" half of the panel: direction, amount, range, curve,
// blur. Everything here feeds one shape - spec() - which is exactly what a
// saved style stores, so "save as style" is a copy, not a translation.
const customUI = (() => {
  const PRESETS_KEY = "az.presets";
  const BLUR_KEY = "az.motionBlur";
  const SHUTTER_KEY = "az.shutterAngle";
  const TYPE_KEY = "az.zoomType";
  const RANGE_MODE_KEY = "az.rangeMode";
  const RANGE_SECONDS_KEY = "az.rangeSeconds";

  const els = {};
  const listeners = [];

  let presets = [];
  let selectedPresetId = null;
  let zoomType = "in";
  let rangeMode = "clip";
  let editing = false;

  function notify() {
    renderSummary();
    for (const fn of listeners) fn();
  }

  // --- amount presets --------------------------------------------------------

  function loadPresets() {
    try {
      const raw = localStorage.getItem(PRESETS_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved) && saved.length > 0) return saved;
      }
    } catch (e) { /* corrupted storage falls through to defaults */ }
    return presetStore.defaults();
  }

  function savePresets() {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  }

  function renderPresets() {
    els.presets.innerHTML = "";
    for (const p of presets) {
      const btn = document.createElement("button");
      btn.textContent = p.label;
      btn.classList.toggle("active", p.id === selectedPresetId);
      btn.addEventListener("click", () => {
        selectedPresetId = p.id;
        renderPresets();
        notify();
      });
      if (editing) {
        const del = document.createElement("span");
        del.className = "del";
        del.textContent = "×";
        del.title = "Remove this amount";
        del.addEventListener("click", (event) => {
          event.stopPropagation();
          presets = presetStore.removePreset(presets, p.id);
          if (selectedPresetId === p.id) selectedPresetId = presets[0] ? presets[0].id : null;
          savePresets();
          renderPresets();
          notify();
        });
        btn.appendChild(del);
      }
      els.presets.appendChild(btn);
    }
  }

  // --- summary ---------------------------------------------------------------

  function rangeLabel() {
    if (rangeMode === "clip") return "whole clip";
    const secs = Number(els.seconds.value) || 0;
    return rangeMode === "playhead" ? `${secs}s from playhead` : `${secs}s centered`;
  }

  function renderSummary() {
    const spec = customUI.spec();
    if (!spec) {
      els.summary.textContent = "pick an amount";
      return;
    }
    const dir = spec.type === "in" ? "in" : spec.type === "out" ? "out" : "static";
    els.summary.textContent =
      `${dir} · ${spec.scale}% · ${curveUI.labelFor(spec.curveId)} · ${rangeLabel()}`;
  }

  function setExpanded(expanded) {
    els.body.classList.toggle("hidden", !expanded);
    els.toggle.setAttribute("aria-expanded", String(expanded));
    els.chev.innerHTML = expanded ? "&#9662;" : "&#9656;";
  }

  function setRangeMode(mode) {
    rangeMode = mode;
    localStorage.setItem(RANGE_MODE_KEY, mode);
    for (const b of els.rangeButtons) b.classList.toggle("active", b.dataset.mode === mode);
    // A duration is meaningless when the zoom covers the whole clip; greying
    // it out is the difference between "ignored" and "not applied yet".
    els.durationRow.classList.toggle("disabled", mode === "clip");
    els.seconds.disabled = mode === "clip";
    notify();
  }

  function setZoomType(type) {
    zoomType = type;
    localStorage.setItem(TYPE_KEY, type);
    for (const b of els.typeButtons) b.classList.toggle("active", b.dataset.type === type);
    notify();
  }

  return {
    init() {
      els.presets = document.getElementById("presets");
      els.summary = document.getElementById("custom-summary");
      els.toggle = document.getElementById("custom-toggle");
      els.chev = document.getElementById("custom-chev");
      els.body = document.getElementById("custom-body");
      els.blur = document.getElementById("motion-blur");
      els.shutter = document.getElementById("shutter-angle");
      els.seconds = document.getElementById("range-seconds");
      els.durationRow = document.getElementById("range-duration-row");
      els.typeButtons = [...document.querySelectorAll("#zoom-type button")];
      els.rangeButtons = [...document.querySelectorAll("#range-mode button")];

      presets = loadPresets();
      selectedPresetId = presets[1] ? presets[1].id : (presets[0] ? presets[0].id : null);

      els.blur.checked = localStorage.getItem(BLUR_KEY) !== "0";
      els.shutter.value = localStorage.getItem(SHUTTER_KEY) || "180";
      els.seconds.value = localStorage.getItem(RANGE_SECONDS_KEY) || "0.5";

      els.blur.addEventListener("change", () => {
        localStorage.setItem(BLUR_KEY, els.blur.checked ? "1" : "0");
        notify();
      });
      els.shutter.addEventListener("change", () => {
        localStorage.setItem(SHUTTER_KEY, els.shutter.value);
      });
      els.seconds.addEventListener("input", () => {
        localStorage.setItem(RANGE_SECONDS_KEY, els.seconds.value);
        notify();
      });

      for (const b of els.typeButtons) {
        b.addEventListener("click", () => setZoomType(b.dataset.type));
      }
      for (const b of els.rangeButtons) {
        b.addEventListener("click", () => setRangeMode(b.dataset.mode));
      }
      els.toggle.addEventListener("click", () => {
        setExpanded(els.body.classList.contains("hidden"));
      });

      document.getElementById("btn-add-preset").addEventListener("click", () => {
        const input = document.getElementById("new-preset");
        try {
          presets = presetStore.addPreset(presets, Number(input.value));
          savePresets();
          input.value = "";
          renderPresets();
        } catch (e) {
          autoZoom.showBanner(e.message);
        }
      });

      setZoomType(localStorage.getItem(TYPE_KEY) || "in");
      setRangeMode(localStorage.getItem(RANGE_MODE_KEY) || "clip");
      renderPresets();
      curveUI.onChange(notify);
      notify();
    },

    // Editing mode is owned by the gear button, so the × on an amount chip
    // appears in the same place as the × on a style.
    setEditing(on) {
      editing = on;
      renderPresets();
    },

    shutterAngle() {
      return Number(els.shutter.value) || 180;
    },

    expand() {
      setExpanded(true);
    },

    // null when no amount is selected - the caller decides how to complain.
    spec() {
      const preset = presets.find((p) => p.id === selectedPresetId);
      if (!preset) return null;
      const seconds = Number(els.seconds.value);
      return {
        type: zoomType,
        scale: preset.scale,
        curveId: curveUI.selectedId(),
        blur: els.blur.checked,
        range: {
          mode: rangeMode,
          seconds: isFinite(seconds) && seconds > 0 ? seconds : 0.5,
        },
      };
    },

    onChange(fn) {
      listeners.push(fn);
    },
  };
})();
