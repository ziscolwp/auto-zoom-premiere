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

loadHost(() => {
  ui.status.textContent = "Connected. Select clips and hit Refresh.";
  ui.apply.disabled = true;
  refreshSelection();
});
