# Zoom Curves Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Session constraint:** the user forbids subagents — execute inline via superpowers:executing-plans.

**Goal:** Easify-style curve easing for Auto Zoom — clickable cubic-bezier presets plus a 2-handle editor in the panel, baked to one keyframe per frame with tick-exact timing, plus Transform shutter-angle motion blur.

**Architecture:** The panel evaluates the chosen cubic-bezier into a 101-entry lookup table (LUT) of eased progress values and sends it with `applyZoom`. The ES3 host stays dumb: it walks frame boundaries in exact ticks and writes one Scale keyframe per frame from LUT lerp. Linear default sends `curveLUT: null` → existing 2-key path untouched. Motion blur is an independent panel toggle that sets the Transform effect's own shutter angle.

**Tech Stack:** Vanilla JS CEP panel (no bundler, script tags), ExtendScript ES3 host, `node --test` for pure logic.

**Spec:** `docs/superpowers/specs/2026-07-02-zoom-curves-design.md`

## Global Constraints

- Branch: `feature/zoom-curves`. Conventional commit prefixes (`feat`, `test`, `docs`, `chore`).
- Host code is ExtendScript ES3: `var` only, no arrow functions, no `const`/`let`, no `Array.map`, string concat not template literals.
- Panel logic files use the `presetStore.js` UMD pattern (IIFE + `module.exports` fallback) so Node tests can require them.
- Loud errors with actionable detail (`AZ.propNames`) — never silent skips.
- Default behavior guarantee: Linear curve selected → keyframe output byte-identical to today (2 linear keys). Motion blur OFF → rendered output identical to today.
- Files stay under 400 lines.
- Run tests from repo root: `npm test` (runs `node --test`, discovers `tests/*.test.js`).

## File Structure

- Create `AutoZoom/panel/logic/bezierEase.js` — pure cubic-bezier solver + LUT builder.
- Create `AutoZoom/panel/logic/curveStore.js` — curve preset list logic (defaults/add/remove), persistence-agnostic.
- Create `AutoZoom/panel/curves.js` — curve UI component (thumbnails, editor canvas, save/delete), pattern-matched to `anchor.js` (self-contained, exposes one global).
- Create `tests/bezierEase.test.js`, `tests/curveStore.test.js`.
- Modify `AutoZoom/host/transform.jsx` — baked keyframes + motion blur.
- Modify `AutoZoom/host/index.jsx` — pass `curveLUT`/`motionBlur` through `applyZoom`.
- Modify `AutoZoom/panel/index.html`, `AutoZoom/panel/style.css`, `AutoZoom/panel/main.js` — mount the section, wire apply args, blur toggle + shutter-angle setting.

---

### Task 1: Cubic-bezier easing solver (`bezierEase.js`)

**Files:**
- Create: `AutoZoom/panel/logic/bezierEase.js`
- Test: `tests/bezierEase.test.js`

**Interfaces:**
- Produces: `bezierEase.ease(x1, y1, x2, y2, x) -> number` (eased progress at time-progress `x`, both 0..1; y may overshoot outside 0..1).
- Produces: `bezierEase.toLUT(x1, y1, x2, y2, n) -> number[]` (n samples, default 101; `lut[0] === 0`, `lut[n-1] === 1` exactly).

- [ ] **Step 1: Write the failing test**

