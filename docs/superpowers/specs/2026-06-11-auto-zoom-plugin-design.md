# Auto Zoom — Premiere Pro CEP Panel — Design Spec

**Date:** 2026-06-11
**Status:** Approved
**Target:** Premiere Pro 2025 (v25.x), macOS

## Problem

Adding zooms in Premiere is repetitive: drop a saved adjustment layer, trim it to the
clip, open the Transform effect, move keyframes to match the new duration, and nudge
the anchor so the zoom lands on the subject's face instead of frame center. Every zoom
costs a minute of fiddly work that should take one click.

## Goals

1. One-click zoom: select clip(s), pick a preset, hit Apply.
2. Adjustment layer automatically spans the exact selection (single clip or a
   contiguous run of clips: first clip's start → last clip's end).
3. Three zoom types:
   - **Zoom in** — Scale keyframes 100 → preset, linear, spanning the full layer.
   - **Zoom out** — Scale keyframes preset → 100, linear, spanning the full layer.
   - **Static** — fixed Scale at preset value, no keyframes.
4. Editable scale presets (defaults: 110 / 120 / 135 / 150).
5. Zoom anchor picker: panel shows a grabbed frame with a rule-of-thirds overlay;
   click to place the target marker. Two snap buttons: **Center** and **Upper third**
   (horizontal center, top third line — the eye line). The anchor stays locked and is
   reused on every Apply until changed.
6. Manual target-track selection via a dropdown listing the sequence's video tracks.

## Non-goals (v1)

- Automatic face detection for the anchor.
- Motion blur / shutter settings on the Transform effect.
- Multiple zooms applied in one action.
- Keyboard shortcuts.
- Windows support (structure must not preclude it; only macOS is tested).

## Technology choice

**CEP 12 extension** (HTML/JS panel + ExtendScript host). Chosen over:

- **UXP** — Premiere's UXP API cannot apply effects or write keyframes yet. Dead end.
- **Plain .jsx script** — no panel UI, so no frame preview / anchor picker.

CEP is the only option that supports all required operations: reading the timeline
selection, inserting/trimming clips, applying the Transform effect with keyframes
(QE DOM), and exporting a frame as PNG for the anchor picker.

## Architecture

```
AutoZoom/                        ← CEP extension root
├── CSXS/
│   └── manifest.xml             ← extension manifest (CEP 12, PPRO 25.x)
├── panel/
│   ├── index.html               ← panel markup
│   ├── style.css                ← panel styling (dark, Premiere-like)
│   ├── main.js                  ← UI state, event wiring, evalScript bridge
│   ├── presets.js               ← preset model: load/save/add/remove (localStorage)
│   ├── anchor.js                ← frame preview, marker placement, snap logic
│   └── lib/CSInterface.js       ← Adobe CEP library (vendored)
├── host/
│   ├── index.jsx                ← entry; $.evalFile loads the modules below
│   ├── selection.jsx            ← read selected clips, compute span, list tracks
│   ├── adjustmentLayer.jsx      ← find/import AL project item, insert + trim
│   ├── transform.jsx            ← apply Transform (QE), anchor/position, keyframes
│   └── frameExport.jsx          ← export frame PNG at a given time to temp dir
```

Panel ↔ host communication: `CSInterface.evalScript("AZ.fn(jsonArgs)", callback)`.
Every host entry point takes one JSON string argument and returns a JSON string
`{ ok: true, data } | { ok: false, error }`. All host globals live under a single
`AZ` namespace object to avoid polluting ExtendScript global scope.

Each file stays under 400 lines (per code discipline rules).

## Workflow / data flow

1. **Selection read.** Polled continuously (800 ms, diff-gated so the UI only
   re-renders on actual change, and never while the track dropdown is open);
   a Refresh button remains as manual override. Each read calls
   `AZ.getSelectionInfo()` → returns selected clip count, span start/end (ticks and
   timecode), sequence frame size, and the video track list `[{index, name}]`.
   The track dropdown and the "N clips · span" status line update from this.
2. **Configuration.** User picks track, zoom type (in/out/static), and a preset chip.
   Presets are `{ id, label, scale }` stored in panel localStorage under
   `az.presets`; seeded with defaults on first run. An editor (add/remove) lives
   behind the settings icon.
3. **Anchor (optional).** "Grab frame" calls `AZ.exportFrame()`:
   - Always the single frame under the playhead — the editor parks the
     playhead on the moment they want to aim at.
   - Uses `Sequence.exportFramePNG` when the build has it; otherwise the QE
     DOM equivalent (`qeSequence.exportFramePNG(CTI timecode, path)` — PPro
     2025 lacks the vanilla method). Polls briefly for the written file.
   - Host exports PNG to `Folder.temp` and returns the file path; panel displays it
     `file://` with a rule-of-thirds overlay.
   - Click on the image sets the marker; Center / Upper third buttons snap it.
   - Anchor is stored normalized (`{ x: 0..1, y: 0..1 }`) in localStorage under
     `az.anchor` with `locked: true`. Default when never set: center (0.5, 0.5).
   - Upper-third snap = (0.5, 1/3).
