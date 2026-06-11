// Requires index.jsx (AZ namespace) to be loaded first.

// Calibration flags for undocumented API behavior - verified in manual
// testing (plan Task 12). Flip only if zooms land wrong:
//   POINTS_NORMALIZED  false -> point params take pixels, not 0..1
//   KEYS_USE_CLIP_TIME false -> keyframe times are sequence-relative
AZ.POINTS_NORMALIZED = true;
AZ.KEYS_USE_CLIP_TIME = true;

AZ.findComponent = function (clip, displayName) {
  for (var i = 0; i < clip.components.numItems; i++) {
    if (clip.components[i].displayName === displayName) return clip.components[i];
  }
  return null;
};

AZ.findProperty = function (component, displayName) {
  for (var i = 0; i < component.properties.numItems; i++) {
    if (component.properties[i].displayName === displayName) return component.properties[i];
  }
  return null;
};

// Property display names differ between builds (e.g. "Scale" vs
// "Scale Height"). Try candidates in order.
AZ.findPropertyAny = function (component, names) {
  for (var i = 0; i < names.length; i++) {
    var p = AZ.findProperty(component, names[i]);
    if (p) return p;
  }
  return null;
};

// Diagnostic helper: the property names a component actually exposes, so
// missing-property errors are actionable in user reports.
AZ.propNames = function (component) {
  var names = [];
  for (var i = 0; i < component.properties.numItems; i++) {
    names.push(component.properties[i].displayName);
  }
  return names.join(", ");
};

// Applies the Transform effect via QE to the trackItem at startTicks on
// videoTracks[trackIndex]. QE is only used for addVideoEffect - everything
// else uses the vanilla DOM. The target is matched by start time, never by
// name: the occupancy check before insert guarantees the only item starting
// inside the span is our adjustment layer.
AZ.addTransformEffect = function (trackIndex, startTicks) {
  app.enableQE();
  var qeSeq = qe.project.getActiveSequence();
  var qeTrack = qeSeq.getVideoTrackAt(trackIndex);
  var startSecs = startTicks / AZ.TICKS_PER_SECOND;

  var target = null;
  for (var i = 0; i < qeTrack.numItems; i++) {
    var item = qeTrack.getItemAt(i);
    if (!item || !item.start) continue;
    if (item.type === "Empty" || item.name === "") continue;
    if (Math.abs(item.start.secs - startSecs) < 0.02) {
      target = item;
      break;
    }
  }
  if (!target) throw new Error("Could not find the adjustment layer to apply Transform.");

  var effect = qe.project.getVideoEffectByName("Transform");
  if (!effect) throw new Error("Transform effect unavailable in this Premiere install.");
  target.addVideoEffect(effect);
};

// opts: { type: "in"|"out"|"static", scale, anchorX, anchorY,
//         seqWidth, seqHeight }
// clip: the vanilla-DOM trackItem (re-fetched AFTER addTransformEffect so
//       its components list includes Transform).
AZ.configureTransform = function (clip, opts) {
  var comp = AZ.findComponent(clip, "Transform");
  if (!comp) throw new Error("Transform effect not found on the adjustment layer.");

  var point = AZ.POINTS_NORMALIZED
    ? [opts.anchorX, opts.anchorY]
    : [opts.anchorX * opts.seqWidth, opts.anchorY * opts.seqHeight];

  // Missing properties are hard errors, never silent skips - a zoom without
  // its anchor or scale is exactly the "applied but nothing happened" bug.
  var anchorProp = AZ.findPropertyAny(comp, ["Anchor Point"]);
  var positionProp = AZ.findPropertyAny(comp, ["Position"]);
  if (!anchorProp || !positionProp) {
    throw new Error(
      "Transform is missing Anchor Point/Position. Properties found: " +
      AZ.propNames(comp)
    );
  }
  anchorProp.setValue(point, true);
  positionProp.setValue(point, true);

  // Prefer the Uniform Scale checkbox; if the build won't set it, keyframe
  // the height and width scales identically instead.
  var uniformOk = false;
  var uniformProp = AZ.findPropertyAny(comp, ["Uniform Scale"]);
  if (uniformProp) {
    try {
      uniformProp.setValue(true, true);
      uniformOk = !!uniformProp.getValue();
    } catch (e) { uniformOk = false; }
  }

  var scaleProp = AZ.findPropertyAny(comp, ["Scale", "Scale Height"]);
  if (!scaleProp) {
    throw new Error(
      "Transform is missing a Scale property. Properties found: " +
      AZ.propNames(comp)
    );
  }
  var scaleWidthProp = AZ.findPropertyAny(comp, ["Scale Width"]);

  var durationSeconds =
    (Number(clip.end.ticks) - Number(clip.start.ticks)) / AZ.TICKS_PER_SECOND;
  var t0 = AZ.KEYS_USE_CLIP_TIME ? clip.inPoint.seconds : clip.start.seconds;
  var t1 = t0 + durationSeconds;

  function writeScale(prop) {
    if (opts.type === "static") {
      prop.setValue(opts.scale, true);
      return;
    }
    var startValue = opts.type === "in" ? 100 : opts.scale;
    var endValue = opts.type === "in" ? opts.scale : 100;
    prop.setTimeVarying(true);
    prop.addKey(t0);
    prop.setValueAtKey(t0, startValue, true);
    prop.addKey(t1);
    prop.setValueAtKey(t1, endValue, true);
  }

  writeScale(scaleProp);
  // Width scale missing while Uniform Scale is on is normal; missing while
  // off would zoom one axis only, but proceeding keeps the failure visible
  // and diagnosable rather than blocking builds that hide the property.
  if (!uniformOk && scaleWidthProp) writeScale(scaleWidthProp);
};
