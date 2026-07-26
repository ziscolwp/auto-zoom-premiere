"use strict";

// The style grid: the fast path. One button carries a whole zoom - direction,
// amount, curve, blur and range - so the common case costs a single click
// instead of a trip through four separate pickers.
const stylesUI = (() => {
  const STYLES_KEY = "az.styles";
  const THUMB_W = 46, THUMB_H = 26;

  let styles = [];
  let editing = false;
  const els = {};

  function load() {
    try {
      const raw = localStorage.getItem(STYLES_KEY);
      if (raw) return styleStore.sanitize(JSON.parse(raw));
    } catch (e) { /* corrupted storage falls through to defaults */ }
    return styleStore.defaults();
  }

  function save() {
    localStorage.setItem(STYLES_KEY, JSON.stringify(styles));
  }

  function rangeNote(style) {
    if (style.range.mode === "clip") return "";
    return style.range.mode === "playhead"
      ? ` · ${style.range.seconds}s ▸`
      : ` · ${style.range.seconds}s ◆`;
  }

  function render() {
    els.grid.innerHTML = "";
    styles.forEach((style, i) => {
      const btn = document.createElement("button");
      btn.className = "style";
      btn.dataset.id = style.id;
      // The curve is the part you can't put into words, so it's drawn; the
      // rest is short enough to read at a glance while scrubbing.
      const params = curveUI.paramsFor(style.curveId);
      const missing = !params && style.curveId !== "linear";

      // The delete × lives in the same corner, so the shortcut digit steps
      // aside while the grid is in edit mode.
      if (i < 9 && !editing) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = String(i + 1);
        btn.appendChild(badge);
      }

      const thumb = document.createElement("canvas");
      thumb.className = "thumb";
      thumb.width = THUMB_W;
      thumb.height = THUMB_H;
      btn.appendChild(thumb);

      const name = document.createElement("span");
      name.className = "name";
      name.textContent = style.label;
      btn.appendChild(name);

      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = missing
        ? "curve missing"
        : styleStore.describe(style) + rangeNote(style);
      btn.classList.toggle("broken", missing);
      btn.appendChild(meta);

      btn.title = `${style.label} — ${styleStore.describe(style)}, ` +
        `${curveUI.labelFor(style.curveId)}${style.blur ? ", motion blur" : ""}`;
      btn.addEventListener("click", () => autoZoom.applyStyle(style, btn));

      if (editing) {
        const del = document.createElement("span");
        del.className = "del";
        del.textContent = "×";
        del.title = "Delete this style";
        del.addEventListener("click", (event) => {
          event.stopPropagation();
          styles = styleStore.removeStyle(styles, style.id);
          save();
          render();
        });
        btn.appendChild(del);
      }

      els.grid.appendChild(btn);
      curveUI.drawInto(thumb, params || [1 / 3, 1 / 3, 2 / 3, 2 / 3], !missing);
    });

    if (styles.length === 0) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "No styles yet — build one below and hit Save as style.";
      els.grid.appendChild(empty);
    }
  }

  return {
    init() {
      els.grid = document.getElementById("styles");
      styles = load();
      render();
      // A style's thumbnail is drawn from the live curve list, so renaming or
      // deleting a curve has to repaint the grid.
      curveUI.onChange(render);
    },

    setEditing(on) {
      editing = on;
      render();
    },

    // Keyboard 1-9. Out-of-range presses are simply ignored.
    applyIndex(n) {
      const style = styles[n];
      if (!style) return false;
      const btn = els.grid.querySelector(`[data-id="${style.id}"]`);
      autoZoom.applyStyle(style, btn);
      return true;
    },

    addFromSpec(spec, label) {
      styles = styleStore.addStyle(styles, { ...spec, label });
      save();
      render();
      return styles[styles.length - 1];
    },

    // Green pulse on the button that fired, so a click that lands while the
    // eye is on the timeline still leaves a trace of what happened.
    flash(button, ok) {
      if (!button) return;
      const cls = ok ? "flash-ok" : "flash-bad";
      button.classList.remove(cls);
      void button.offsetWidth; // restart the animation on rapid repeats
      button.classList.add(cls);
      setTimeout(() => button.classList.remove(cls), 700);
    },
  };
})();
