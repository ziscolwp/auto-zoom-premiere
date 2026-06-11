// Requires index.jsx (AZ namespace) to be loaded first.

// Exports the single frame under the playhead to a PNG in the temp folder.
// Returns { path }.
AZ.api.exportFrame = function () {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var t = seq.getPlayerPosition();
  var path = Folder.temp.fsName + "/az_frame_" + new Date().getTime() + ".png";
  seq.exportFramePNG(t, path);

  if (!File(path).exists) throw new Error("Frame export failed.");
  return { path: path };
};