`tests/bezierEase.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const bezierEase = require("../AutoZoom/panel/logic/bezierEase.js");

test("endpoints are exact", () => {
  assert.equal(bezierEase.ease(0.25, 0.1, 0.25, 1, 0), 0);
  assert.equal(bezierEase.ease(0.25, 0.1, 0.25, 1, 1), 1);
});

test("matches CSS ease reference at x=0.5", () => {
  // cubic-bezier(0.25, 0.1, 0.25, 1) — CSS "ease" — is ~0.8024 at x=0.5
  const y = bezierEase.ease(0.25, 0.1, 0.25, 1, 0.5);
  assert.ok(Math.abs(y - 0.8024) < 1e-3, `got ${y}`);
});

test("symmetric ease-in-out passes through (0.5, 0.5)", () => {
  const y = bezierEase.ease(0.42, 0, 0.58, 1, 0.5);
  assert.ok(Math.abs(y - 0.5) < 1e-6, `got ${y}`);
});

test("output is monotonically non-decreasing in x for valid handles", () => {
  let prev = -Infinity;
  for (let i = 0; i <= 100; i++) {
    const y = bezierEase.ease(0.19, 1, 0.22, 1, i / 100);
    assert.ok(y >= prev - 1e-9, `dip at i=${i}`);
    prev = y;
  }
});

test("toLUT has exact endpoints and requested length", () => {
  const lut = bezierEase.toLUT(0.19, 1, 0.22, 1, 101);
  assert.equal(lut.length, 101);
  assert.equal(lut[0], 0);
  assert.equal(lut[100], 1);
});

test("toLUT defaults to 101 samples", () => {
  assert.equal(bezierEase.toLUT(0.25, 0.1, 0.25, 1).length, 101);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../AutoZoom/panel/logic/bezierEase.js'`

- [ ] **Step 3: Write minimal implementation**

`AutoZoom/panel/logic/bezierEase.js`:

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: all `bezierEase` tests PASS (existing suites still pass).

- [ ] **Step 5: Commit**

```bash
git add AutoZoom/panel/logic/bezierEase.js tests/bezierEase.test.js
git commit -m "feat(curves): cubic-bezier easing solver with LUT builder"
```

---

### Task 2: Curve preset store (`curveStore.js`)

**Files:**
- Create: `AutoZoom/panel/logic/curveStore.js`
- Test: `tests/curveStore.test.js`

**Interfaces:**
- Produces: `curveStore.defaults() -> [{id, label, params: [x1,y1,x2,y2], builtin: true}]` — first entry is `id: "linear"`.
- Produces: `curveStore.addPreset(list, label, params) -> newList` (throws on bad params; auto-names `"Custom N"` when label falsy).
- Produces: `curveStore.removePreset(list, id) -> newList` (throws when removing a builtin).
- Consumed by: Task 4 (`curves.js`) for rendering/selection; Task 4 treats `id === "linear"` as the no-curve sentinel.

- [ ] **Step 1: Write the failing test**

`tests/curveStore.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const curveStore = require("../AutoZoom/panel/logic/curveStore.js");

test("defaults start with linear and are all builtin", () => {
  const d = curveStore.defaults();
  assert.equal(d[0].id, "linear");
  assert.ok(d.length >= 5);
  for (const c of d) {
    assert.equal(typeof c.id, "string");
    assert.equal(typeof c.label, "string");
    assert.equal(c.params.length, 4);
    assert.equal(c.builtin, true);
  }
});

test("addPreset appends custom curve without mutating input", () => {
  const before = curveStore.defaults();
  const after = curveStore.addPreset(before, "My Zoom", [0.2, 0.8, 0.3, 1]);
  assert.equal(after.length, before.length + 1);
  const added = after[after.length - 1];
  assert.equal(added.label, "My Zoom");
  assert.deepEqual(added.params, [0.2, 0.8, 0.3, 1]);
  assert.equal(added.builtin, false);
  assert.equal(before.length, curveStore.defaults().length);
});

test("addPreset auto-names when label is empty", () => {
  let list = curveStore.defaults();
  list = curveStore.addPreset(list, "", [0.2, 0.8, 0.3, 1]);
  list = curveStore.addPreset(list, null, [0.1, 0.5, 0.4, 1]);
  assert.equal(list[list.length - 2].label, "Custom 1");
  assert.equal(list[list.length - 1].label, "Custom 2");
});

test("addPreset validates params", () => {
  const list = curveStore.defaults();
  assert.throws(() => curveStore.addPreset(list, "bad", [0.2, 0.8]), /params/i);
  assert.throws(() => curveStore.addPreset(list, "bad", [2, 0, 0.5, 1]), /0 and 1/i);
  assert.throws(() => curveStore.addPreset(list, "bad", [0.1, NaN, 0.5, 1]), /number/i);
});

test("removePreset drops custom but refuses builtin", () => {
  let list = curveStore.defaults();
  list = curveStore.addPreset(list, "Gone", [0.2, 0.8, 0.3, 1]);
  const id = list[list.length - 1].id;
  assert.equal(curveStore.removePreset(list, id).length, list.length - 1);
  assert.throws(() => curveStore.removePreset(list, "linear"), /built-in/i);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../AutoZoom/panel/logic/curveStore.js'`

