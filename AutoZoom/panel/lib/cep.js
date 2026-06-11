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
