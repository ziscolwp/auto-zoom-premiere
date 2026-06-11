// Requires index.jsx (AZ namespace) to be loaded first.

AZ.AL_NAME = "ZOOM-AL";

AZ.findItemByName = function (bin, name) {
  for (var i = 0; i < bin.children.numItems; i++) {
    var child = bin.children[i];
    if (child.name === name) return child;
    if (child.type === ProjectItemType.BIN) {
      var found = AZ.findItemByName(child, name);
      if (found) return found;
    }
  }
  return null;
};

// Strategy: existing ZOOM-AL item -> QE auto-create (when the build exposes
// it) -> error with one-time manual instructions.
AZ.getAdjustmentLayerItem = function () {
  var existing = AZ.findItemByName(app.project.rootItem, AZ.AL_NAME);
  if (existing) return existing;

  app.enableQE();
  if (typeof qe !== "undefined" && qe.project &&
      typeof qe.project.newAdjustmentLayer === "function") {
    try {
      var root = app.project.rootItem;
      var before = root.children.numItems;
      qe.project.newAdjustmentLayer();
      if (root.children.numItems > before) {
        var created = root.children[root.children.numItems - 1];
        created.name = AZ.AL_NAME;
        return created;
      }
    } catch (e) { /* fall through to manual instructions */ }
  }

  throw new Error(
    "One-time setup: File > New > Adjustment Layer, rename the new project " +
    "item to " + AZ.AL_NAME + ", then Apply again."
  );
};

// Inserts ZOOM-AL on videoTracks[trackIndex] covering [startTicks, endTicks).
// Refuses to overwrite existing clips. Returns the inserted trackItem.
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
    if (clip.projectItem && clip.projectItem.name === AZ.AL_NAME &&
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
      "Lengthen the ZOOM-AL item's default duration and retry."
    );
  }
  return inserted;
};

// Temporary smoke entry - removed in Task 10 when applyZoom lands.
AZ.api.debugInsertAL = function (args) {
  var info = AZ.api.getSelectionInfo();
  var clip = AZ.insertAdjustmentLayer(
    Number(args.trackIndex),
    Number(info.spanStartTicks),
    Number(info.spanEndTicks)
  );
  return { insertedStartTicks: clip.start.ticks, insertedEndTicks: clip.end.ticks };
};
