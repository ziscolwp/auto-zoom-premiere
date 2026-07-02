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

// Linear interpolation into a 0..1 progress lookup table. The LUT is built
// panel-side from the bezier curve; the host only ever lerps it.
AZ.lutAt = function (lut, t) {
  if (t <= 0) return lut[0];
  if (t >= 1) return lut[lut.length - 1];
  var pos = t * (lut.length - 1);
  var i = Math.floor(pos);
  var frac = pos - i;
  return lut[i] + (lut[i + 1] - lut[i]) * frac;
};

// Premiere display names can use typographic punctuation - the apostrophe
// in "Use Composition's Shutter Angle" is U+2019 on PPro 2025, so ASCII
// string equality misses it even though the name "looks" identical.
// Normalized lookup strips everything but letters and digits.
AZ.normalizeName = function (s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
};

AZ.findPropertyNormalized = function (component, displayName) {
  var want = AZ.normalizeName(displayName);
  for (var i = 0; i < component.properties.numItems; i++) {
    if (AZ.normalizeName(component.properties[i].displayName) === want) {
      return component.properties[i];
    }
  }
  return null;
};

// The Transform effect has its own motion blur: a "use composition shutter"
// checkbox (which must be OFF for the local angle to apply) plus a local
// Shutter Angle.
AZ.applyMotionBlur = function (comp, shutterAngle) {
  var useComp = AZ.findPropertyNormalized(comp, "Use Composition's Shutter Angle");
  var angle = AZ.findPropertyNormalized(comp, "Shutter Angle");
  if (!useComp || !angle) {
    throw new Error(
      "Transform is missing shutter properties. Properties found: " +
      AZ.propNames(comp)
    );
  }
  useComp.setValue(false, true);
  angle.setValue(shutterAngle, true);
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
//         seqWidth, seqHeight,
//         curveLUT: [0..1 progress samples] | null (null = linear 2-key),
//         motionBlur: { enabled, shutterAngle } | null }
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

  var durationTicks = Number(clip.end.ticks) - Number(clip.start.ticks);
  var durationSeconds = durationTicks / AZ.TICKS_PER_SECOND;
  var t0Ticks = AZ.KEYS_USE_CLIP_TIME
    ? Number(clip.inPoint.ticks)
    : Number(clip.start.ticks);
  var t0 = t0Ticks / AZ.TICKS_PER_SECOND;
  var t1 = t0 + durationSeconds;

  function writeScale(prop) {
    if (opts.type === "static") {
      prop.setValue(opts.scale, true);
      return;
    }
    var startValue = opts.type === "in" ? 100 : opts.scale;
    var endValue = opts.type === "in" ? opts.scale : 100;
    prop.setTimeVarying(true);

    var lut = opts.curveLUT;
    if (!lut || lut.length < 2) {
      // Linear: the original two-key path, byte-identical to before.
      prop.addKey(t0);
      prop.setValueAtKey(t0, startValue, true);
      prop.addKey(t1);
      prop.setValueAtKey(t1, endValue, true);
      return;
    }

    // Baked curve: one key per frame at tick-exact boundaries. Sequence
    // timebase is ticks-per-frame; float-seconds math is only done at the
    // API boundary so keys can't drift off frames.
    var frameTicks = Number(app.project.activeSequence.timebase);
    if (!frameTicks || frameTicks <= 0) {
      throw new Error("Sequence timebase unavailable - cannot bake curve keys.");
    }
    var frames = Math.round(durationTicks / frameTicks);
    if (frames < 1) frames = 1;
    for (var n = 0; n <= frames; n++) {
      var keyTicks = t0Ticks + n * frameTicks;
      if (keyTicks > t0Ticks + durationTicks) keyTicks = t0Ticks + durationTicks;
      var keySecs = keyTicks / AZ.TICKS_PER_SECOND;
      var eased = AZ.lutAt(lut, n / frames);
      var value = startValue + (endValue - startValue) * eased;
      prop.addKey(keySecs);
      prop.setValueAtKey(keySecs, value, true);
    }
  }

  writeScale(scaleProp);
  // Width scale missing while Uniform Scale is on is normal; missing while
  // off would zoom one axis only, but proceeding keeps the failure visible
  // and diagnosable rather than blocking builds that hide the property.
  if (!uniformOk && scaleWidthProp) writeScale(scaleWidthProp);

  // Motion blur is what keeps short zooms from reading as frame jumps.
  // Static zooms have no motion, so blur is skipped there.
  if (opts.motionBlur && opts.motionBlur.enabled && opts.type !== "static") {
    AZ.applyMotionBlur(comp, Number(opts.motionBlur.shutterAngle) || 180);
  }
};
