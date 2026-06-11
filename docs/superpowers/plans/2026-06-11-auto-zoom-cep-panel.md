# Auto Zoom CEP Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Premiere Pro 2025 CEP panel that applies preset zooms (in / out / static) to the selected timeline clips via an auto-trimmed adjustment layer with a click-to-place zoom anchor.

**Architecture:** CEP 12 extension. HTML/JS panel (UI, presets, anchor picker) communicates with ExtendScript host modules (`AZ.*` namespace) over `evalScript` with JSON payloads. Host uses the vanilla Premiere DOM for selection/insert/trim/keyframes and the QE DOM only to apply the Transform effect. Pure logic (anchor math, preset store) lives in plain JS modules unit-tested with `node --test`.

**Tech Stack:** CEP 12 (manifest v7), ExtendScript (ES3 — `var` only), vanilla HTML/CSS/JS panel (ES2017+, `const`/`let`), Node 18+ built-in test runner for pure logic. No build step, no dependencies.

**Spec:** `docs/superpowers/specs/2026-06-11-auto-zoom-plugin-design.md`

## Repository layout (final)

```
.
├── package.json                       ← test script only
├── README.md                          ← install + usage
├── tests/
│   ├── anchorMath.test.js
│   └── presetStore.test.js
└── AutoZoom/                          ← the CEP extension (symlinked into CEP/extensions)
    ├── .debug                         ← Chrome remote-debug port for dev
    ├── CSXS/manifest.xml
    ├── panel/
    │   ├── index.html
    │   ├── style.css
    │   ├── main.js                    ← UI wiring + host bridge
    │   ├── anchor.js                  ← frame preview + marker UI
    │   ├── lib/cep.js                 ← minimal __adobe_cep__ wrapper
    │   └── logic/
    │       ├── anchorMath.js          ← pure, node-testable
    │       └── presetStore.js         ← pure, node-testable
    └── host/
        ├── index.jsx                  ← AZ namespace, module loader, JSON, dispatch
        ├── selection.jsx
        ├── frameExport.jsx
        ├── adjustmentLayer.jsx
        └── transform.jsx
```

## ExtendScript ground rules (read before any host task)

- ExtendScript is **ES3**: `var` only, no arrow functions, no `const`/`let`, no
  template literals, no `Array.prototype.map/filter`, no native `JSON`. The
  user's immutability defaults apply only to the panel JS, not host `.jsx`.
- Ticks are Premiere's time unit: **254016000000 ticks per second** (exposed as
  `AZ.TICKS_PER_SECOND`). Tick values arrive as strings; convert with `Number()`.
  They're passed between panel and host as strings to be safe.
- Two undocumented behaviors are isolated behind calibration flags at the top of
  `transform.jsx` (Task 9) and verified in the manual test task (Task 12):
  - `AZ.POINTS_NORMALIZED` — point params (Anchor Point / Position) take
    normalized 0..1 values (expected) vs. pixel values.
  - `AZ.KEYS_USE_CLIP_TIME` — keyframe times are clip-relative (expected) vs.
    sequence-relative.

---

### Task 1: Repository scaffold + CEP manifest

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `AutoZoom/CSXS/manifest.xml`
- Create: `AutoZoom/.debug`
- Create: `README.md`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "auto-zoom",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "test": "node --test tests/"
  }
}
```

- [ ] **Step 2: Create `.gitignore`**

```
.DS_Store
node_modules/
*.log
```

- [ ] **Step 3: Create `AutoZoom/CSXS/manifest.xml`**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<ExtensionManifest Version="7.0" ExtensionBundleId="com.ziscol.autozoom"
    ExtensionBundleVersion="1.0.0" ExtensionBundleName="Auto Zoom"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <ExtensionList>
    <Extension Id="com.ziscol.autozoom.panel" Version="1.0.0"/>
  </ExtensionList>
  <ExecutionEnvironment>
    <HostList>
      <Host Name="PPRO" Version="[22.0,99.9]"/>
    </HostList>
    <LocaleList>
      <Locale Code="All"/>
    </LocaleList>
    <RequiredRuntimeList>
      <RequiredRuntime Name="CSXS" Version="12.0"/>
    </RequiredRuntimeList>
  </ExecutionEnvironment>
  <DispatchInfoList>
    <Extension Id="com.ziscol.autozoom.panel">
      <DispatchInfo>
        <Resources>
          <MainPath>./panel/index.html</MainPath>
          <ScriptPath>./host/index.jsx</ScriptPath>
          <CEFCommandLine>
            <Parameter>--allow-file-access</Parameter>
            <Parameter>--allow-file-access-from-files</Parameter>
          </CEFCommandLine>
        </Resources>
        <Lifecycle>
          <AutoVisible>true</AutoVisible>
        </Lifecycle>
        <UI>
          <Type>Panel</Type>
          <Menu>Auto Zoom</Menu>
          <Geometry>
            <Size>
              <Height>620</Height>
              <Width>380</Width>
            </Size>
            <MinSize>
              <Height>420</Height>
              <Width>320</Width>
            </MinSize>
          </Geometry>
        </UI>
      </DispatchInfo>
    </Extension>
  </DispatchInfoList>
</ExtensionManifest>
```

The `--allow-file-access-from-files` flag is required so the panel can display
the exported frame PNG via a `file://` URL.