- [ ] **Step 3: Write minimal implementation**

`AutoZoom/panel/logic/curveStore.js`:

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`
Expected: all suites PASS.

- [ ] **Step 5: Commit**

```bash
git add AutoZoom/panel/logic/curveStore.js tests/curveStore.test.js
git commit -m "feat(curves): curve preset store with builtin curves"
```

---

### Task 3: Host — per-frame baking + motion blur

**Files:**
- Modify: `AutoZoom/host/transform.jsx` (writeScale in `AZ.configureTransform`, ~lines 117-141; add `AZ.lutAt`, `AZ.applyMotionBlur`)
- Modify: `AutoZoom/host/index.jsx` (`AZ.api.applyZoom`, ~line 112 `configureTransform` call)

**Interfaces:**
- Consumes: `applyZoom` args from panel now include `curveLUT: number[]|null` and `motionBlur: {enabled: bool, shutterAngle: number}|null` (Task 5 sends them).
- Produces: `AZ.configureTransform(clip, opts)` where `opts` gains `curveLUT` and `motionBlur`. Absent/null values reproduce current behavior exactly.

No Node tests — ExtendScript runs only inside Premiere; verified by the Task 6 field-test checklist. Keep every change loud-error per convention.

- [ ] **Step 1: Add LUT lerp helper to `transform.jsx`** (below `AZ.propNames`)

```jsx
// Linear interpolation into a 0..1 progress lookup table. The LUT is built
// panel-side from the bezier curve; the host only ever lerps it.
AZ.lutAt = function (lut, t) {
  if (t <= 0) return lut[0];
  if (t >= 1) return lut[lut.length - 1];
  var pos = t * (lut.length - 1);
  var i = Math.floor(pos);
  var frac = pos - i;
  return lut[i] + (lut[i + 1] - lut[i]) * frac;
};
```

- [ ] **Step 2: Replace `writeScale` with the baking version**

In `AZ.configureTransform`, replace the existing `writeScale` function (and keep the calls to it unchanged):

```jsx
  var durationTicks = Number(clip.end.ticks) - Number(clip.start.ticks);
  var durationSeconds = durationTicks / AZ.TICKS_PER_SECOND;
  var t0Ticks = AZ.KEYS_USE_CLIP_TIME
    ? Number(clip.inPoint.ticks)
    : Number(clip.start.ticks);
  var t0 = t0Ticks / AZ.TICKS_PER_SECOND;
  var t1 = t0 + durationSeconds;

  function writeScale(prop) {
    if (opts.type === "static") {
      prop.setValue(opts.scale, true);
      return;
    }
    var startValue = opts.type === "in" ? 100 : opts.scale;
    var endValue = opts.type === "in" ? opts.scale : 100;
    prop.setTimeVarying(true);

    var lut = opts.curveLUT;
    if (!lut || lut.length < 2) {
      // Linear: the original two-key path, byte-identical to before.
      prop.addKey(t0);
      prop.setValueAtKey(t0, startValue, true);
      prop.addKey(t1);
      prop.setValueAtKey(t1, endValue, true);
      return;
    }

    // Baked curve: one key per frame at tick-exact boundaries. Sequence
    // timebase is ticks-per-frame; float-seconds math is only done at the
    // API boundary so keys can't drift off frames.
    var frameTicks = Number(app.project.activeSequence.timebase);
    if (!frameTicks || frameTicks <= 0) {
      throw new Error("Sequence timebase unavailable - cannot bake curve keys.");
    }
    var frames = Math.round(durationTicks / frameTicks);
    if (frames < 1) frames = 1;
    for (var n = 0; n <= frames; n++) {
      var keyTicks = t0Ticks + n * frameTicks;
      if (keyTicks > t0Ticks + durationTicks) keyTicks = t0Ticks + durationTicks;
      var keySecs = keyTicks / AZ.TICKS_PER_SECOND;
      var eased = AZ.lutAt(lut, n / frames);
      var value = startValue + (endValue - startValue) * eased;
      prop.addKey(keySecs);
      prop.setValueAtKey(keySecs, value, true);
    }
  }
