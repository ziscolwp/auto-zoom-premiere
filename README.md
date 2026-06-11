# Auto Zoom — Premiere Pro panel

One-click preset zooms (in / out / static) on an auto-trimmed adjustment layer,
with a click-to-place zoom anchor. Premiere Pro 2025, macOS.

## Install (development)

1. Allow unsigned panels (once):

       defaults write com.adobe.CSXS.12 PlayerDebugMode 1

   If the panel doesn't appear after restart, also run:

       defaults write com.adobe.CSXS.11 PlayerDebugMode 1

2. Symlink the extension (once, from the repo root):

       ln -s "$(pwd)/AutoZoom" "$HOME/Library/Application Support/Adobe/CEP/extensions/AutoZoom"

3. Restart Premiere Pro → Window → Extensions → Auto Zoom.

## One-time project setup

The panel needs an adjustment layer item named `ZOOM-AL` in the project bin.
It tries to create one automatically; if your Premiere build doesn't allow
that, create it manually once: Project panel → File → New → Adjustment Layer →
rename the item to `ZOOM-AL`. Premiere sizes it to the active sequence.
Mixed-resolution projects: keep one ZOOM-AL per resolution (rename others).

## Use

1. Select one or more clips in the timeline (a run of cuts works — the zoom
   spans first start → last end).
2. In the panel: pick the target track, zoom type, and preset amount.
3. Optional: Grab frame, click where the zoom should land (or snap to Center /
   Upper third). The anchor stays locked until you change it.
4. Apply zoom.

## Tests

    npm test

Pure logic only (anchor math, preset store). Everything that talks to Premiere
is verified with the manual checklist in the design spec.
