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
  track.overwriteClip(alItem, startTicks / AZ.TICKS_PER_SECOND);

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