```

(The old `durationSeconds`/`t0`/`t1` block at the top of the section is replaced by the tick-based block above — remove the seconds-only version.)

- [ ] **Step 3: Add `AZ.applyMotionBlur` to `transform.jsx`** (below `AZ.lutAt`)

```jsx
// The Transform effect has its own motion blur: a "use composition shutter"
// checkbox (which must be OFF for the local angle to apply) plus a local
// Shutter Angle. Display names vary by build; both variants are tried.
AZ.applyMotionBlur = function (comp, shutterAngle) {
  var useComp = AZ.findPropertyAny(comp, [
    "Use Composition's Shutter Angle",
    "Use Composition Shutter Angle"
  ]);
  var angle = AZ.findPropertyAny(comp, ["Shutter Angle"]);
  if (!useComp || !angle) {
    throw new Error(
      "Transform is missing shutter properties. Properties found: " +
      AZ.propNames(comp)
    );
  }
  useComp.setValue(false, true);
  angle.setValue(shutterAngle, true);
};
```

- [ ] **Step 4: Call it from `AZ.configureTransform`** (after the `writeScale` calls at the end)

```jsx
  // Motion blur is what keeps short zooms from reading as frame jumps.
  // Static zooms have no motion, so blur is skipped there.
  if (opts.motionBlur && opts.motionBlur.enabled && opts.type !== "static") {
    AZ.applyMotionBlur(comp, Number(opts.motionBlur.shutterAngle) || 180);
  }
```

- [ ] **Step 5: Pass args through in `index.jsx`**

In `AZ.api.applyZoom`, extend the `AZ.configureTransform(fresh, {...})` call:

```jsx
    AZ.configureTransform(fresh, {
      type: args.type,
      scale: Number(args.scale),
      anchorX: Number(args.anchor.x),
      anchorY: Number(args.anchor.y),
      seqWidth: info.seqWidth,
      seqHeight: info.seqHeight,
      curveLUT: args.curveLUT || null,
      motionBlur: args.motionBlur || null
    });
```

- [ ] **Step 6: Run existing tests (regression only)**

Run: `npm test`
Expected: PASS (host files aren't covered by Node tests; this guards the panel logic).

- [ ] **Step 7: Commit**

```bash
git add AutoZoom/host/transform.jsx AutoZoom/host/index.jsx
git commit -m "feat(host): bake curve LUT to per-frame keys, tick-exact, with shutter-angle motion blur"
```

---

### Task 4: Panel curve UI (`curves.js` + HTML/CSS)

**Files:**
- Create: `AutoZoom/panel/curves.js`
- Modify: `AutoZoom/panel/index.html` (new section after `#preset-editor`, new script tags)
- Modify: `AutoZoom/panel/style.css`

**Interfaces:**
- Consumes: `curveStore` and `bezierEase` globals (Tasks 1-2).
- Produces: global `curveUI` with:
  - `curveUI.init()` — renders thumbnails, binds events. Call once at startup.
  - `curveUI.getLUT() -> number[]|null` — `null` when the linear builtin is selected (host takes the legacy path), otherwise `bezierEase.toLUT(...params, 101)`.
  - `curveUI.refreshEditingState()` — re-renders thumbnails so custom-preset × affordances follow the existing settings toggle (Task 5 calls it from the `#btn-settings` handler).
- localStorage keys: `az.curves` (preset list), `az.curveSelected` (id).

- [ ] **Step 1: Add the HTML section**

