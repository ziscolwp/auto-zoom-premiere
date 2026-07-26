// Requires index.jsx (AZ namespace) to be loaded first.

// The selected video TrackItems, in selection order. Shared by the polled
// info call and by applyZoom, which needs the live items (not a JSON copy) to
// work out which track the footage sits on.
AZ.selectedVideoClips = function (seq) {
  var sel = seq.getSelection();
  var clips = [];
  for (var i = 0; i < sel.length; i++) {
    if (sel[i].mediaType === "Video") clips.push(sel[i]);
  }
  return clips;
};

// Outer bounds of a clip list, or null ticks when the list is empty.
AZ.selectionBounds = function (clips) {
  var startTicks = null;
  var endTicks = null;
  for (var j = 0; j < clips.length; j++) {
    var s = Number(clips[j].start.ticks);
    var e = Number(clips[j].end.ticks);
    if (startTicks === null || s < startTicks) startTicks = s;
    if (endTicks === null || e > endTicks) endTicks = e;
  }
  return { startTicks: startTicks, endTicks: endTicks };
};

// Playhead position in ticks. Builds disagree on whether this exists and what
// it returns, so an unreadable playhead is reported as null and treated by
// callers as "no hint" rather than as an error.
AZ.playheadTicks = function (seq) {
  try {
    var pos = seq.getPlayerPosition();
    if (pos && pos.ticks !== undefined) return String(pos.ticks);
  } catch (e) { /* build doesn't expose it */ }
  return null;
};

AZ.api.getSelectionInfo = function () {
  var seq = app.project.activeSequence;
  if (!seq) throw new Error("Open a sequence first.");

  var clips = AZ.selectedVideoClips(seq);
  var bounds = AZ.selectionBounds(clips);

  // Tracks depend only on the sequence, never on the selection - an empty
  // selection must still fill the target-track dropdown, otherwise the picker
  // stays blank until the user happens to select a clip.
  var tracks = [];
  for (var t = 0; t < seq.videoTracks.numTracks; t++) {
    var name = seq.videoTracks[t].name;
    tracks.push({ index: t, name: name && name.length ? name : "V" + (t + 1) });
  }

  // This call is polled, so it stays deliberately cheap: track *names* only.
  // Nothing here walks the clips on every track - the occupancy scan that
  // picks an auto target runs once per apply instead.
  return {
    clipCount: clips.length,
    hasSelection: clips.length > 0,
    message: clips.length > 0 ? "" : "Select at least one clip in the timeline.",
    spanStartTicks: bounds.startTicks === null ? null : String(bounds.startTicks),
    spanEndTicks: bounds.endTicks === null ? null : String(bounds.endTicks),
    spanSeconds: bounds.startTicks === null
      ? 0
      : (bounds.endTicks - bounds.startTicks) / AZ.TICKS_PER_SECOND,
    playheadTicks: AZ.playheadTicks(seq),
    seqWidth: seq.frameSizeHorizontal,
    seqHeight: seq.frameSizeVertical,
    tracks: tracks
  };
};
