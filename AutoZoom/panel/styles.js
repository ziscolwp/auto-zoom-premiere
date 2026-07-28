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
      // Direction is carried by colour - green in, red out, grey static - so the
      // right tile can be found by hue before the label is even read.
      btn.className = `style type-${style.type}`;
      btn.dataset.id = style.id;
      // The curve is the part you can't put into words, so it's drawn; the
      // rest is short enough to read at a glance while scrubbing.
      const params = curveUI.paramsFor(style.curveId);
      const missing = !params && style.curveId !== "linear";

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
      // Read after appending: the tint lives in style.css, so the curve picks up
      // whatever hue the tile's type class resolved to.
      const ink = getComputedStyle(btn).getPropertyValue("--tile-ink").trim();
      curveUI.drawInto(thumb, params || [1 / 3, 1 / 3, 2 / 3, 2 / 3], !missing, missing ? null : ink);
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