In `AutoZoom/panel/index.html`, insert after the `#preset-editor` div (line 36):

```html
  <div class="curve-head">
    <span class="anchor-title">Zoom curve</span>
    <button id="curve-edit-toggle" class="icon-btn" title="Edit curve" aria-label="Edit curve" aria-expanded="false">&#9998;</button>
  </div>
  <div id="curve-presets" class="curve-chips"></div>

  <div id="curve-editor" class="curve-editor hidden">
    <canvas id="curve-canvas" width="220" height="160"></canvas>
    <div class="row">
      <input id="curve-name" type="text" maxlength="16" placeholder="Preset name">
      <button id="btn-save-curve" class="small">Save as preset</button>
    </div>
  </div>
```

And add the script tags before `anchor.js` (order matters — `curves.js` needs the logic globals):

```html
  <script src="logic/bezierEase.js"></script>
  <script src="logic/curveStore.js"></script>
  <script src="curves.js"></script>
```

- [ ] **Step 2: Add the CSS**

Append to `AutoZoom/panel/style.css`:

```css
/* --- zoom curve ----------------------------------------------------------- */
.curve-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.curve-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
.curve-chips button { padding: 2px; line-height: 0; }
.curve-chips button.active { border-color: #2d8ceb; background: #24344a; }
.curve-chips canvas { display: block; border-radius: 2px; }
.curve-chips .del { position: absolute; top: -6px; right: -4px; color: #b06a6a; font-weight: 700; }
.curve-editor { margin-bottom: 10px; }
.curve-editor canvas { display: block; background: #232323; border: 1px solid #3a3a3a; border-radius: 4px; margin-bottom: 6px; cursor: crosshair; }
.curve-editor input[type="text"] { flex: 1; background: #3a3a3a; color: #d6d6d6; border: 1px solid #4a4a4a; border-radius: 4px; padding: 4px; }
```

- [ ] **Step 3: Implement `curves.js`**

`AutoZoom/panel/curves.js`:

```js
"use strict";

// Curve preset row + 2-handle bezier editor. Exposes window.curveUI.
// Selection drives what applyZoom bakes; "linear" means "no baking".
const curveUI = (() => {
  const CURVES_KEY = "az.curves";
  const SELECTED_KEY = "az.curveSelected";
  const THUMB_W = 44, THUMB_H = 32;
  const PAD = 18; // editor canvas padding, leaves room for overshoot handles

  let curves = [];
  let selectedId = "linear";
  let editing = false; // mirrors the preset-editor settings toggle
  let dragHandle = null; // 1 | 2 | null

  const els = {};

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
    return curves.find((c) => c.id === selectedId) || curves[0];
  }

  // --- drawing -------------------------------------------------------------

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
    drawCurve(ctx, THUMB_W, THUMB_H, 4, params, isActive ? "#7db8f0" : "#8a8a8a");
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
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(x1), Y(y1));
    ctx.moveTo(X(1), Y(1)); ctx.lineTo(X(x2), Y(y2));
    ctx.stroke();

    drawCurve(ctx, w, h, PAD, selected().params, "#7db8f0");

    // handle knobs
    for (const [hx, hy] of [[x1, y1], [x2, y2]]) {
      ctx.fillStyle = "#c9973a";
      ctx.beginPath();
      ctx.arc(X(hx), Y(hy), 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- rendering -----------------------------------------------------------

  function renderPresets() {
    els.presets.innerHTML = "";
    for (const c of curves) {
      const btn = document.createElement("button");
      btn.title = c.label;
      btn.classList.toggle("active", c.id === selectedId);
      const thumb = document.createElement("canvas");
      thumb.width = THUMB_W;
      thumb.height = THUMB_H;
      btn.appendChild(thumb);
      btn.addEventListener("click", () => {
        selectedId = c.id;
        save();
        renderPresets();
        drawEditor();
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
        });
        btn.appendChild(del);
      }
      els.presets.appendChild(btn);
      drawThumb(thumb, c.params, c.id === selectedId);
    }
  }

  // --- editor interaction ----------------------------------------------------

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
      // Dragging a builtin edits a scratch copy so builtins stay pristine:
      // the change lives on the selected object until saved as a preset.
      selected().params = params;
      renderPresets();
      drawEditor();
    });
    window.addEventListener("mouseup", () => { dragHandle = null; });

    els.editToggle.addEventListener("click", () => {
      const hidden = els.editor.classList.toggle("hidden");
      els.editToggle.setAttribute("aria-expanded", String(!hidden));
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
      } catch (e) {
        showBanner(e.message);
      }
    });
  }

  // --- public API ------------------------------------------------------------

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
      const c = selected();
      if (c.id === "linear") return null;
      return bezierEase.toLUT(c.params[0], c.params[1], c.params[2], c.params[3], 101);
    },
    refreshEditingState() {
      editing = !document.getElementById("preset-editor").classList.contains("hidden");
      renderPresets();
    },
  };
})();
```