- [ ] **Step 4: Create `AutoZoom/.debug`** (enables Chrome DevTools at http://localhost:8088 while Premiere runs)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<ExtensionList>
  <Extension Id="com.ziscol.autozoom.panel">
    <HostList>
      <Host Name="PPRO" Port="8088"/>
    </HostList>
  </Extension>
</ExtensionList>
```

- [ ] **Step 5: Create `README.md`**

```markdown
# Auto Zoom — Premiere Pro panel

One-click preset zooms (in / out / static) on an auto-trimmed adjustment layer,
with a click-to-place zoom anchor. Premiere Pro 2025, macOS.

## Install (development)

1. Allow unsigned panels (once):

       defaults write com.adobe.CSXS.12 PlayerDebugMode 1

   If the panel doesn't appear after restart, also run:

       defaults write com.adobe.CSXS.11 PlayerDebugMode 1

2. Symlink the extension (once, from the repo root):

       ln -s "$(pwd)/AutoZoom" "$HOME/Library/Application Support/Adobe/CEP/extensions/AutoZoom"

3. Restart Premiere Pro → Window → Extensions → Auto Zoom.

## One-time project setup

The panel needs an adjustment layer item named `ZOOM-AL` in the project bin.
It tries to create one automatically; if your Premiere build doesn't allow
that, create it manually once: Project panel → File → New → Adjustment Layer →
rename the item to `ZOOM-AL`. Premiere sizes it to the active sequence.
Mixed-resolution projects: keep one ZOOM-AL per resolution (rename others).

## Use

1. Select one or more clips in the timeline (a run of cuts works — the zoom
   spans first start → last end).
2. In the panel: pick the target track, zoom type, and preset amount.
3. Optional: Grab frame, click where the zoom should land (or snap to Center /
   Upper third). The anchor stays locked until you change it.
4. Apply zoom.

## Tests

    npm test

Pure logic only (anchor math, preset store). Everything that talks to Premiere
is verified with the manual checklist in the design spec.
```

- [ ] **Step 6: Commit**

```bash
git add package.json .gitignore AutoZoom/CSXS/manifest.xml AutoZoom/.debug README.md
git commit -m "chore: scaffold CEP extension with manifest and install docs"
```

---

### Task 2: Anchor math (pure logic, TDD)

**Files:**
- Test: `tests/anchorMath.test.js`
- Create: `AutoZoom/panel/logic/anchorMath.js`

- [ ] **Step 1: Write the failing tests**

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const anchorMath = require("../AutoZoom/panel/logic/anchorMath.js");

test("normFromClick converts click coords to normalized 0..1", () => {
  const a = anchorMath.normFromClick(160, 45, 320, 180);
  assert.equal(a.x, 0.5);
  assert.equal(a.y, 0.25);
});

test("normFromClick clamps clicks outside the box", () => {
  const a = anchorMath.normFromClick(-10, 999, 320, 180);
  assert.equal(a.x, 0);
  assert.equal(a.y, 1);
});

test("snapCenter returns frame center", () => {
  assert.deepEqual(anchorMath.snapCenter(), { x: 0.5, y: 0.5 });
});

test("snapUpperThird returns horizontal center on the top third line", () => {
  const a = anchorMath.snapUpperThird();
  assert.equal(a.x, 0.5);
  assert.ok(Math.abs(a.y - 1 / 3) < 1e-9);
});

test("isValidAnchor accepts 0..1 pairs and rejects junk", () => {
  assert.equal(anchorMath.isValidAnchor({ x: 0.3, y: 0.7 }), true);
  assert.equal(anchorMath.isValidAnchor({ x: 1.2, y: 0.5 }), false);
  assert.equal(anchorMath.isValidAnchor({ x: "a", y: 0.5 }), false);
  assert.equal(anchorMath.isValidAnchor(null), false);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../AutoZoom/panel/logic/anchorMath.js'`

- [ ] **Step 3: Implement `AutoZoom/panel/logic/anchorMath.js`**

```js
(function (root) {
  "use strict";

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  const anchorMath = {
    normFromClick(clickX, clickY, boxWidth, boxHeight) {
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
```

The UMD-ish wrapper lets the same file load as a browser global in the panel
and as a CommonJS module in node tests.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all anchorMath tests PASS

- [ ] **Step 5: Commit**

```bash
git add tests/anchorMath.test.js AutoZoom/panel/logic/anchorMath.js
git commit -m "feat(panel): add anchor math module with tests"
```

---

### Task 3: Preset store (pure logic, TDD)

**Files:**
- Test: `tests/presetStore.test.js`
- Create: `AutoZoom/panel/logic/presetStore.js`

- [ ] **Step 1: Write the failing tests**

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const presetStore = require("../AutoZoom/panel/logic/presetStore.js");

test("defaults are 110/120/135/150", () => {
  assert.deepEqual(
    presetStore.defaults().map((p) => p.scale),
    [110, 120, 135, 150]
  );
});

test("every preset has id, label, scale", () => {
  for (const p of presetStore.defaults()) {
    assert.equal(typeof p.id, "string");
    assert.equal(p.label, p.scale + "%");
    assert.equal(typeof p.scale, "number");
  }
});

test("addPreset appends a valid preset without mutating input", () => {
  const before = presetStore.defaults();
  const after = presetStore.addPreset(before, 200);
  assert.equal(after.length, before.length + 1);
  assert.equal(after[after.length - 1].scale, 200);
  assert.equal(before.length, 4);
});

test("addPreset rejects non-numbers, out-of-range, and duplicates", () => {
  const list = presetStore.defaults();
  assert.throws(() => presetStore.addPreset(list, "big"), /number/i);
  assert.throws(() => presetStore.addPreset(list, 0), /between/i);
  assert.throws(() => presetStore.addPreset(list, 2000), /between/i);
  assert.throws(() => presetStore.addPreset(list, 120), /exists/i);
});

test("removePreset drops by id and leaves others", () => {
  const list = presetStore.defaults();
  const after = presetStore.removePreset(list, list[1].id);
  assert.deepEqual(after.map((p) => p.scale), [110, 135, 150]);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../AutoZoom/panel/logic/presetStore.js'`

- [ ] **Step 3: Implement `AutoZoom/panel/logic/presetStore.js`**

```js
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests PASS (anchorMath + presetStore)

- [ ] **Step 5: Commit**

```bash
git add tests/presetStore.test.js AutoZoom/panel/logic/presetStore.js
git commit -m "feat(panel): add preset store module with tests"
```

---

### Task 4: Panel HTML + CSS skeleton

**Files:**
- Create: `AutoZoom/panel/index.html`
- Create: `AutoZoom/panel/style.css`

No host calls yet — static dark UI matching the approved mockup. Verifiable in
a normal browser before Premiere is involved.

- [ ] **Step 1: Create `AutoZoom/panel/index.html`**

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Auto Zoom</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>Auto Zoom</h1>
    <button id="btn-settings" class="icon-btn" title="Presets" aria-label="Edit presets">&#9881;</button>
  </header>

  <div id="banner" class="banner hidden"></div>

  <div id="status" class="status">No selection — select clips and hit Refresh.</div>

  <div class="row">
    <label for="track">Target track</label>
    <select id="track"></select>
    <button id="btn-refresh" class="small">Refresh</button>
  </div>

  <div class="seg" id="zoom-type" role="tablist">
    <button data-type="in" class="active">Zoom in</button>
    <button data-type="out">Zoom out</button>
    <button data-type="static">Static</button>
  </div>

  <div id="presets" class="chips"></div>

  <div id="preset-editor" class="editor hidden">
    <input id="new-preset" type="number" min="10" max="1000" step="5" placeholder="e.g. 200">
    <button id="btn-add-preset" class="small">Add</button>
    <span class="hint">Click a chip's &times; to remove it.</span>
  </div>

  <div class="row anchor-head">
    <label>Zoom anchor</label>
    <span id="anchor-state" class="hint">center (default)</span>
  </div>

  <div id="preview" class="preview">
    <img id="frame" alt="" draggable="false">
    <div class="thirds v" style="left:33.333%"></div>
    <div class="thirds v" style="left:66.666%"></div>
    <div class="thirds h" style="top:33.333%"></div>
    <div class="thirds h" style="top:66.666%"></div>
    <div id="marker" class="marker"></div>
    <div id="preview-empty" class="preview-empty">Grab a frame to set the anchor</div>
  </div>

  <div class="row">
    <button id="btn-center" class="small">Center</button>
    <button id="btn-upper" class="small">Upper third</button>
    <button id="btn-grab" class="small">Grab frame</button>
  </div>

  <button id="btn-apply" class="apply">Apply zoom</button>

  <script src="lib/cep.js"></script>
  <script src="logic/anchorMath.js"></script>
  <script src="logic/presetStore.js"></script>
  <script src="anchor.js"></script>
  <script src="main.js"></script>
</body>
</html>
```

- [ ] **Step 2: Create `AutoZoom/panel/style.css`**

```css
* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  background: #232323;
  color: #d6d6d6;
  font: 12px/1.5 -apple-system, "Segoe UI", sans-serif;
  padding: 12px;
  user-select: none;
}

header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
h1 { font-size: 14px; font-weight: 600; }

button {
  background: #3a3a3a;
  color: #d6d6d6;
  border: 1px solid #4a4a4a;
  border-radius: 4px;
  padding: 5px 10px;
  cursor: pointer;
  font-size: 12px;
}
button:hover { background: #464646; }
button.active { background: #2d8ceb; border-color: #2d8ceb; color: #fff; }
button.small { padding: 4px 8px; font-size: 11px; }
.icon-btn { background: none; border: none; font-size: 14px; }

.banner {
  background: #5a2727;
  border: 1px solid #8a3a3a;
  color: #f0bcbc;
  border-radius: 4px;
  padding: 6px 8px;
  margin-bottom: 8px;
}
.banner.ok { background: #234a2d; border-color: #2f6b3e; color: #b9e4c2; }
.hidden { display: none !important; }

.status {
  background: #2c2c2c;
  border-radius: 4px;
  padding: 6px 8px;
  margin-bottom: 10px;
  color: #9a9a9a;
}

.row { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.row label { color: #9a9a9a; min-width: 70px; }
select { flex: 1; background: #3a3a3a; color: #d6d6d6; border: 1px solid #4a4a4a; border-radius: 4px; padding: 4px; }

.seg { display: flex; gap: 4px; margin-bottom: 8px; }
.seg button { flex: 1; }

.chips { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
.chips button { position: relative; }
.chips .del { margin-left: 6px; color: #b06a6a; font-weight: 700; }

.editor { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.editor input { width: 80px; background: #3a3a3a; color: #d6d6d6; border: 1px solid #4a4a4a; border-radius: 4px; padding: 4px; }
.hint { color: #8a8a8a; font-size: 11px; }

.anchor-head { justify-content: space-between; margin-bottom: 4px; }
.anchor-head .locked { color: #7fc98a; }

.preview {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  background: #111;
  border-radius: 4px;
  overflow: hidden;
  margin-bottom: 8px;
  cursor: crosshair;
}
.preview img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.thirds { position: absolute; background: rgba(255, 255, 255, 0.18); pointer-events: none; }
.thirds.v { top: 0; bottom: 0; width: 1px; }
.thirds.h { left: 0; right: 0; height: 1px; }
.marker {
  position: absolute;
  width: 16px; height: 16px;
  border: 2px solid #efa027;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.marker::after {
  content: "";
  position: absolute;
  left: 50%; top: 50%;
  width: 4px; height: 4px;
  background: #efa027;
  border-radius: 50%;
  transform: translate(-50%, -50%);
}
.preview-empty {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  color: #6a6a6a;
}

.apply {
  width: 100%;
  background: #2d8ceb;
  border-color: #2d8ceb;
  color: #fff;
  font-weight: 600;
  padding: 9px 0;
  margin-top: 4px;
}
.apply:disabled { opacity: 0.5; cursor: default; }
```

- [ ] **Step 3: Sanity-check in a browser**

Run: `open "AutoZoom/panel/index.html"`
Expected: dark panel renders with header, status line, track row, three type
buttons, empty chips row, preview box with thirds grid + marker, snap buttons,
Apply. (Scripts 404 — fine, they don't exist yet.)

- [ ] **Step 4: Commit**

```bash
git add AutoZoom/panel/index.html AutoZoom/panel/style.css
git commit -m "feat(panel): add static panel UI skeleton"
```

---

### Task 5: CEP bridge + host entry (AZ namespace, dispatch, JSON)

**Files:**
- Create: `AutoZoom/panel/lib/cep.js`
- Create: `AutoZoom/host/index.jsx`

- [ ] **Step 1: Create `AutoZoom/panel/lib/cep.js`**

Minimal wrapper around the `__adobe_cep__` global that CEP injects — only what
we need (no vendored 1,000-line CSInterface).

```js
(function (root) {
  "use strict";

  const hasCep = typeof root.__adobe_cep__ !== "undefined";

  const cep = {
    available: hasCep,
    extensionPath() {
      return hasCep ? root.__adobe_cep__.getSystemPath("extension") : "";
    },
    evalScript(script, callback) {
      if (!hasCep) {
        callback('{"ok":false,"error":"Not running inside Premiere."}');
        return;
      }
      root.__adobe_cep__.evalScript(script, callback);
    },
  };

  root.cep = cep;
})(window);
```

- [ ] **Step 2: Create `AutoZoom/host/index.jsx`**

```javascript
// ExtendScript (ES3). Single global namespace: AZ.
var AZ = AZ || {};
AZ.api = AZ.api || {};
AZ.TICKS_PER_SECOND = 254016000000;

// --- module loading -------------------------------------------------------
// $.fileName is this file's path when loaded via $.evalFile / ScriptPath.
AZ.dir = File($.fileName).parent.fsName;

AZ.loadModules = function () {
  var names = ["selection.jsx", "frameExport.jsx", "adjustmentLayer.jsx", "transform.jsx"];
  for (var i = 0; i < names.length; i++) {
    var f = File(AZ.dir + "/" + names[i]);
    if (f.exists) {
      $.evalFile(f);
    }
  }
};

// --- minimal JSON ----------------------------------------------------------
// ExtendScript has no native JSON. Output covers the shapes we return
// (objects, arrays, strings, finite numbers, booleans, null). Input is parsed
// with eval — acceptable: payloads come only from our own panel.
AZ.toJson = function (v) {
  if (v === null || v === undefined) return "null";
  var t = typeof v;
  if (t === "number") return isFinite(v) ? String(v) : "null";
  if (t === "boolean") return String(v);
  if (t === "string") {
    return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
      .replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t") + '"';
  }
  if (v instanceof Array) {
    var parts = [];
    for (var i = 0; i < v.length; i++) parts.push(AZ.toJson(v[i]));
    return "[" + parts.join(",") + "]";
  }
  var keys = [];
  for (var k in v) {
    if (v.hasOwnProperty(k)) keys.push(AZ.toJson(k) + ":" + AZ.toJson(v[k]));
  }
  return "{" + keys.join(",") + "}";
};

AZ.parseJson = function (s) {
  return eval("(" + s + ")");
};

// --- dispatcher ------------------------------------------------------------
// Every panel call goes through here: AZ.call("fnName", "<json args>").
// Returns a JSON string: {ok:true, data:...} | {ok:false, error:"..."}.
AZ.call = function (name, payloadStr) {
  try {
    if (!AZ.api[name]) throw new Error("Unknown host function: " + name);
    var args = payloadStr ? AZ.parseJson(payloadStr) : {};
    var data = AZ.api[name](args);
    return AZ.toJson({ ok: true, data: data === undefined ? null : data });
  } catch (e) {
    return AZ.toJson({ ok: false, error: e.message ? e.message : String(e) });
  }
};

// --- smoke-test entry ------------------------------------------------------
AZ.api.ping = function () {
  return { pong: true, premiere: app.version };
};

AZ.loadModules();
```

- [ ] **Step 3: Add the bridge helper to a new `AutoZoom/panel/main.js`** (only the bridge + ping for now; full wiring comes in Tasks 6–11)

```js
"use strict";

const ui = {
  banner: document.getElementById("banner"),
  status: document.getElementById("status"),
};

function showBanner(message, isOk = false) {
  ui.banner.textContent = message;
  ui.banner.classList.toggle("ok", isOk);
  ui.banner.classList.remove("hidden");
  if (isOk) setTimeout(() => ui.banner.classList.add("hidden"), 4000);
}

function callHost(fn, args, callback) {
  const payload = JSON.stringify(JSON.stringify(args || {}));
  const script = `AZ.call("${fn}", ${payload})`;
  cep.evalScript(script, (result) => {
    let parsed;
    try {
      parsed = JSON.parse(result);
    } catch (e) {
      parsed = { ok: false, error: "Host error: " + result };
    }
    callback(parsed);
  });
}

function loadHost(callback) {
  if (!cep.available) {
    showBanner("Not running inside Premiere — host calls disabled.");
    return;
  }
  const jsx = (cep.extensionPath() + "/host/index.jsx").replace(/\\/g, "/");
  cep.evalScript(`$.evalFile(new File(${JSON.stringify(jsx)})); "ok"`, () => {
    callHost("ping", {}, (res) => {
      if (!res.ok) showBanner(res.error);
      else callback();
    });
  });
}

loadHost(() => {
  ui.status.textContent = "Connected to Premiere. Select clips and hit Refresh.";
});
```

Note: the manifest's `ScriptPath` already loads `index.jsx`, but `loadHost`
re-evals it explicitly — this makes panel reloads (right-click → Reload) pick
up host changes without restarting Premiere, and is idempotent.

- [ ] **Step 4: Install and smoke-test in Premiere**

```bash
defaults write com.adobe.CSXS.12 PlayerDebugMode 1
ln -s "$(pwd)/AutoZoom" "$HOME/Library/Application Support/Adobe/CEP/extensions/AutoZoom"
```

Then start Premiere Pro → Window → Extensions → Auto Zoom.
Expected: panel opens, status line reads "Connected to Premiere."
If not, open http://localhost:8088 in Chrome to inspect the panel console.

- [ ] **Step 5: Commit**

```bash
git add AutoZoom/panel/lib/cep.js AutoZoom/host/index.jsx AutoZoom/panel/main.js
git commit -m "feat: add panel-host bridge with JSON dispatch and ping"
```

---

### Task 6: Selection info + track dropdown

**Files:**
- Create: `AutoZoom/host/selection.jsx`
- Modify: `AutoZoom/panel/main.js` (add state + refresh wiring)

- [ ] **Step 1: Create `AutoZoom/host/selection.jsx`**

```javascript
// Requires index.jsx (AZ namespace) to be loaded first.

AZ.api.getSelectionInfo = function () {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var sel = seq.getSelection();
  var clips = [];
  for (var i = 0; i < sel.length; i++) {
    if (sel[i].mediaType === "Video") clips.push(sel[i]);
  }
  if (clips.length === 0) throw new Error("Select at least one clip in the timeline.");

  var startTicks = null;
  var endTicks = null;
  for (var j = 0; j < clips.length; j++) {
    var s = Number(clips[j].start.ticks);
    var e = Number(clips[j].end.ticks);
    if (startTicks === null || s < startTicks) startTicks = s;
    if (endTicks === null || e > endTicks) endTicks = e;
  }

  var tracks = [];
  for (var t = 0; t < seq.videoTracks.numTracks; t++) {
    var name = seq.videoTracks[t].name;
    tracks.push({ index: t, name: name && name.length ? name : "V" + (t + 1) });
  }

  return {
    clipCount: clips.length,
    spanStartTicks: String(startTicks),
    spanEndTicks: String(endTicks),
    spanSeconds: (endTicks - startTicks) / AZ.TICKS_PER_SECOND,
    seqWidth: seq.frameSizeHorizontal,
    seqHeight: seq.frameSizeVertical,
    tracks: tracks
  };
};
```

- [ ] **Step 2: Wire it in `AutoZoom/panel/main.js`** — replace the file with:

```js
"use strict";

const ui = {
  banner: document.getElementById("banner"),
  status: document.getElementById("status"),
  track: document.getElementById("track"),
  refresh: document.getElementById("btn-refresh"),
  apply: document.getElementById("btn-apply"),
};

const state = {
  selection: null, // last getSelectionInfo result
  zoomType: "in",
  presets: [],
  selectedPresetId: null,
  anchor: { x: 0.5, y: 0.5 },
  anchorLocked: false,
};

function showBanner(message, isOk = false) {
  ui.banner.textContent = message;
  ui.banner.classList.toggle("ok", isOk);
  ui.banner.classList.remove("hidden");
  if (isOk) setTimeout(() => ui.banner.classList.add("hidden"), 4000);
}

function callHost(fn, args, callback) {
  const payload = JSON.stringify(JSON.stringify(args || {}));
  const script = `AZ.call("${fn}", ${payload})`;
  cep.evalScript(script, (result) => {
    let parsed;
    try {
      parsed = JSON.parse(result);
    } catch (e) {
      parsed = { ok: false, error: "Host error: " + result };
    }
    callback(parsed);
  });
}

function loadHost(callback) {
  if (!cep.available) {
    showBanner("Not running inside Premiere — host calls disabled.");
    return;
  }
  const jsx = (cep.extensionPath() + "/host/index.jsx").replace(/\\/g, "/");
  cep.evalScript(`$.evalFile(new File(${JSON.stringify(jsx)})); "ok"`, () => {
    callHost("ping", {}, (res) => {
      if (!res.ok) showBanner(res.error);
      else callback();
    });
  });
}

function refreshSelection() {
  callHost("getSelectionInfo", {}, (res) => {
    if (!res.ok) {
      state.selection = null;
      ui.status.textContent = res.error;
      ui.apply.disabled = true;
      return;
    }
    state.selection = res.data;
    const d = res.data;
    ui.status.textContent =
      `${d.clipCount} clip${d.clipCount === 1 ? "" : "s"} selected · ` +
      `${d.spanSeconds.toFixed(2)}s span`;
    const current = ui.track.value;
    ui.track.innerHTML = "";
    for (const t of d.tracks) {
      const opt = document.createElement("option");
      opt.value = String(t.index);
      opt.textContent = t.name;
      ui.track.appendChild(opt);
    }
    if ([...ui.track.options].some((o) => o.value === current)) {
      ui.track.value = current;
    }
    ui.apply.disabled = false;
  });
}

ui.refresh.addEventListener("click", refreshSelection);

loadHost(() => {
  ui.status.textContent = "Connected. Select clips and hit Refresh.";
  ui.apply.disabled = true;
  refreshSelection();
});
```

- [ ] **Step 3: Test in Premiere**

Reload the panel (right-click panel → Reload, or restart Premiere). Open a
sequence, select two clips, click Refresh.
Expected: status shows "2 clips selected · N.NNs span"; track dropdown lists
all video tracks; with nothing selected, status shows the error message and
Apply is disabled.

- [ ] **Step 4: Commit**

```bash
git add AutoZoom/host/selection.jsx AutoZoom/panel/main.js
git commit -m "feat: read timeline selection span and populate track dropdown"
```

---

### Task 7: Frame export + anchor picker

**Files:**
- Create: `AutoZoom/host/frameExport.jsx`
- Create: `AutoZoom/panel/anchor.js`
- Modify: `AutoZoom/panel/main.js` (wire anchor module)

- [ ] **Step 1: Create `AutoZoom/host/frameExport.jsx`**

```javascript
// Requires index.jsx (AZ namespace) to be loaded first.

// Exports the frame at the playhead (or the middle of the given span when the
// playhead is outside it) to a PNG in the temp folder. Returns { path }.
AZ.api.exportFrame = function (args) {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var pos = Number(seq.getPlayerPosition().ticks);
  var timeTicks = pos;
  var s = Number(args.spanStartTicks);
  var e = Number(args.spanEndTicks);
  if (!isNaN(s) && !isNaN(e) && e > s && (pos < s || pos >= e)) {
    timeTicks = Math.round((s + e) / 2);
  }

  var t = new Time();
  t.ticks = String(timeTicks);

  var path = Folder.temp.fsName + "/az_frame_" + new Date().getTime() + ".png";
  seq.exportFramePNG(t, path);

  if (!File(path).exists) throw new Error("Frame export failed.");
  return { path: path };
};
```

- [ ] **Step 2: Create `AutoZoom/panel/anchor.js`**

Owns the preview box: displaying the grabbed frame, placing the marker,
snapping, and persisting the locked anchor. Exposes `window.anchorPicker`.

```js
(function (root) {
  "use strict";

  const STORAGE_KEY = "az.anchor";

  const els = {
    preview: document.getElementById("preview"),
    frame: document.getElementById("frame"),
    marker: document.getElementById("marker"),
    empty: document.getElementById("preview-empty"),
    state: document.getElementById("anchor-state"),
    center: document.getElementById("btn-center"),
    upper: document.getElementById("btn-upper"),
  };

  function load() {
    try {
      const raw = root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (root.anchorMath.isValidAnchor(saved.anchor)) return saved;
      }
    } catch (e) { /* corrupted storage falls through to default */ }
    return { anchor: root.anchorMath.snapCenter(), locked: false };
  }

  let current = load();

  function render() {
    els.marker.style.left = current.anchor.x * 100 + "%";
    els.marker.style.top = current.anchor.y * 100 + "%";
    els.state.textContent = current.locked
      ? `locked at ${(current.anchor.x * 100).toFixed(0)}%, ${(current.anchor.y * 100).toFixed(0)}%`
      : "center (default)";
    els.state.classList.toggle("locked", current.locked);
  }

  function set(anchor, locked) {
    current = { anchor, locked };
    root.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    render();
  }

  els.preview.addEventListener("click", (event) => {
    const box = els.preview.getBoundingClientRect();
    const a = root.anchorMath.normFromClick(
      event.clientX - box.left,
      event.clientY - box.top,
      box.width,
      box.height
    );
    set(a, true);
  });

  els.center.addEventListener("click", () => set(root.anchorMath.snapCenter(), true));
  els.upper.addEventListener("click", () => set(root.anchorMath.snapUpperThird(), true));

  root.anchorPicker = {
    get() {
      return current.anchor;
    },
    showFrame(filePath) {
      els.frame.src = "file://" + encodeURI(filePath);
      els.empty.classList.add("hidden");
    },
  };

  render();
})(window);
```

- [ ] **Step 3: Wire Grab frame in `AutoZoom/panel/main.js`** — add after the `ui.refresh` listener:

```js
document.getElementById("btn-grab").addEventListener("click", () => {
  const span = state.selection
    ? {
        spanStartTicks: state.selection.spanStartTicks,
        spanEndTicks: state.selection.spanEndTicks,
      }
    : {};
  callHost("exportFrame", span, (res) => {
    if (!res.ok) {
      showBanner(res.error);
      return;
    }
    anchorPicker.showFrame(res.data.path);
  });
});
```

- [ ] **Step 4: Test in Premiere**

Reload panel. With a sequence open: click Grab frame → the monitor frame
appears in the preview with the thirds grid. Click on a face → marker moves
there, anchor state shows "locked at N%, N%". Click Center / Upper third →
marker snaps. Reload the panel → the locked anchor and marker position
survive (localStorage). Playhead outside the selected clips → grabbed frame
comes from the middle of the selection.

- [ ] **Step 5: Commit**

```bash
git add AutoZoom/host/frameExport.jsx AutoZoom/panel/anchor.js AutoZoom/panel/main.js
git commit -m "feat: add frame grab and click-to-place zoom anchor with persistence"
```

---

### Task 8: Adjustment layer find / create / insert / trim

**Files:**
- Create: `AutoZoom/host/adjustmentLayer.jsx`

Host-only task; exercised end-to-end in Task 10. A temporary smoke entry
lets it be tested in isolation first.

- [ ] **Step 1: Create `AutoZoom/host/adjustmentLayer.jsx`**

```javascript
// Requires index.jsx (AZ namespace) to be loaded first.

AZ.AL_NAME = "ZOOM-AL";

AZ.findItemByName = function (bin, name) {
  for (var i = 0; i < bin.children.numItems; i++) {
    var child = bin.children[i];
    if (child.name === name) return child;
    if (child.type === ProjectItemType.BIN) {
      var found = AZ.findItemByName(child, name);
      if (found) return found;
    }
  }
  return null;
};

// Strategy: existing ZOOM-AL item -> QE auto-create (when the build exposes
// it) -> error with one-time manual instructions.
AZ.getAdjustmentLayerItem = function () {
  var existing = AZ.findItemByName(app.project.rootItem, AZ.AL_NAME);
  if (existing) return existing;

  app.enableQE();
  if (typeof qe !== "undefined" && qe.project &&
      typeof qe.project.newAdjustmentLayer === "function") {
    try {
      var root = app.project.rootItem;
      var before = root.children.numItems;
      qe.project.newAdjustmentLayer();
      if (root.children.numItems > before) {
        var created = root.children[root.children.numItems - 1];
        created.name = AZ.AL_NAME;
        return created;
      }
    } catch (e) { /* fall through to manual instructions */ }
  }

  throw new Error(
    "One-time setup: File > New > Adjustment Layer, rename the new project " +
    "item to " + AZ.AL_NAME + ", then Apply again."
  );
};

// Inserts ZOOM-AL on videoTracks[trackIndex] covering [startTicks, endTicks).
// Refuses to overwrite existing clips. Returns the inserted trackItem.
AZ.insertAdjustmentLayer = function (trackIndex, startTicks, endTicks) {
  var seq = app.project.activeSequence;
  var track = seq.videoTracks[trackIndex];
  if (!track) throw new Error("Track V" + (trackIndex + 1) + " not found.");

  for (var i = 0; i < track.clips.numItems; i++) {
    var existing = track.clips[i];
    if (Number(existing.start.ticks) < endTicks &&
        Number(existing.end.ticks) > startTicks) {
      throw new Error(
        "Track V" + (trackIndex + 1) +
        " already has a clip in that range - pick another track."
      );
    }
  }

  var alItem = AZ.getAdjustmentLayerItem();
  track.overwriteClip(alItem, startTicks / AZ.TICKS_PER_SECOND);

  var halfFrame = AZ.TICKS_PER_SECOND / 120;
  var inserted = null;
  for (var j = 0; j < track.clips.numItems; j++) {
    var clip = track.clips[j];
    if (clip.projectItem && clip.projectItem.name === AZ.AL_NAME &&
        Math.abs(Number(clip.start.ticks) - startTicks) < halfFrame) {
      inserted = clip;
      break;
    }
  }
  if (!inserted) throw new Error("Could not locate the inserted adjustment layer.");

  var endTime = new Time();
  endTime.ticks = String(endTicks);
  inserted.end = endTime;

  if (Math.abs(Number(inserted.end.ticks) - endTicks) > halfFrame) {
    inserted.remove(false, false);
    throw new Error(
      "Could not trim the adjustment layer to the selection. " +
      "Lengthen the ZOOM-AL item's default duration and retry."
    );
  }
  return inserted;
};

// Temporary smoke entry - removed in Task 10 when applyZoom lands.
AZ.api.debugInsertAL = function (args) {
  var info = AZ.api.getSelectionInfo();
  var clip = AZ.insertAdjustmentLayer(
    Number(args.trackIndex),
    Number(info.spanStartTicks),
    Number(info.spanEndTicks)
  );
  return { insertedStartTicks: clip.start.ticks, insertedEndTicks: clip.end.ticks };
};
```

- [ ] **Step 2: Smoke-test in Premiere**

Reload panel. In the panel's DevTools console (http://localhost:8088):

```js
callHost("debugInsertAL", { trackIndex: 2 }, console.log);
```

with two clips selected and V3 empty.
Expected: `{ok: true, data: {...}}`; timeline shows a ZOOM-AL adjustment layer
on V3 exactly spanning the selection. Re-running on the same range returns
`{ok: false, error: "Track V3 already has a clip..."}` and the timeline is
unchanged. With no ZOOM-AL in the bin and QE creation unavailable, the
one-time-setup error appears; after creating/renaming the AL manually it
works.

- [ ] **Step 3: Commit**

```bash
git add AutoZoom/host/adjustmentLayer.jsx
git commit -m "feat(host): find or create ZOOM-AL and insert trimmed to selection span"
```

---

### Task 9: Transform effect + keyframes

**Files:**
- Create: `AutoZoom/host/transform.jsx`

- [ ] **Step 1: Create `AutoZoom/host/transform.jsx`**

```javascript
// Requires index.jsx (AZ namespace) to be loaded first.

// Calibration flags for undocumented API behavior - verified in manual
// testing (Task 12). Flip only if zooms land wrong:
//   POINTS_NORMALIZED  false -> point params take pixels, not 0..1
//   KEYS_USE_CLIP_TIME false -> keyframe times are sequence-relative
AZ.POINTS_NORMALIZED = true;
AZ.KEYS_USE_CLIP_TIME = true;

AZ.findComponent = function (clip, displayName) {
  for (var i = 0; i < clip.components.numItems; i++) {
    if (clip.components[i].displayName === displayName) return clip.components[i];
  }
  return null;
};

AZ.findProperty = function (component, displayName) {
  for (var i = 0; i < component.properties.numItems; i++) {
    if (component.properties[i].displayName === displayName) return component.properties[i];
  }
  return null;
};

// Applies the Transform effect via QE to the trackItem at startTicks on
// videoTracks[trackIndex]. QE is only used for addVideoEffect - everything
// else uses the vanilla DOM.
AZ.addTransformEffect = function (trackIndex, startTicks) {
  app.enableQE();
  var qeSeq = qe.project.getActiveSequence();
  var qeTrack = qeSeq.getVideoTrackAt(trackIndex);
  var startSecs = startTicks / AZ.TICKS_PER_SECOND;

  var target = null;
  for (var i = 0; i < qeTrack.numItems; i++) {
    var item = qeTrack.getItemAt(i);
    if (item && item.name === AZ.AL_NAME &&
        item.start && Math.abs(item.start.secs - startSecs) < 0.5) {
      target = item;
      break;
    }
  }
  if (!target) throw new Error("Could not find the adjustment layer to apply Transform.");

  var effect = qe.project.getVideoEffectByName("Transform");
  if (!effect) throw new Error("Transform effect unavailable in this Premiere install.");
  target.addVideoEffect(effect);
};

// opts: { type: "in"|"out"|"static", scale, anchorX, anchorY,
//         seqWidth, seqHeight }
// clip: the vanilla-DOM trackItem (re-fetched AFTER addTransformEffect so
//       its components list includes Transform).
AZ.configureTransform = function (clip, opts) {
  var comp = AZ.findComponent(clip, "Transform");
  if (!comp) throw new Error("Transform effect not found on the adjustment layer.");

  var point = AZ.POINTS_NORMALIZED
    ? [opts.anchorX, opts.anchorY]
    : [opts.anchorX * opts.seqWidth, opts.anchorY * opts.seqHeight];

  var anchorProp = AZ.findProperty(comp, "Anchor Point");
  var positionProp = AZ.findProperty(comp, "Position");
  if (anchorProp) anchorProp.setValue(point, true);
  if (positionProp) positionProp.setValue(point, true);

  // Prefer the Uniform Scale checkbox; if the build won't set it, keyframe
  // Scale (height) and Scale Width identically instead.
  var uniformOk = false;
  var uniformProp = AZ.findProperty(comp, "Uniform Scale");
  if (uniformProp) {
    try {
      uniformProp.setValue(true, true);
      uniformOk = !!uniformProp.getValue();
    } catch (e) { uniformOk = false; }
  }

  var durationSeconds =
    (Number(clip.end.ticks) - Number(clip.start.ticks)) / AZ.TICKS_PER_SECOND;
  var t0 = AZ.KEYS_USE_CLIP_TIME ? clip.inPoint.seconds : clip.start.seconds;
  var t1 = t0 + durationSeconds;

  function writeScale(prop) {
    if (!prop) return;
    if (opts.type === "static") {
      prop.setValue(opts.scale, true);
      return;
    }
    var startValue = opts.type === "in" ? 100 : opts.scale;
    var endValue = opts.type === "in" ? opts.scale : 100;
    prop.setTimeVarying(true);
    prop.addKey(t0);
    prop.setValueAtKey(t0, startValue, true);
    prop.addKey(t1);
    prop.setValueAtKey(t1, endValue, true);
  }

  writeScale(AZ.findProperty(comp, "Scale"));
  if (!uniformOk) writeScale(AZ.findProperty(comp, "Scale Width"));
};
```

Premiere's default keyframe interpolation is linear, which is what the spec
requires — no interpolation calls needed.

Note: "Transform", "Scale", etc. are English display names; an English-locale
Premiere install is a documented assumption (the user's install is English).

- [ ] **Step 2: Smoke-test in Premiere**

Reload panel. In DevTools console, with a ZOOM-AL already inserted on V3 at
the selection start (from Task 8's smoke test):

```js
cep.evalScript('AZ.call("ping","{}")', console.log); // confirm host loaded
```

then run a temporary end-to-end snippet:

```js
cep.evalScript(`(function(){
  var info = AZ.api.getSelectionInfo();
  AZ.addTransformEffect(2, Number(info.spanStartTicks));
  var track = app.project.activeSequence.videoTracks[2];
  var clip = null;
  for (var i = 0; i < track.clips.numItems; i++) {
    if (track.clips[i].projectItem.name === AZ.AL_NAME) clip = track.clips[i];
  }
  AZ.configureTransform(clip, {type:"in", scale:120, anchorX:0.5, anchorY:0.333,
    seqWidth:info.seqWidth, seqHeight:info.seqHeight});
  return "done";
})()`, console.log);
```

Expected: the AL on V3 now has a Transform effect; Effect Controls shows
Anchor Point/Position set, and Scale animating 100 → 120 with keyframes at the
layer's first and last frame. Playback zooms toward the upper-third point.

- [ ] **Step 3: Commit**

```bash
git add AutoZoom/host/transform.jsx
git commit -m "feat(host): apply Transform effect with anchor-targeted scale keyframes"
```

---

### Task 10: applyZoom orchestration + panel Apply button

**Files:**
- Modify: `AutoZoom/host/adjustmentLayer.jsx` (remove `AZ.api.debugInsertAL`)
- Modify: `AutoZoom/host/index.jsx` (add `AZ.api.applyZoom`)
- Modify: `AutoZoom/panel/main.js` (zoom type buttons + Apply wiring)

- [ ] **Step 1: Delete the `AZ.api.debugInsertAL` block** (the last function in `AutoZoom/host/adjustmentLayer.jsx`, including its comment).

- [ ] **Step 2: Add `applyZoom` to `AutoZoom/host/index.jsx`**, directly after the `AZ.api.ping` block:

```javascript
// args: { trackIndex, type: "in"|"out"|"static", scale,
//         anchor: {x, y}, spanStartTicks, spanEndTicks }
AZ.api.applyZoom = function (args) {
  var info = AZ.api.getSelectionInfo(); // re-validates selection + sequence

  // Fail if the timeline changed since the panel last read it.
  if (info.spanStartTicks !== String(args.spanStartTicks) ||
      info.spanEndTicks !== String(args.spanEndTicks)) {
    throw new Error("Selection changed - hit Refresh and apply again.");
  }

  var startTicks = Number(args.spanStartTicks);
  var endTicks = Number(args.spanEndTicks);
  var trackIndex = Number(args.trackIndex);

  var inserted = AZ.insertAdjustmentLayer(trackIndex, startTicks, endTicks);

  try {
    AZ.addTransformEffect(trackIndex, startTicks);

    // Re-fetch so components reflect the just-added Transform.
    var track = app.project.activeSequence.videoTracks[trackIndex];
    var fresh = null;
    var halfFrame = AZ.TICKS_PER_SECOND / 120;
    for (var i = 0; i < track.clips.numItems; i++) {
      var c = track.clips[i];
      if (c.projectItem && c.projectItem.name === AZ.AL_NAME &&
          Math.abs(Number(c.start.ticks) - startTicks) < halfFrame) {
        fresh = c;
        break;
      }
    }
    if (!fresh) throw new Error("Lost track of the inserted adjustment layer.");

    AZ.configureTransform(fresh, {
      type: args.type,
      scale: Number(args.scale),
      anchorX: Number(args.anchor.x),
      anchorY: Number(args.anchor.y),
      seqWidth: info.seqWidth,
      seqHeight: info.seqHeight
    });
  } catch (e) {
    // No half-applied state: pull the layer back out before reporting.
    try { inserted.remove(false, false); } catch (cleanupErr) {}
    throw e;
  }

  return {
    type: args.type,
    scale: Number(args.scale),
    track: "V" + (trackIndex + 1),
    spanSeconds: (endTicks - startTicks) / AZ.TICKS_PER_SECOND
  };
};
```

- [ ] **Step 3: Wire zoom type + Apply in `AutoZoom/panel/main.js`** — add after the Grab-frame listener:

```js
for (const btn of document.querySelectorAll("#zoom-type button")) {
  btn.addEventListener("click", () => {
    state.zoomType = btn.dataset.type;
    for (const b of document.querySelectorAll("#zoom-type button")) {
      b.classList.toggle("active", b === btn);
    }
  });
}

ui.apply.addEventListener("click", () => {
  if (!state.selection) {
    showBanner("Select clips in the timeline, then hit Refresh.");
    return;
  }
  const preset = state.presets.find((p) => p.id === state.selectedPresetId);
  if (!preset) {
    showBanner("Pick a zoom amount first.");
    return;
  }
  ui.apply.disabled = true;
  callHost("applyZoom", {
    trackIndex: Number(ui.track.value),
    type: state.zoomType,
    scale: preset.scale,
    anchor: anchorPicker.get(),
    spanStartTicks: state.selection.spanStartTicks,
    spanEndTicks: state.selection.spanEndTicks,
  }, (res) => {
    ui.apply.disabled = false;
    if (!res.ok) {
      showBanner(res.error);
      return;
    }
    const d = res.data;
    const label = d.type === "static" ? `static ${d.scale}%`
      : d.type === "in" ? `zoom in to ${d.scale}%`
      : `zoom out from ${d.scale}%`;
    showBanner(`Applied ${label} on ${d.track} (${d.spanSeconds.toFixed(2)}s).`, true);
  });
});
```

`state.presets` / `state.selectedPresetId` are populated in Task 11; until
then Apply reports "Pick a zoom amount first."

- [ ] **Step 4: Test in Premiere**

Reload panel. Select clips → Refresh → Apply.
Expected (pre-Task 11): "Pick a zoom amount first." banner — confirms the
wiring path. Full Apply flow is tested in Task 11 Step 4 once presets render.

- [ ] **Step 5: Commit**

```bash
git add AutoZoom/host/index.jsx AutoZoom/host/adjustmentLayer.jsx AutoZoom/panel/main.js
git commit -m "feat: orchestrate one-click zoom apply with rollback on failure"
```

---

### Task 11: Preset chips + editor UI

**Files:**
- Modify: `AutoZoom/panel/main.js` (preset rendering, persistence, editor)

- [ ] **Step 1: Add preset persistence + rendering to `AutoZoom/panel/main.js`** — add after the `callHost` definition:

```js
const PRESETS_KEY = "az.presets";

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
  localStorage.setItem(PRESETS_KEY, JSON.stringify(state.presets));
}

function renderPresets() {
  const box = document.getElementById("presets");
  box.innerHTML = "";
  for (const p of state.presets) {
    const btn = document.createElement("button");
    btn.textContent = p.label;
    btn.classList.toggle("active", p.id === state.selectedPresetId);
    btn.addEventListener("click", () => {
      state.selectedPresetId = p.id;
      renderPresets();
    });
    const editing = !document.getElementById("preset-editor").classList.contains("hidden");
    if (editing) {
      const del = document.createElement("span");
      del.className = "del";
      del.textContent = "×";
      del.addEventListener("click", (event) => {
        event.stopPropagation();
        state.presets = presetStore.removePreset(state.presets, p.id);
        if (state.selectedPresetId === p.id) state.selectedPresetId = null;
        savePresets();
        renderPresets();
      });
      btn.appendChild(del);
    }
    box.appendChild(btn);
  }
}
```

- [ ] **Step 2: Wire the editor controls** — add after the Apply listener:

```js
document.getElementById("btn-settings").addEventListener("click", () => {
  document.getElementById("preset-editor").classList.toggle("hidden");
  renderPresets();
});

document.getElementById("btn-add-preset").addEventListener("click", () => {
  const input = document.getElementById("new-preset");
  try {
    state.presets = presetStore.addPreset(state.presets, Number(input.value));
    savePresets();
    input.value = "";
    renderPresets();
  } catch (e) {
    showBanner(e.message);
  }
});
```

- [ ] **Step 3: Initialize presets on load** — inside the existing `loadHost(...)` callback, before `refreshSelection()`:

```js
state.presets = loadPresets();
state.selectedPresetId = state.presets[1] ? state.presets[1].id : state.presets[0]?.id ?? null;
renderPresets();
```

(120% pre-selected — the most common zoom.)

- [ ] **Step 4: Full end-to-end test in Premiere**

Reload panel. Expected:
- Chips show 110% 120% 135% 150%, 120% active.
- Gear → editor appears; add 200 → chip appears; × removes; both survive a
  panel reload.
- Select clips → Refresh → pick Zoom in 120% → Apply → green success banner;
  timeline gets the trimmed ZOOM-AL with Transform keyframes; playback zooms
  into the locked anchor.

- [ ] **Step 5: Commit**

```bash
git add AutoZoom/panel/main.js
git commit -m "feat(panel): add editable persistent zoom presets"
```

---

### Task 12: Manual acceptance run + calibration

**Files:**
- Modify: `docs/superpowers/specs/2026-06-11-auto-zoom-plugin-design.md` (tick checklist)
- Possibly modify: `AutoZoom/host/transform.jsx` (calibration flags)

- [ ] **Step 1: Run the spec's manual checklist in Premiere** (spec § Testing). For each item, do it in a scratch project and tick the checkbox in the spec file.

- [ ] **Step 2: Calibrate if needed.** Two known-unknowns to verify on the "zoom visually centers on the marked point" item:
  - Zoom drifts toward a corner instead of the marker → set
    `AZ.POINTS_NORMALIZED = false` in `transform.jsx` (point params are
    pixels), reload, retest.
  - Keyframes don't sit at the layer's first/last frame → set
    `AZ.KEYS_USE_CLIP_TIME = false` (times are sequence-relative), reload,
    retest.

- [ ] **Step 3: Run unit tests one final time**

Run: `npm test`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "test: complete manual acceptance checklist and calibrate transform flags"
```
