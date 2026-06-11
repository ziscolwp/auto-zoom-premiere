// Requires index.jsx (AZ namespace) to be loaded first.

AZ.api.getSelectionInfo = function () {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var sel = seq.getSelection();
  var clips = [];
  for (var i = 0; i < sel.length; i++) {
    if (sel[i].mediaType === "Video") clips.push(sel[i]);
  }
  if (clips.length === 0) throw new Error("Select at least one clip in the timeline.");

  var startTicks = null;
  var endTicks = null;
  for (var j = 0; j < clips.length; j++) {
    var s = Number(clips[j].start.ticks);
    var e = Number(clips[j].end.ticks);
    if (startTicks === null || s < startTicks) startTicks = s;
    if (endTicks === null || e > endTicks) endTicks = e;
  }

  var tracks = [];
  for (var t = 0; t < seq.videoTracks.numTracks; t++) {
    var name = seq.videoTracks[t].name;
    tracks.push({ index: t, name: name && name.length ? name : "V" + (t + 1) });
  }

  return {
    clipCount: clips.length,
    spanStartTicks: String(startTicks),
    spanEndTicks: String(endTicks),
    spanSeconds: (endTicks - startTicks) / AZ.TICKS_PER_SECOND,
    seqWidth: seq.frameSizeHorizontal,
    seqHeight: seq.frameSizeVertical,
    tracks: tracks
  };
};