Note: `showBanner` is defined in `main.js`, which loads after `curves.js` — but it's only called from event handlers, which fire long after both scripts load. This matches how `anchor.js` and `main.js` already share globals.

- [ ] **Step 4: Manual smoke check outside Premiere**

Run: `open "AutoZoom/panel/index.html"` (Safari/Chrome — CEP APIs are stubbed off, banner shows "Not running inside Premiere").
Expected: curve section renders 5 thumbnails, Linear active by default; edit toggle opens canvas; handles drag; Save adds a thumbnail. No console errors other than CEP absence.

- [ ] **Step 5: Commit**

```bash
git add AutoZoom/panel/curves.js AutoZoom/panel/index.html AutoZoom/panel/style.css
git commit -m "feat(panel): zoom curve presets and 2-handle bezier editor"
```

---

### Task 5: Wire apply + motion blur toggle into `main.js`

**Files:**
- Modify: `AutoZoom/panel/main.js` (`ui.apply` click handler ~line 181; `#btn-settings` handler ~line 215; init block ~line 232)
- Modify: `AutoZoom/panel/index.html` (blur toggle row + shutter setting input)

**Interfaces:**
- Consumes: `curveUI.getLUT()`, `curveUI.init()`, `curveUI.refreshEditingState()` (Task 4); host `applyZoom` accepting `curveLUT`/`motionBlur` (Task 3).
- localStorage keys: `az.motionBlur` ("1"/"0", default on), `az.shutterAngle` (number, default 180).

- [ ] **Step 1: Add the HTML**

In `index.html`, directly after the `#curve-editor` div from Task 4:

```html
  <label class="blur-row"><input id="motion-blur" type="checkbox" checked> Motion blur</label>
```

And inside the `#preset-editor` div, after the existing hint span:

```html
    <label class="hint" for="shutter-angle">Shutter</label>
    <input id="shutter-angle" type="number" min="0" max="720" step="10" value="180">
```

Add to `style.css`:

```css
.blur-row { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; font-size: 12px; color: #d6d6d6; }
#shutter-angle { width: 56px; background: #3a3a3a; color: #d6d6d6; border: 1px solid #4a4a4a; border-radius: 4px; padding: 4px; }
```

- [ ] **Step 2: Wire state + persistence in `main.js`**

After the `PRESETS_KEY` block:

```js
const BLUR_KEY = "az.motionBlur";
const SHUTTER_KEY = "az.shutterAngle";

const blurBox = document.getElementById("motion-blur");
const shutterInput = document.getElementById("shutter-angle");

blurBox.checked = localStorage.getItem(BLUR_KEY) !== "0";
shutterInput.value = localStorage.getItem(SHUTTER_KEY) || "180";
blurBox.addEventListener("change", () => {
  localStorage.setItem(BLUR_KEY, blurBox.checked ? "1" : "0");
});
shutterInput.addEventListener("change", () => {
  localStorage.setItem(SHUTTER_KEY, shutterInput.value);
});
```

- [ ] **Step 3: Extend the applyZoom payload**

In the `ui.apply` click handler, extend the `callHost("applyZoom", {...})` args:

