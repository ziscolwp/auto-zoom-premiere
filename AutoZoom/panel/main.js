"use strict";

const ui = {
  banner: document.getElementById("banner"),
  status: document.getElementById("status"),
  track: document.getElementById("track"),
  undo: document.getElementById("btn-undo"),
  apply: document.getElementById("btn-apply"),
};

const TRACK_KEY = "az.track";

let bannerTimer = null;
function showBanner(message, isOk = false) {
  // Cancel any pending auto-hide so an earlier success banner's timeout
  // can't blank out a message shown right after it.
  clearTimeout(bannerTimer);
  ui.banner.textContent = message;
  ui.banner.classList.toggle("ok", isOk);
  ui.banner.classList.remove("hidden");
  if (isOk) bannerTimer = setTimeout(() => ui.banner.classList.add("hidden"), 3500);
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

// --- selection polling ------------------------------------------------------
// Selection is polled; these diff keys gate DOM updates so the UI only
// re-renders when something actually changed (no dropdown flicker).
let lastSelectionKey = null;
let lastTracksKey = null;
// The apply lifecycle owns the panel while a zoom is being written; polls must
// not repaint the status line mid-apply.
let applyInFlight = false;
let hasSelection = false;

// Auto leads because it is the right answer nearly always: the first free track
// above the footage, which is where an adjustment layer has to sit to be
// visible at all. It exists from the first paint so the dropdown is never
// empty, even before the host has answered.
function autoOption() {
  const auto = document.createElement("option");
  auto.value = "auto";
  auto.textContent = "Auto (above clip)";
  return auto;
}

function renderTracks(tracks) {
  const key = JSON.stringify(tracks);
  if (key === lastTracksKey) return;
  lastTracksKey = key;
  // The change handler persists every pick, so storage - not the live value -
  // is the source of truth across rebuilds of the option list.
  const current = localStorage.getItem(TRACK_KEY) || "auto";
  ui.track.innerHTML = "";
  ui.track.appendChild(autoOption());
  for (const t of tracks) {
    const opt = document.createElement("option");
    opt.value = String(t.index);
    opt.textContent = t.name;
    ui.track.appendChild(opt);
  }
  ui.track.value = [...ui.track.options].some((o) => o.value === current) ? current : "auto";
}

function refreshSelection(force = false) {
  callHost("getSelectionInfo", {}, (res) => {
    if (!res.ok) {
      // Errors are never diff-gated, and clearing the keys guarantees the
      // next valid selection re-renders even if it matches a pre-error one.
      lastSelectionKey = null;
      lastTracksKey = null;
      hasSelection = false;
      setStatus(res.error, "bad");
      return;
    }
    const key = JSON.stringify(res);
    if (!force && key === lastSelectionKey) return;
    lastSelectionKey = key;
    const d = res.data;
    renderTracks(d.tracks);
    hasSelection = d.hasSelection;
    if (!d.hasSelection) {
      setStatus("No clip selected", "idle");
      return;
    }
    setStatus(
      `${d.clipCount} clip${d.clipCount === 1 ? "" : "s"} · ${d.spanSeconds.toFixed(2)}s`,
      "ready"
    );
  });
}

function setStatus(text, kind) {
  ui.status.textContent = text;
  ui.status.className = "status " + (kind || "");
}

const POLL_MS = 400;
const IDLE_AFTER_MS = 20000;
let lastActivity = Date.now();

function startSelectionPolling() {
  for (const evt of ["mousemove", "mousedown", "keydown"]) {
    document.addEventListener(evt, () => { lastActivity = Date.now(); }, true);
  }
  let tick = 0;
  setInterval(() => {
    // Never rebuild the dropdown out from under an open picker, and stay quiet
    // while a zoom is being written.
    if (applyInFlight || document.activeElement === ui.track) return;
    tick++;
    // Polling costs host-thread time during playback, so an untouched panel
    // backs off to a quarter of the rate instead of hammering the sequence.
    if (Date.now() - lastActivity > IDLE_AFTER_MS && tick % 4 !== 0) return;
    refreshSelection(false);
  }, POLL_MS);
}

// --- apply ------------------------------------------------------------------

let lastApplied = null; // { trackIndex, startTicks, label } for undo

function setUndoState() {
  ui.undo.disabled = !lastApplied;
  ui.undo.title = lastApplied
    ? `Remove the ${lastApplied.label} you just applied (U)`
    : "Nothing to undo yet";
}

function applySpec(spec, button, label) {
  if (applyInFlight) return;
  if (!spec) {
    showBanner("Pick a zoom amount first.");
    customUI.expand();
    return;
  }
  // A style can outlive the curve it names. Baking linear instead would be a
  // silently different move than the one on the button.
  if (spec.curveId !== "linear" && !curveUI.paramsFor(spec.curveId)) {
    showBanner(`"${label}" uses a curve that was deleted — re-save the style.`);
    return;
  }

  applyInFlight = true;
  setStatus("Applying…", "busy");
  document.body.classList.add("busy");

  const fail = (message) => {
    applyInFlight = false;
    document.body.classList.remove("busy");
    stylesUI.flash(button, false);
    showBanner(message);
    refreshSelection(true);
  };

  // Read the selection immediately before writing rather than trusting the
  // last poll: that closes the window where clicking a style right after
  // clicking a clip applied to the previous one (or refused outright).
  callHost("getSelectionInfo", {}, (res) => {
    if (!res.ok) return fail(res.error);
    const sel = res.data;
    if (!sel.hasSelection) return fail("Select a clip in the timeline first.");

    // Anything that isn't an explicit track index means Auto. Number("") is 0,
    // so a not-yet-populated dropdown would otherwise silently target V1.
    const raw = ui.track.value;
    const trackValue = raw === "" || raw === "auto" ? "auto" : Number(raw);
    if (trackValue !== "auto" && !Number.isInteger(trackValue)) {
      return fail("Target track is invalid — pick a track, or leave it on Auto.");
    }
    callHost("applyZoom", {
      trackIndex: trackValue,
      type: spec.type,
      scale: spec.scale,
      anchor: anchorPicker.get(),
      spanStartTicks: sel.spanStartTicks,
      spanEndTicks: sel.spanEndTicks,
      curveLUT: curveUI.lutFor(spec.curveId),
      range: spec.range,
      motionBlur: { enabled: spec.blur, shutterAngle: customUI.shutterAngle() },
    }, (result) => {
      applyInFlight = false;
      document.body.classList.remove("busy");
      refreshSelection(true);
      if (!result.ok) {
        stylesUI.flash(button, false);
        showBanner(result.error);
        return;
      }
      const d = result.data;
      lastApplied = { trackIndex: d.trackIndex, startTicks: d.startTicks, label };
      setUndoState();
      stylesUI.flash(button, true);
      const note = [
        d.trackWasCreated ? "new track" : null,
        d.warning || null,
      ].filter(Boolean).join(" · ");
      showBanner(
        `${label} on ${d.track} (${d.spanSeconds.toFixed(2)}s)` +
        (note ? ` — ${note}` : ""),
        true
      );
    });
  });
}

function undoLast() {
  if (!lastApplied || applyInFlight) return;
  const target = lastApplied;
  applyInFlight = true;
  setStatus("Undoing…", "busy");
  callHost("removeZoom", {
    trackIndex: target.trackIndex,
    startTicks: target.startTicks,
  }, (res) => {
    applyInFlight = false;
    refreshSelection(true);
    if (!res.ok) {
      showBanner(res.error);
      return;
    }
    // One level only: after the layer is gone there is nothing recorded to
    // remove, and guessing at an older zoom would delete the wrong thing.
    lastApplied = null;
    setUndoState();
    showBanner(`Removed ${target.label} from ${res.data.track}.`, true);
  });
}

// --- wiring -----------------------------------------------------------------

const autoZoom = {
  showBanner,
  applyStyle(style, button) {
    applySpec(style, button, style.label);
  },
};

ui.status.addEventListener("click", () => refreshSelection(true));
ui.track.addEventListener("change", () => localStorage.setItem(TRACK_KEY, ui.track.value));
ui.undo.addEventListener("click", undoLast);

ui.apply.addEventListener("click", () => {
  applySpec(customUI.spec(), ui.apply, "Custom zoom");
});

document.getElementById("btn-save-style").addEventListener("click", () => {
  const spec = customUI.spec();
  if (!spec) {
    showBanner("Pick a zoom amount first.");
    return;
  }
  try {
    // Name it after the two things the meta line doesn't already say - the
    // curve and the amount - so the button isn't captioned twice.
    const added = stylesUI.addFromSpec(
      spec,
      `${curveUI.labelFor(spec.curveId)} ${spec.scale}%`
    );
    showBanner(`Saved "${added.label}" to your styles.`, true);
  } catch (e) {
    showBanner(e.message);
  }
});

let settingsOpen = false;
document.getElementById("btn-settings").addEventListener("click", () => {
  settingsOpen = !settingsOpen;
  document.getElementById("settings").classList.toggle("hidden", !settingsOpen);
  stylesUI.setEditing(settingsOpen);
  customUI.setEditing(settingsOpen);
});

document.getElementById("btn-grab").addEventListener("click", () => {
  callHost("exportFrame", {}, (res) => {
    if (!res.ok) {
      showBanner(res.error);
      return;
    }
    anchorPicker.showFrame(res.data.path);
  });
});

// Digits fire styles by position; typing in a field never counts as a shortcut.
document.addEventListener("keydown", (event) => {
  const tag = event.target && event.target.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key >= "1" && event.key <= "9") {
    if (stylesUI.applyIndex(Number(event.key) - 1)) event.preventDefault();
  } else if (event.key === "u" || event.key === "U" || event.key === "Backspace") {
    event.preventDefault();
    undoLast();
  }
});

ui.track.appendChild(autoOption());
ui.track.value = localStorage.getItem(TRACK_KEY) || "auto";

curveUI.init();
customUI.init();
stylesUI.init();
setUndoState();

loadHost(() => {
  setStatus("Connected", "idle");
  refreshSelection(true);
  startSelectionPolling();
});
