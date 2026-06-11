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