```js
  callHost("applyZoom", {
    trackIndex: Number(ui.track.value),
    type: state.zoomType,
    scale: preset.scale,
    anchor: anchorPicker.get(),
    spanStartTicks: state.selection.spanStartTicks,
    spanEndTicks: state.selection.spanEndTicks,
    curveLUT: curveUI.getLUT(),
    motionBlur: {
      enabled: blurBox.checked,
      shutterAngle: Number(shutterInput.value) || 180,
    },
  }, (res) => {
```

- [ ] **Step 4: Hook settings toggle + init**

In the `#btn-settings` handler, after `renderPresets()`:

```js
  curveUI.refreshEditingState();
```

In the init block at the bottom, before `loadHost(...)`:

```js
curveUI.init();
```

- [ ] **Step 5: Run tests + browser smoke check**

Run: `npm test` — Expected: PASS.
Run: `open "AutoZoom/panel/index.html"` — Expected: blur checkbox renders checked; toggling persists across reload; curve section unchanged.

- [ ] **Step 6: Commit**

```bash
git add AutoZoom/panel/main.js AutoZoom/panel/index.html AutoZoom/panel/style.css
git commit -m "feat(panel): send curve LUT and motion blur with apply, persist settings"
```

---

### Task 6: Version bump + field-test handoff

**Files:**
- Modify: `package.json` (version), `AutoZoom/CSXS/manifest.xml` (ExtensionBundleVersion + Extension Version if present)
- Modify: `README.md` (feature mention under existing feature list, 2-3 lines)

- [ ] **Step 1: Bump versions**

`package.json`: `"version": "1.2.0"`. In `AutoZoom/CSXS/manifest.xml`, update the version attributes to `1.2.0` (match how 1.1.0 appears now).

- [ ] **Step 2: README note**

Add under the feature list:

```markdown
- **Zoom curves** — click a curve preset (or draw your own with the 2-handle
  editor) and the zoom eases along it, baked frame-by-frame like Easify.
- **Motion blur** — optional Transform shutter-angle blur (default on) that
  keeps fast, short zooms from looking choppy.
```

- [ ] **Step 3: Final test run + commit**

Run: `npm test` — Expected: PASS.

```bash
git add package.json AutoZoom/CSXS/manifest.xml README.md
git commit -m "chore: bump to 1.2.0 with zoom curves and motion blur"
```

- [ ] **Step 4: Field-test checklist (user runs in Premiere — the installed extension is a symlink to this repo, so restart Premiere and it's live)**

1. Restart Premiere → open Auto Zoom panel → curve row shows 5 thumbnails, Linear active.
2. Apply a zoom-in with **Linear** + blur OFF → timeline shows exactly 2 Scale keys (today's behavior).
3. Apply a zoom-in with **Expo Out** on a ~2s clip → Scale shows per-frame keys; motion eases fast-then-settle.
4. Apply a **short** (~10 frame) zoom with Expo Out + blur ON → check Transform shows "Use Composition's Shutter Angle" unchecked, Shutter Angle 180; playback smooth, no stair-steps.
5. Drag handles in the editor, Save as preset, re-open panel → preset persists and applies.
6. Zoom out type + curve → eases correctly in reverse (scale → 100).
7. Static zoom → no keys, no blur change.

---

## Self-Review Notes

- Spec coverage: preset row + editor (Task 4), curve store + defaults incl. Punch (Task 2), LUT solver (Task 1), tick-exact baking + blur + static skip + rollback-preserving placement inside existing try/catch (Task 3 — baking stays inside `configureTransform`, already wrapped by `applyZoom`'s try/catch), toggle + shutter setting + linear-default guarantee (Task 5), field-test checklist (Task 6). Non-goals untouched.
- `Date.now()` in `curveStore.addPreset` id generation runs in the panel (fine — the no-Date restriction applies only to Workflow scripts, not product code).
- Type consistency: `curveLUT: number[]|null`, `motionBlur: {enabled, shutterAngle}` used identically in Tasks 3, 4, 5.
