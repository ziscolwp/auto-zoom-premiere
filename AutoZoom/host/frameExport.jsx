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
