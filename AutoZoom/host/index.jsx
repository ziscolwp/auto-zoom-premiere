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
  var names = ["selection.jsx", "targeting.jsx", "frameExport.jsx",
               "adjustmentLayer.jsx", "transform.jsx"];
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

// args: { trackIndex: number | "auto", type: "in"|"out"|"static", scale,
//         anchor: {x, y}, spanStartTicks, spanEndTicks,
//         range: { mode: "clip"|"playhead"|"centered", seconds } }
// spanStartTicks/spanEndTicks describe the SELECTION the panel last saw and
// are only a staleness guard; the span actually zoomed comes from `range`.
AZ.api.applyZoom = function (args) {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var clips = AZ.selectedVideoClips(seq);
  if (clips.length === 0) throw new Error("Select at least one clip in the timeline.");
  var bounds = AZ.selectionBounds(clips);

  // Fail if the timeline changed since the panel last read it.
  if (String(bounds.startTicks) !== String(args.spanStartTicks) ||
      String(bounds.endTicks) !== String(args.spanEndTicks)) {
    throw new Error("Selection changed - apply again to use the new selection.");
  }

  var frameTicks = Number(seq.timebase);
  var span = AZ.resolveSpan(
    args.range || { mode: "clip", seconds: 0 },
    bounds,
    AZ.playheadTicks(seq),
    isFinite(frameTicks) && frameTicks > 0 ? frameTicks : null
  );
  var startTicks = span.startTicks;
  var endTicks = span.endTicks;

  var target = AZ.resolveTargetTrack(
    seq,
    args.trackIndex === "auto" ? "auto" : Number(args.trackIndex),
    clips,
    startTicks,
    endTicks
  );
  var trackIndex = target.index;

  var inserted = AZ.insertAdjustmentLayer(trackIndex, startTicks, endTicks);
  var insertedItem = inserted.projectItem;

  try {
    AZ.addTransformEffect(trackIndex, startTicks);

    // Re-fetch so components reflect the just-added Transform. The sequence is
    // re-read too: adding a track invalidates the earlier handle on some builds.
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
      seqWidth: seq.frameSizeHorizontal,
      seqHeight: seq.frameSizeVertical,
      curveLUT: args.curveLUT || null,
      motionBlur: args.motionBlur || null
    });
  } catch (e) {
    // No half-applied state: pull the layer back out before reporting. A track
    // that Auto had to create is deliberately left behind - an empty track is
    // harmless and one click to delete, whereas removing one shifts every
    // index above it while the user's clips are on them.
    try { inserted.remove(false, false); } catch (cleanupErr) {}
    throw e;
  }

  return {
    type: args.type,
    scale: Number(args.scale),
    track: "V" + (trackIndex + 1),
    trackIndex: trackIndex,
    trackWasCreated: !!target.created,
    trackWasAuto: !!target.auto,
    spanSeconds: (endTicks - startTicks) / AZ.TICKS_PER_SECOND,
    // Echoed back so the panel can undo exactly this zoom and nothing else.
    startTicks: String(startTicks),
    endTicks: String(endTicks),
    warning: AZ.insertWarning || null
  };
};

// args: { trackIndex, startTicks } - the values applyZoom returned.
// Removes that one adjustment layer. Refuses to delete anything that isn't an
// adjustment layer, so a stale record can never take out the user's footage.
AZ.api.removeZoom = function (args) {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var trackIndex = Number(args.trackIndex);
  var track = seq.videoTracks[trackIndex];
  if (!track) throw new Error("Track V" + (trackIndex + 1) + " is gone.");

  var startTicks = Number(args.startTicks);
  var halfFrame = AZ.TICKS_PER_SECOND / 120;
  for (var i = 0; i < track.clips.numItems; i++) {
    var clip = track.clips[i];
    if (Math.abs(Number(clip.start.ticks) - startTicks) >= halfFrame) continue;
    if (!AZ.isAdjustmentLayerItem(clip.projectItem)) {
      throw new Error(
        "The clip at that spot on V" + (trackIndex + 1) +
        " is not an adjustment layer - leaving it alone."
      );
    }
    clip.remove(false, false);
    return { track: "V" + (trackIndex + 1) };
  }
  throw new Error("That zoom is no longer on V" + (trackIndex + 1) + " - nothing to undo.");
};

AZ.loadModules();
