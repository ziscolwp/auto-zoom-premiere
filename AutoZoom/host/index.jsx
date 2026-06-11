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
