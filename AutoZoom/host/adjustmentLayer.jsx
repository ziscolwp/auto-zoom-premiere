// Requires index.jsx (AZ namespace) to be loaded first.

// An item counts as an adjustment layer by what it IS, not what it's named.
// ProjectItem.isAdjustmentLayer() exists on modern Premiere builds; older
// builds fall back to a name heuristic.
AZ.isAdjustmentLayerItem = function (item) {
  if (!item) return false;
  if (item.type === ProjectItemType.BIN || item.type === ProjectItemType.ROOT) return false;
  if (typeof item.isAdjustmentLayer === "function") {
    try {
      return item.isAdjustmentLayer();
    } catch (e) { /* fall through to name heuristic */ }
  }
  var n = String(item.name).toLowerCase();
  return n === "zoom-al" || n.indexOf("adjustment layer") !== -1;
};

AZ.findAdjustmentLayer = function (bin) {
  for (var i = 0; i < bin.children.numItems; i++) {
    var child = bin.children[i];
    if (child.type === ProjectItemType.BIN) {
      var found = AZ.findAdjustmentLayer(child);
      if (found) return found;
    } else if (AZ.isAdjustmentLayerItem(child)) {
      return child;
    }
  }
  return null;
};

// Strategy: any adjustment layer anywhere in the project -> QE auto-create
// (when the build exposes it) followed by a full RE-SEARCH (the created item
// can land in any bin, in any position) -> error with setup instructions.
AZ.getAdjustmentLayerItem = function () {
  var existing = AZ.findAdjustmentLayer(app.project.rootItem);
  if (existing) return existing;

  app.enableQE();
  if (typeof qe !== "undefined" && qe.project &&
      typeof qe.project.newAdjustmentLayer === "function") {
    try {
      qe.project.newAdjustmentLayer();
    } catch (e) { /* fall through to re-search / error */ }
    var created = AZ.findAdjustmentLayer(app.project.rootItem);
    if (created) return created;
  }

  throw new Error(
    "No adjustment layer found in the project. Create one once " +
    "(File > New > Adjustment Layer), then Apply again."
  );
};

// Current in/out marks of a project item in ticks, or null when the build
// doesn't expose them. Argument shapes vary across builds, so try both.
AZ.itemInOutTicks = function (item) {
  var readers = [
    function () { return { i: item.getInPoint(4), o: item.getOutPoint(4) }; },
    function () { return { i: item.getInPoint(), o: item.getOutPoint() }; }
  ];
  for (var n = 0; n < readers.length; n++) {
    try {
      var p = readers[n]();
      if (p.i && p.o && p.i.ticks !== undefined && p.o.ticks !== undefined) {
        return { inTicks: Number(p.i.ticks), outTicks: Number(p.o.ticks) };
      }
    } catch (e) { /* try next shape */ }
  }
  return null;
};

// Sets a project item's in/out marks, verifying the write landed. setInPoint
// accepts different time encodings depending on build - try Time object,
// ticks string, then seconds - and trust none of them without reading back.
AZ.trySetItemInOut = function (item, inTicks, outTicks) {
  var encoders = [
    function (t) { var tm = new Time(); tm.ticks = String(t); return tm; },
    function (t) { return String(t); },
    function (t) { return t / AZ.TICKS_PER_SECOND; }
  ];
  for (var n = 0; n < encoders.length; n++) {
    // Builds can reject an in point set past the current out point (and
    // vice versa), so each encoding gets both set orders before giving up.
    for (var swap = 0; swap < 2; swap++) {
      try {
        if (swap === 0) {
          item.setInPoint(encoders[n](inTicks), 4);
          item.setOutPoint(encoders[n](outTicks), 4);
        } else {
          item.setOutPoint(encoders[n](outTicks), 4);
          item.setInPoint(encoders[n](inTicks), 4);
        }
      } catch (e) { continue; }
      var now = AZ.itemInOutTicks(item);
      if (now &&
          Math.abs(now.inTicks - inTicks) < 2 &&
          Math.abs(now.outTicks - outTicks) < 2) {
        return true;
      }
    }
  }
  return false;
};

// True when the trackItem was cut from the given project item. nodeId is the
// stable identifier; name equality is the fallback for builds without it.
AZ.clipMatchesItem = function (clip, projectItem) {
  if (!clip.projectItem) return false;
  if (clip.projectItem.nodeId && projectItem.nodeId) {
    return clip.projectItem.nodeId === projectItem.nodeId;
  }
  return clip.projectItem.name === projectItem.name;
};

