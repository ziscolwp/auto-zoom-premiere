# Auto Zoom — Premiere Pro panel

One-click preset zooms (in / out / static) on an auto-trimmed adjustment layer,
with a click-to-place zoom anchor. Premiere Pro 2025, macOS and Windows.

## Distribution

    ./scripts/build-dist.sh

produces `dist/` with three artifacts (version from
`ExtensionBundleVersion` in `AutoZoom/CSXS/manifest.xml`):

- `AutoZoom-<version>-mac.zip` — extension + double-clickable
  `Install Auto Zoom.command` + `INSTALL.md`. Send this to Mac editors.
- `AutoZoom-<version>-win.zip` — extension + `Install Auto Zoom.bat` +
  `INSTALL.md`. Send this to Windows editors.
- `AutoZoom-<version>.zxp` — self-signed ZXP for people who already use a
  ZXP installer (e.g. aescripts "ZXP/UXP Installer"). Optional; the zips
  are the recommended path — a 2024 Adobe issue can blank self-signed ZXP
  panels unless PlayerDebugMode is set, which the zip installers set anyway.

ZXP signing uses Adobe's `ZXPSignCmd` (auto-downloaded to `tools/` on first
build) with a throwaway self-signed certificate regenerated per build.

## Install (development)

1. Allow unsigned panels (once):

       defaults write com.adobe.CSXS.12 PlayerDebugMode 1

   If the panel doesn't appear after restart, also run:

       defaults write com.adobe.CSXS.11 PlayerDebugMode 1

2. Symlink the extension (once, from the repo root):

       ln -s "$(pwd)/AutoZoom" "$HOME/Library/Application Support/Adobe/CEP/extensions/AutoZoom"

3. Restart Premiere Pro → Window → Extensions → Auto Zoom.

## One-time project setup

The panel needs an adjustment layer item somewhere in the project — any name,
any bin. It tries to create one automatically; if your Premiere build doesn't
allow that, create it manually once (File → New → Adjustment Layer). Premiere
sizes it to the active sequence. Mixed-resolution projects: the first
adjustment layer found is used, so keep only one that matches your sequence.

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
