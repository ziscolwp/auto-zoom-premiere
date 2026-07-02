# Zoom Curves — Easify-style Graph Easing for Auto Zoom

**Date:** 2026-07-02
**Status:** Approved

## Problem

Auto Zoom writes two linear keyframes on the Transform effect's Scale. Zooms
feel mechanical. Easify 2 Pro solves this for arbitrary clips with a bezier
graph editor, but it means switching tools — and its short zooms look choppy.

## Key research findings

1. **Premiere's scripting API cannot create true bezier keyframes.**
   `ComponentParam.setInterpolationTypeAtKey()` can flag a key as
   Bezier/Ease, but there is no API to position the bezier handles
   (influence/velocity). An arbitrary drawn curve is impossible with 2 keys.
2. **Easify's method (confirmed from its baked output):** sample the drawn
   curve once per frame and write per-frame keyframes with linear
   interpolation. At frame granularity this reproduces the curve exactly —
   video only updates once per frame, so this is already maximum temporal
   fidelity.
3. **Why Easify's short zooms look choppy, and our fixes:**
   - Keys placed from float seconds can land off frame boundaries, producing
     uneven stair-steps. Fix: compute key times from exact ticks using
     `sequence.timebase` (ticks per frame).
   - No motion blur: the Transform effect has its own Shutter Angle
     (scriptable). A short zoom moves a lot per frame; shutter angle ~180
     adds real motion blur. Easify does not set this.
   - Curves too steep for very short durations are inherently jumpy; user
     picks a gentler preset.

## Scope

- **Zoom-only.** Curves shape the Scale keyframes Auto Zoom itself writes.
  General "ease any selected clip's keyframes" (full Easify replacement) is
  out of scope for v1.
- **Curve model:** single cubic-bezier (CSS `cubic-bezier` semantics), with
  built-in presets and a 2-handle editor for creating custom presets. Full
  multi-point editors are out of scope.
- **Default = Linear**, which takes the existing 2-keyframe code path
  unchanged (the "nothing selected → normal keyframes" requirement).

## Design

### 1. Panel UI (`panel/index.html`, `panel/style.css`, `panel/main.js`)

New **"Zoom curve"** section between the zoom-amount presets and the anchor
picker:

- **Preset row:** small canvas thumbnails (~44×32) drawn from each preset's
  bezier params. Built-ins: Linear, Ease Out, Ease In-Out, Expo Out, Punch
  (fast in, long settle). Click to select; `.active` styling matches the
  zoom-amount buttons. Linear selected by default.
- **Editor:** an edit icon expands a ~180px canvas rendering the selected
  curve with two draggable handles (x clamped 0..1, y unclamped to allow
  overshoot). Below: "Save as preset" (auto-name "Custom N" if empty).
  Custom presets get a × delete affordance in the existing preset-editor
  mode. Built-ins are not deletable.
- **Motion blur toggle:** checkbox "Motion blur (shutter 180)", default ON,
  persisted in localStorage. Shutter angle value editable in the settings
  area alongside zoom presets.

### 2. Curve logic (new files, Node-testable pure functions)

- `panel/logic/bezierEase.js` — cubic-bezier solver (Newton iteration with
  bisection fallback, same algorithm as CSS easing) and
  `toLUT(x1, y1, x2, y2, n = 101)` returning eased progress samples 0→1.
- `panel/logic/curveStore.js` — mirrors `presetStore.js`: `defaults()`,
  `addPreset(list, name, params)`, `removePreset(list, id)`; persisted
  under localStorage key `az.curves`. Preset shape:
  `{ id, label, params: [x1, y1, x2, y2], builtin: bool }`.

### 3. Host (`host/transform.jsx`, `host/index.jsx`)

`applyZoom` args gain:

- `curveLUT`: array of eased progress values, or `null` for linear.
- `motionBlur`: `{ enabled: bool, shutterAngle: number }`.

`AZ.configureTransform` changes:

- `writeScale`: when `curveLUT` is null/absent, the current 2-key path runs
  untouched. Otherwise: frame duration in ticks from
  `app.project.activeSequence.timebase`; `N` = span frames; for each frame
  `n` in `0..N`, key time = `t0Ticks + n * frameTicks` (converted to seconds
  only at the `addKey`/`setValueAtKey` call), value =
  `start + (end − start) * lerp(curveLUT, n / N)`. One key per frame,
  linear interpolation.
- Motion blur: when enabled, find `"Use Composition's Shutter Angle"` and
  `"Shutter Angle"` properties on the Transform component; set `false` and
  the given angle. Missing properties throw loud errors including
  `AZ.propNames(comp)` (existing convention). Blur applies independently of
  the curve choice — with the default (Linear curve + blur ON) a new zoom's
  keyframes are identical to today's, but the rendered zoom gains motion
  blur. Turning the toggle off restores today's output exactly.
- Static zooms ignore the curve (single value, nothing to ease).

### 4. Errors, edge cases, testing

- Spans under 3 frames still bake (2–3 keys).
- No key-count cap for long spans (10s @ 30fps = ~300 keys; Easify ships
  this). Add a cap later only with evidence of slow applies.
- Baking runs inside `applyZoom`'s existing try/catch, so a failure still
  removes the adjustment layer — no half-applied state.
- Tests (Node, in `tests/`): `bezierEase` endpoint exactness, monotonic x,
  known CSS cubic-bezier reference values; `curveStore` add/remove/persist
  shapes. Host behavior verified via the usual field-test loop with a short
  retest checklist: short zoom in/out with a curve, long zoom, linear
  default unchanged, blur on/off, static zoom.

## Non-goals

- Easing keyframes on arbitrary clips/properties (possible later tab).
- Multi-point curves, separate per-axis curves.
- Importing Easify preset files.
