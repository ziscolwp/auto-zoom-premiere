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

let bannerTimer = null;
function showBanner(message, isOk = false) {
  // Cancel any pending auto-hide so an earlier success banner's timeout
  // can't blank out a message shown right after it.
  clearTimeout(bannerTimer);
  ui.banner.textContent = message;
  ui.banner.classList.toggle("ok", isOk);
  ui.banner.classList.remove("hidden");
  if (isOk) bannerTimer = setTimeout(() => ui.banner.classList.add("hidden"), 4000);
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

// Selection is polled continuously; these diff keys gate DOM updates so the
// UI only re-renders when something actually changed (no dropdown flicker).
let lastSelectionKey = null;
let lastTracksKey = null;
// The apply lifecycle owns the Apply button while a zoom is being written;
// polls must not re-enable it mid-apply.
let applyInFlight = false;

function renderTracks(tracks) {
  const key = JSON.stringify(tracks);
  if (key === lastTracksKey) return;
  lastTracksKey = key;
  const current = ui.track.value;
  ui.track.innerHTML = "";
  for (const t of tracks) {
    const opt = document.createElement("option");
    opt.value = String(t.index);
    opt.textContent = t.name;
    ui.track.appendChild(opt);
  }
  if ([...ui.track.options].some((o) => o.value === current)) {
    ui.track.value = current;
  }
}

function refreshSelection(force = false) {
  callHost("getSelectionInfo", {}, (res) => {
    if (!res.ok) {
      // Errors are never diff-gated, and clearing the key guarantees the
      // next valid selection re-renders even if it matches a pre-error one.
      lastSelectionKey = null;
      state.selection = null;
      ui.status.textContent = res.error;
      if (!applyInFlight) ui.apply.disabled = true;
      return;
    }
    const key = JSON.stringify(res);
    if (!force && key === lastSelectionKey) return;
    lastSelectionKey = key;
    state.selection = res.data;
    const d = res.data;
    ui.status.textContent =
      `${d.clipCount} clip${d.clipCount === 1 ? "" : "s"} selected · ` +
      `${d.spanSeconds.toFixed(2)}s span`;
    renderTracks(d.tracks);
    if (!applyInFlight) ui.apply.disabled = false;
  });
}

function startSelectionPolling() {
  setInterval(() => {
    // Never rebuild the dropdown out from under an open picker, and stay
    // quiet while a zoom is being written.
    if (document.activeElement === ui.track) return;
    if (applyInFlight) return;
    refreshSelection(false);
  }, 800);
}

ui.refresh.addEventListener("click", () => refreshSelection(true));

document.getElementById("btn-grab").addEventListener("click", () => {
  callHost("exportFrame", {}, (res) => {
    if (!res.ok) {
      showBanner(res.error);
      return;
    }
    anchorPicker.showFrame(res.data.path);
  });
});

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
  applyInFlight = true;
  // Polling is suspended while applying, so own the status line: baked
  // curves write many keyframes and must not look like a frozen panel.
  ui.status.textContent = "Applying zoom…";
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
    applyInFlight = false;
    ui.apply.disabled = false;
    refreshSelection(true); // repaint the status line we took over above
    if (!res.ok) {
      showBanner(res.error);
      return;
    }
    const d = res.data;
    const label = d.type === "static" ? `static ${d.scale}%`
      : d.type === "in" ? `zoom in to ${d.scale}%`
      : `zoom out from ${d.scale}%`;
    const note = d.warning ? ` ${d.warning}` : "";
    showBanner(`Applied ${label} on ${d.track} (${d.spanSeconds.toFixed(2)}s).${note}`, true);
  });
});

document.getElementById("btn-settings").addEventListener("click", () => {
  document.getElementById("preset-editor").classList.toggle("hidden");
  renderPresets();
  curveUI.refreshEditingState();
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

state.presets = loadPresets();
state.selectedPresetId = state.presets[1] ? state.presets[1].id : state.presets[0]?.id ?? null;
renderPresets();
curveUI.init();

loadHost(() => {
  ui.status.textContent = "Connected. Select clips in the timeline.";
  ui.apply.disabled = true;
  refreshSelection(true);
  startSelectionPolling();
});
