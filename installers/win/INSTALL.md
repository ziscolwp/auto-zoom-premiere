# Auto Zoom for Premiere Pro — Windows install

Auto Zoom adds one-click zoom in / zoom out / static zoom to Premiere Pro,
on an adjustment layer that is trimmed to your selected clips automatically.

## Install (about 1 minute)

1. **Extract the zip first — this matters.** Right-click the downloaded
   .zip → **Extract All…** → **Extract**. (Double-clicking the zip only
   *peeks* inside it; the installer won't work from there.)
2. Open the extracted folder. You should see **AutoZoom**, **Install Auto
   Zoom.bat**, and this file.
3. Double-click **Install Auto Zoom.bat**.
   - If a blue "Windows protected your PC" box appears, click
     **More info**, then **Run anyway**. (It appears because the installer
     isn't from a big software company — it only copies files into your own
     user folder.)
4. A black window opens and prints what it's doing. When it says
   **"Done! Auto Zoom is installed."**, press any key to close it.
   If it says **INSTALL FAILED**, take a photo of the window and send it
   to whoever gave you the plugin.
5. Close Premiere Pro completely if it was open, then start it again.
6. Open any project, then in the top menu choose
   **Window → Extensions → Auto Zoom**. The panel appears — drag it
   anywhere you like.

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

Double-click **Uninstall Auto Zoom.bat**. Or delete this folder yourself:
press **Win+R**, paste `%APPDATA%\Adobe\CEP\extensions`, press Enter, and
delete the **AutoZoom** folder. Restart Premiere.

## Troubleshooting

- **Panel doesn't appear under Window → Extensions:** close Premiere
  completely (check it's gone from the taskbar) and reopen it. Still
  missing? Run the installer once more — it sets a value for both Premiere
  2024 and 2025 (CSXS.11 and CSXS.12) — then restart Premiere again.
- **An error banner shows inside the panel:** take a screenshot and send it
  to whoever gave you the plugin — the message includes the exact file and
  line to fix.
