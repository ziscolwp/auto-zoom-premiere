// Requires index.jsx (AZ namespace) to be loaded first.

// Exports the single frame under the playhead to a PNG in the temp folder.
// Sequence.exportFramePNG is missing on some builds (seen on PPro 2025), so
// fall back to the QE DOM equivalent, which takes the CTI timecode string.
// Returns { path }.
AZ.api.exportFrame = function () {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var path = Folder.temp.fsName + AZ.SEP + "az_frame_" + new Date().getTime() + ".png";

  if (typeof seq.exportFramePNG === "function") {
    seq.exportFramePNG(seq.getPlayerPosition(), path);
  } else {
    app.enableQE();
    var qeSeq = qe.project.getActiveSequence();
    if (!qeSeq || typeof qeSeq.exportFramePNG !== "function") {
      throw new Error("This Premiere build exposes no frame-export API.");
    }
    var tc = (qeSeq.CTI && qeSeq.CTI.timecode) ? qeSeq.CTI.timecode : null;
    if (!tc) throw new Error("Could not read the playhead timecode (QE CTI missing).");
    qeSeq.exportFramePNG(tc, path);
  }

  // Either API may finish writing a beat after returning, and some QE builds
  // append their own .png extension - poll briefly for both candidates.
  for (var i = 0; i < 30; i++) {
    if (File(path).exists) return { path: path };
    if (File(path + ".png").exists) return { path: path + ".png" };
    $.sleep(100);
  }
  throw new Error("Frame export failed (no file written).");
};
