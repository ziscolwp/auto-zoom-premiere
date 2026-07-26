// Requires index.jsx (AZ namespace) to be loaded first.
// Answers the two "where does this zoom go?" questions: which track, and
// which slice of time. Both halves are pure functions over plain numbers so
// they can be unit-tested outside Premiere (tests/targeting.test.js).

// --- track choice -----------------------------------------------------------

// trackRanges[i] is the list of {start, end} tick ranges occupied on video
// track i. Returns the lowest index >= minIndex with nothing in the way, or
// -1 when every track above the floor is busy. Ranges are half-open: a clip
// ending exactly where the span starts does not block it.
AZ.chooseTrack = function (trackRanges, minIndex, startTicks, endTicks) {
  var floor = minIndex > 0 ? minIndex : 0;
  for (var t = floor; t < trackRanges.length; t++) {
    var ranges = trackRanges[t] || [];
    var free = true;
    for (var i = 0; i < ranges.length; i++) {
      if (Number(ranges[i].start) < endTicks && Number(ranges[i].end) > startTicks) {
        free = false;
        break;
      }
    }
    if (free) return t;
  }
  return -1;
};

// --- span choice ------------------------------------------------------------

// range:     { mode: "clip"|"playhead"|"centered", seconds }
// selection: { startTicks, endTicks } - the selected clips' outer bounds
// playheadTicks: current CTI, or null when the build won't report it
// frameTicks: sequence timebase, used only for the minimum-length guard
//
// Everything is integer ticks: a span that lands mid-frame would put the
// adjustment layer's edges off frame boundaries.
AZ.resolveSpan = function (range, selection, playheadTicks, frameTicks) {
  var selStart = Math.round(Number(selection.startTicks));
  var selEnd = Math.round(Number(selection.endTicks));
  var selSpan = selEnd - selStart;

  var mode = range && range.mode ? range.mode : "clip";
  var seconds = range && isFinite(Number(range.seconds)) ? Number(range.seconds) : 0;
  var wanted = Math.round(seconds * AZ.TICKS_PER_SECOND);

  var minSpan = isFinite(Number(frameTicks)) && Number(frameTicks) > 0
    ? 2 * Number(frameTicks)
    : 1;

  // An unreadable playhead is a missing hint, not a failure: fall back to the
  // head of the selection rather than poisoning the math with NaN.
  var cti = isFinite(Number(playheadTicks)) ? Math.round(Number(playheadTicks)) : selStart;

  var startTicks, endTicks;
  if (mode === "clip" || wanted <= 0 || (mode === "centered" && wanted >= selSpan)) {
    // Asking for more time than the selection has is not an error - it just
    // means "all of it", which is what the user could see coming.
    startTicks = selStart;
    endTicks = selEnd;
  } else if (mode === "centered") {
    var half = cti - Math.round(wanted / 2);
    var lastCentered = selEnd - wanted;
    if (half > lastCentered) half = lastCentered;
    if (half < selStart) half = selStart;
    startTicks = half;
    endTicks = half + wanted;
  } else {
    // Playhead mode means "the zoom starts HERE", so a duration that overruns
    // the selection loses its tail rather than sliding the start backwards -
    // moving the start is the one change the user would actually see.
    var lastStart = wanted >= selSpan ? selEnd - minSpan : selEnd - wanted;
    if (lastStart < selStart) lastStart = selStart;
    startTicks = cti > lastStart ? lastStart : cti;
    if (startTicks < selStart) startTicks = selStart;
    endTicks = startTicks + wanted;
    if (endTicks > selEnd) endTicks = selEnd;
  }

  if (endTicks - startTicks < minSpan) {
    throw new Error(
      "That zoom would be too short to animate (under two frames). " +
      "Select a longer clip or raise the duration."
    );
  }
  return { startTicks: startTicks, endTicks: endTicks };
};

// --- sequence-facing helpers ------------------------------------------------

// Occupied tick ranges per video track, in track order.
AZ.trackRangesOf = function (seq) {
  var out = [];
  for (var t = 0; t < seq.videoTracks.numTracks; t++) {
    var track = seq.videoTracks[t];
    var ranges = [];
    for (var i = 0; i < track.clips.numItems; i++) {
      var clip = track.clips[i];
      ranges.push({ start: Number(clip.start.ticks), end: Number(clip.end.ticks) });
    }
    out.push(ranges);
  }
  return out;
};

// The highest video track holding one of the selected clips. TrackItems don't
// report their own track, so they're matched back by bounds + name; -1 when
// nothing matches (an empty selection, or a build that reshuffles items).
AZ.topSelectedTrackIndex = function (seq, clips) {
  var top = -1;
  for (var t = 0; t < seq.videoTracks.numTracks; t++) {
    var track = seq.videoTracks[t];
    for (var i = 0; i < track.clips.numItems; i++) {
      var onTrack = track.clips[i];
      for (var c = 0; c < clips.length; c++) {
        if (Number(onTrack.start.ticks) === Number(clips[c].start.ticks) &&
            Number(onTrack.end.ticks) === Number(clips[c].end.ticks) &&
            String(onTrack.name) === String(clips[c].name)) {
          if (t > top) top = t;
          break;
        }
      }
    }
  }
  return top;
};

// Adds one video track above index-1 via QE, verified by track count. Returns
// true only when the sequence really grew - a silent no-op here would send the
// zoom to whatever track happened to be at that index.
AZ.addVideoTrackAt = function (seq, atIndex) {
  var before = seq.videoTracks.numTracks;
  try {
    app.enableQE();
    var qeSeq = qe.project.getActiveSequence();
    if (!qeSeq || typeof qeSeq.addTracks !== "function") return false;
    qeSeq.addTracks(1, atIndex, 0, 0, 0, 0);
  } catch (e) {
    return false;
  }
  return app.project.activeSequence.videoTracks.numTracks > before;
};

// trackIndex "auto" -> lowest free track above the selection, adding one when
// the stack is full. A number -> that track, used as-is.
// Returns { index, created, auto }.
AZ.resolveTargetTrack = function (seq, trackIndex, clips, startTicks, endTicks) {
  if (trackIndex !== "auto") {
    var explicit = Number(trackIndex);
    if (!isFinite(explicit) || explicit < 0 || explicit >= seq.videoTracks.numTracks) {
      throw new Error("Track V" + (explicit + 1) + " not found in this sequence.");
    }
    return { index: explicit, created: false, auto: false };
  }

  var floor = AZ.topSelectedTrackIndex(seq, clips) + 1;
  var picked = AZ.chooseTrack(AZ.trackRangesOf(seq), floor, startTicks, endTicks);
  if (picked >= 0) return { index: picked, created: false, auto: true };

  // Every track above the footage is busy at this moment in time; the zoom
  // needs its own layer, so grow the stack rather than refusing the click.
  var newIndex = seq.videoTracks.numTracks;
  if (AZ.addVideoTrackAt(seq, newIndex)) {
    return { index: newIndex, created: true, auto: true };
  }
  throw new Error(
    "Every video track above the selection is occupied at that point, and " +
    "Premiere wouldn't add a new one. Add a video track and apply again."
  );
};