// Inserts the adjustment layer on videoTracks[trackIndex] covering
// [startTicks, endTicks). Refuses to overwrite existing clips. Returns the
// inserted trackItem.
AZ.insertAdjustmentLayer = function (trackIndex, startTicks, endTicks) {
  AZ.insertWarning = null; // per-call; a stale one must not leak forward
  var seq = app.project.activeSequence;
  var track = seq.videoTracks[trackIndex];
  if (!track) throw new Error("Track V" + (trackIndex + 1) + " not found.");

  for (var i = 0; i < track.clips.numItems; i++) {
    var existing = track.clips[i];
    if (Number(existing.start.ticks) < endTicks &&
        Number(existing.end.ticks) > startTicks) {
      throw new Error(
        "Track V" + (trackIndex + 1) +
        " already has a clip in that range - pick another track."
      );
    }
  }

  var alItem = AZ.getAdjustmentLayerItem();

  // overwriteClip inserts the item at its FULL marked duration (default
  // ~30s), and we only trim afterwards - anything else on the track inside
  // that window would be silently overwritten. Pre-trim the bin item to the
  // exact span to close that hole; original marks are restored after insert.
  var spanTicks = endTicks - startTicks;
  var origMarks = AZ.itemInOutTicks(alItem);
  var trimmed = origMarks !== null && AZ.trySetItemInOut(alItem, 0, spanTicks);
  if (origMarks !== null && !trimmed) {
    // Trim attempts may have half-applied. The occupancy window below is
    // only trustworthy once the marks verifiably match the original again -
    // inserting with unknown marks is exactly the overwrite this guards.
    var current = AZ.itemInOutTicks(alItem);
    var marksIntact = current !== null &&
      Math.abs(current.inTicks - origMarks.inTicks) < 2 &&
      Math.abs(current.outTicks - origMarks.outTicks) < 2;
    if (!marksIntact) {
      marksIntact = AZ.trySetItemInOut(alItem, origMarks.inTicks, origMarks.outTicks);
    }
    if (!marksIntact) {
      throw new Error(
        "The adjustment layer item's in/out marks are in an unknown state " +
        "after a failed trim. Reset them in the project bin and apply again."
      );
    }
  }
  if (!trimmed && origMarks !== null) {
    // Untrimmed insert covers the item's full marked duration - refuse
    // loudly instead of overwriting whatever sits in that window.
    var insertEndTicks =
      startTicks + Math.max(origMarks.outTicks - origMarks.inTicks, spanTicks);
    for (var m = 0; m < track.clips.numItems; m++) {
      var later = track.clips[m];
      if (Number(later.start.ticks) < insertEndTicks &&
          Number(later.end.ticks) > endTicks) {
        throw new Error(
          "Track V" + (trackIndex + 1) + " has a clip within " +
          Math.round((insertEndTicks - startTicks) / AZ.TICKS_PER_SECOND) +
          "s of the selection, and inserting the adjustment layer would " +
          "overwrite it. Pick another track or clear that space."
        );
      }
    }
  }

  try {
    track.overwriteClip(alItem, startTicks / AZ.TICKS_PER_SECOND);
  } finally {
    // A failed restore after a successful insert is non-fatal (the zoom is
    // fine, only the bin item's default marks are off) but must not stay
    // invisible - applyZoom forwards this to the panel.
    if (trimmed && !AZ.trySetItemInOut(alItem, origMarks.inTicks, origMarks.outTicks)) {
      AZ.insertWarning =
        "Note: couldn't restore the adjustment layer item's default " +
        "duration in the project bin.";
    }
  }

  var halfFrame = AZ.TICKS_PER_SECOND / 120;
  var inserted = null;
  for (var j = 0; j < track.clips.numItems; j++) {
    var clip = track.clips[j];
    if (AZ.clipMatchesItem(clip, alItem) &&
        Math.abs(Number(clip.start.ticks) - startTicks) < halfFrame) {
      inserted = clip;
      break;
    }
  }
  if (!inserted) throw new Error("Could not locate the inserted adjustment layer.");

  var endTime = new Time();
  endTime.ticks = String(endTicks);
  inserted.end = endTime;

  if (Math.abs(Number(inserted.end.ticks) - endTicks) > halfFrame) {
    inserted.remove(false, false);
    throw new Error(
      "Could not trim the adjustment layer to the selection. " +
      "Lengthen the adjustment layer item's default duration and retry."
    );
  }
  return inserted;
};
