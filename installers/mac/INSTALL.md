# Auto Zoom for Premiere Pro — Mac install

Auto Zoom adds one-click zoom in / zoom out / static zoom to Premiere Pro,
on an adjustment layer that is trimmed to your selected clips automatically.

## Install (about 1 minute)

1. Unzip the download if your Mac hasn't already (double-click the .zip).
   You should see a folder containing **AutoZoom**, **Install Auto
   Zoom.command**, and this file.
2. **Right-click** (or Control-click) **Install Auto Zoom.command** and
   choose **Open**.
   - The first time, macOS shows a warning because the installer isn't from
     the App Store. Click **Open** (or **Open Anyway**). If there is no Open
     button: System Settings → Privacy & Security → scroll down → **Open
     Anyway**, then run it again.
3. A Terminal window opens and prints what it's doing. When it says
   **"Done! Auto Zoom is installed."**, press Return to close it.
4. Quit Premiere Pro completely (Cmd+Q) if it was open, then start it again.
5. Open any project, then in the top menu choose
   **Window → Extensions → Auto Zoom**. The panel appears — drag it anywhere
   you like.

## One-time project setup

The panel needs an adjustment layer item somewhere in your project — any
name, any bin. It tries to create one automatically; if your Premiere build
doesn't allow that, create it manually once (**File → New → Adjustment
Layer**) and Apply again. Mixed-resolution projects: the first adjustment
layer found is used, so keep only one that matches your sequence.

## Using it

1. Select one or more clips in the timeline.
2. In the panel: pick the target track, zoom type, and amount.
3. Optional: **Grab frame**, then click where the zoom should land (or use
   Center / Upper third). The anchor stays until you change it.
4. **Apply zoom.**

## Uninstall

Right-click **Uninstall Auto Zoom.command** → **Open**. Or delete this
folder yourself: `~/Library/Application Support/Adobe/CEP/extensions/AutoZoom`
(in Finder: Go → Go to Folder…, paste the path). Restart Premiere.

## Troubleshooting

- **Panel doesn't appear under Window → Extensions:** quit Premiere fully
  (Cmd+Q, not just the window) and reopen it. Still missing? Run the
  installer once more — it sets a preference for both Premiere 2024 and
  2025 (CSXS.11 and CSXS.12) — then restart Premiere again.
- **An error banner shows inside the panel:** take a screenshot and send it
  to whoever gave you the plugin — the message includes the exact file and
  line to fix.
