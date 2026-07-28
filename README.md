# Auto Zoom — Premiere Pro panel

One-click preset zooms (in / out / static) on an auto-trimmed adjustment layer,
with a click-to-place zoom anchor. Premiere Pro 2025, macOS and Windows.
No other software or dependencies required.

## Install

**[Download the latest release here](https://github.com/ziscolwp/auto-zoom-premiere/releases/latest)**
and grab the file for your system:

| You're on | Download | Then |
|---|---|---|
| macOS | `AutoZoom-<version>-mac.zip` | Unzip → right-click **Install Auto Zoom.command** → **Open** |
| Windows | `AutoZoom-<version>-win.zip` | Unzip → double-click **Install Auto Zoom.bat** |

When the installer says it's done, fully quit Premiere Pro and reopen it,
then go to **Window → Extensions → Auto Zoom**. Each zip includes an
`INSTALL.md` with step-by-step instructions (including the macOS
"unidentified developer" prompt) and an uninstaller.

There is also an `AutoZoom-<version>.zxp` in the release for people who
already use a ZXP installer (e.g. the aescripts ZXP/UXP Installer). The zips
are the recommended path — a 2024 Adobe issue can blank self-signed ZXP
panels unless PlayerDebugMode is set, which the zip installers handle for you.

## One-time project setup

The panel needs an adjustment layer item somewhere in the project — any name,
any bin. It tries to create one automatically; if your Premiere build doesn't
allow that, create it manually once (File → New → Adjustment Layer). Premiere
sizes it to the active sequence. Mixed-resolution projects: the first
adjustment layer found is used, so keep only one that matches your sequence.

## Use

1. Select one or more clips in the timeline (a run of cuts works — the zoom
   spans first start → last end).
2. Click a **style**. That's the whole loop: each style carries a direction,
   an amount, a curve, motion blur and a range, so one click applies the
   finished zoom. **Undo** removes the zoom you just applied.

Styles are colour-coded by direction — **green zooms in, red zooms out, grey
holds still** — so the tile you want is findable by colour without reading it.
Styles you save yourself pick up the colour of whichever direction they use.

**Track** defaults to **Auto**, which puts the adjustment layer on the lowest
free track above the selected footage — adding a video track if every track
above it is busy. Pick an explicit track only when you want to override that.

### Building your own styles

Open **Custom zoom** to set direction, amount, curve, range, blur and anchor by
hand, then either **Apply custom zoom** once or **Save as style** to put it in
the grid.

- **Zoom curve** — click a preset thumbnail, or open the pencil editor, drag
  the two handles and save your own. Non-linear curves are baked frame by
  frame, Easify-style; Linear keeps plain 2-key zooms.
- **Range** — *Whole clip* covers the selection (the original behaviour).
  *At playhead* starts the zoom at the playhead and runs for the duration you
  set; *Centered* centres that duration on the playhead. Both let you punch in
  at a moment without cutting the clip first, and never run past the selection.
- **Motion blur** (on by default) sets the Transform effect's shutter angle so
  fast, short zooms don't look choppy. Angle lives in the gear panel.
- **Zoom anchor** — Grab frame, click where the zoom should land (or snap to
  Center / Upper third). The anchor stays locked until you change it.

The gear button opens settings and puts the grid in edit mode, where each
style and amount chip gets a **×** to delete it.

## Troubleshooting

- **Panel doesn't appear under Window → Extensions:** quit Premiere fully and
  reopen it. Still missing? Run the installer once more — it sets a preference
  for both Premiere 2024 and 2025 — then restart Premiere again.
- **An error banner shows inside the panel:** take a screenshot and open an
  issue — the message includes the exact file and line.

---

## For developers

### Install from source

1. Allow unsigned panels (once):

       defaults write com.adobe.CSXS.12 PlayerDebugMode 1

   If the panel doesn't appear after restart, also run:

       defaults write com.adobe.CSXS.11 PlayerDebugMode 1

2. Symlink the extension (once, from the repo root):

       ln -s "$(pwd)/AutoZoom" "$HOME/Library/Application Support/Adobe/CEP/extensions/AutoZoom"

3. Restart Premiere Pro → Window → Extensions → Auto Zoom.

### Building the distribution

    ./scripts/build-dist.sh

produces `dist/` with three artifacts (version from
`ExtensionBundleVersion` in `AutoZoom/CSXS/manifest.xml`):

- `AutoZoom-<version>-mac.zip` — extension + double-clickable
  `Install Auto Zoom.command` + `INSTALL.md`.
- `AutoZoom-<version>-win.zip` — extension + `Install Auto Zoom.bat` +
  `INSTALL.md`.
- `AutoZoom-<version>.zxp` — self-signed ZXP, optional (see Install above).

ZXP signing uses Adobe's `ZXPSignCmd` (auto-downloaded to `tools/` on first
build) with a throwaway self-signed certificate regenerated per build.

### Tests

    npm test

Pure logic only (anchor math, preset store). Everything that talks to Premiere
is verified with the manual checklist in the design spec.
