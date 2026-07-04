// ExtendScript (ES3). Single global namespace: AZ.
var AZ = AZ || {};
AZ.api = AZ.api || {};
AZ.TICKS_PER_SECOND = 254016000000;

// --- module loading -------------------------------------------------------
// $.fileName is this file's path when loaded via $.evalFile / ScriptPath.
AZ.dir = File($.fileName).parent.fsName;
// fsName paths are platform-native; joins must match or Windows builds of
// Premiere may receive mixed-separator paths their native APIs reject.
AZ.SEP = (File.fs === "Windows") ? "\\" : "/";

AZ.loadModules = function () {
  var names = ["selection.jsx", "frameExport.jsx", "adjustmentLayer.jsx", "transform.jsx"];
  for (var i = 0; i < names.length; i++) {
    var f = File(AZ.dir + AZ.SEP + names[i]);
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
    var msg = e.message ? e.message : String(e);
    // Source location turns vague user reports into pinpointed bugs.
    try {
      if (e.fileName) msg += " (" + File(e.fileName).name + ":" + e.line + ")";
      else if (e.line) msg += " (line " + e.line + ")";
    } catch (ignored) {}
    return AZ.toJson({ ok: false, error: msg });
  }
};

// --- smoke-test entry ------------------------------------------------------
AZ.api.ping = function () {
  return { pong: true, premiere: app.version };
};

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
  var insertedItem = inserted.projectItem;

  try {
    AZ.addTransformEffect(trackIndex, startTicks);

    // Re-fetch so components reflect the just-added Transform.
    var track = app.project.activeSequence.videoTracks[trackIndex];
    var fresh = null;
    var halfFrame = AZ.TICKS_PER_SECOND / 120;
    for (var i = 0; i < track.clips.numItems; i++) {
      var c = track.clips[i];
      if (AZ.clipMatchesItem(c, insertedItem) &&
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
      seqHeight: info.seqHeight,
      curveLUT: args.curveLUT || null,
      motionBlur: args.motionBlur || null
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
    spanSeconds: (endTicks - startTicks) / AZ.TICKS_PER_SECOND,
    warning: AZ.insertWarning || null
  };
};

AZ.loadModules();