4. **Apply.** Panel sends one call:
   `AZ.applyZoom({ trackIndex, type, scale, anchor, spanStart, spanEnd })`:
   1. Re-validate selection and span (fail if the timeline changed since read).
   2. Check the target track is empty for `[spanStart, spanEnd)`; error if occupied.
   3. Find AL project item: recursive search for ANY adjustment layer item,
      detected by `ProjectItem.isAdjustmentLayer()` (name heuristic fallback on
      builds without it). If absent, feature-detect `qe.project.newAdjustmentLayer`,
      call it, and RE-SEARCH the project (the created item can land in any bin).
      If still none, fail with one-time setup instructions: File → New →
      Adjustment Layer (no rename needed). Premiere sizes a new AL to the active
      sequence automatically. (Mixed-resolution projects: first AL found wins —
      documented limitation for v1.)
   4. `track.overwriteClip(alItem, spanStart)`, then set the new trackItem's
      `end` to `spanEnd` (trim to span).
   5. Apply **Transform** via QE DOM (`qe.project.getVideoEffectByName("Transform")`,
      `qeClip.addVideoEffect(...)`).
   6. Set Transform **Anchor Point** and **Position** both to
      `(anchor.x × seqWidth, anchor.y × seqHeight)` — with anchor == position the
      image scales around that exact screen point with no shift.
   7. Scale property:
      - zoom in: `setTimeVarying(true)`; key at layer start = 100, key at layer
        end = preset scale; linear interpolation.
      - zoom out: same, reversed values.
      - static: `setTimeVarying(false)`; value = preset scale.
   8. Return success summary; panel flashes confirmation.

## Zoom math

Transform effect, sequence-pixel coordinates. Target point
`P = (x·W, y·H)` from the normalized anchor. Setting both Anchor Point and Position
to `P` keeps the image unshifted at scale 100 and pivots all scaling about `P`.
Scale is the only animated property. Keyframes at exactly the trackItem's start and
end times; linear interpolation (Premiere's default for new keys).

## Error handling

All `AZ.*` entry points wrap their body in try/catch and return
`{ ok: false, error: "<human message>" }`. The panel shows errors in a dismissible
banner. Specific cases:

| Case | Behavior |
|---|---|
| No active sequence | "Open a sequence first." |
| Nothing selected | "Select at least one clip in the timeline." |
| Target track occupied in span | "Track V<n> already has a clip there — pick another track." (never overwrite) |
| AL missing and auto-create unavailable | "No adjustment layer found in the project. Create one once (File → New → Adjustment Layer), then Apply again." |
| Transform effect not found | "Transform effect unavailable in this Premiere install." |
| Frame export fails | Anchor picker shows placeholder; zoom still applies with the locked/default anchor. |

A failed Apply after the AL was inserted removes the inserted trackItem before
returning the error (no half-applied state).

## Installation (dev)

1. Enable unsigned panels:
   `defaults write com.adobe.CSXS.12 PlayerDebugMode 1`
2. Symlink the extension folder into
   `~/Library/Application Support/Adobe/CEP/extensions/AutoZoom`.
3. Restart Premiere → Window → Extensions → Auto Zoom.

## Testing

Manual checklist against a real project (no automated harness exists for CEP):

- [ ] Single clip: layer matches in/out exactly; keys at layer start/end.
- [ ] Multi-clip run: layer spans first start → last end.
- [ ] Zoom in 120: scale 100→120 linear; zoom out: 120→100; static: 120, no keys.
- [ ] Anchor: click placement, both snaps, persists across panel + Premiere restart.
- [ ] Zoom visually centers on the marked point (face test).
- [ ] 1080p and 4K sequences (separate ZOOM-AL per resolution).
- [ ] Occupied track → clean error, timeline untouched.
- [ ] No selection / no sequence → clean errors.
- [ ] Preset add/remove persists.

Pure logic that can be unit-tested without Premiere (span math, anchor normalization,
preset store) lives in plain JS modules and gets lightweight node-based tests.

## Open questions resolved during design

- Track choice: manual dropdown (user decision).
- Keyframe interpolation: linear (user decision).
- Multi-clip spans: supported (user decision).
- AL creation: bin item named `ZOOM-AL`; auto-created via QE where available,
  one-time manual creation otherwise (bundled .prproj rejected — binary format,
  can't be generated reliably).
