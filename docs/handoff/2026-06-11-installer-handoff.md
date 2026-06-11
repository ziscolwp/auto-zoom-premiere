# Handoff prompt: cross-platform installers for Auto Zoom

Copy everything below the line into a fresh Claude Code session started in
this project directory.

---

Build distributable installers for the Auto Zoom Premiere Pro plugin so I can
send it to friends who are editors, not programmers. It must support both
macOS and Windows.

**Context.** This repo (`/Users/ziscol/Ziscol Media Projects/Premiere Pro /Adding Zooms`
— note the space before the trailing slash in "Premiere Pro ") contains a
working, field-tested CEP 12 extension in `AutoZoom/` (panel HTML/JS +
ExtendScript host). v1 is merged on `main` and runs on my Premiere Pro 2025 on
macOS via a symlink into `~/Library/Application Support/Adobe/CEP/extensions/`
plus PlayerDebugMode. Read `README.md` and
`docs/superpowers/specs/2026-06-11-auto-zoom-plugin-design.md` before
starting. Host `.jsx` files are ExtendScript (ES3 — `var` only, no native
JSON); panel JS is modern Chromium JS. Keep my coding rules: files under 400
lines, conventional commits, work on a `feature/` branch.

**Step 1 — Windows compatibility audit (do this before any installer work).**
The code has only ever run on macOS. Audit and fix at minimum:
- `AutoZoom/panel/anchor.js` `showFrame()` builds `"file://" + encodeURI(path)`
  — on Windows the host returns `C:\Users\...\Temp\az_frame_*.png`, which
  needs backslash→slash conversion and a third slash (`file:///C:/...`) or the
  frame preview will silently fail.
- Path joins on `Folder.temp.fsName` and `cep.extensionPath()` in
  `panel/main.js` / `host/index.jsx` for backslash handling.
- Anything else macOS-specific you find. Don't refactor beyond compatibility.

**Step 2 — Build the distribution.** Preferred: a **self-signed ZXP** package
(use Adobe's ZXPSignCmd with a generated self-signed certificate) because
signed ZXPs install without PlayerDebugMode via standard tools (ExManCmd /
"ZXP/UXP Installer" by aescripts). Also produce a **plain fallback** for each
OS that needs no extra tools:
- macOS: an installer script (`Install Auto Zoom.command`, double-clickable)
  that copies `AutoZoom/` to
  `~/Library/Application Support/Adobe/CEP/extensions/AutoZoom` and runs
  `defaults write com.adobe.CSXS.11 PlayerDebugMode 1` and the same for
  `CSXS.12`. Per-user — no admin prompt needed.
- Windows: `Install Auto Zoom.bat` (or .ps1 with a .bat wrapper) that copies
  to `%APPDATA%\Adobe\CEP\extensions\AutoZoom` and sets registry string values
  `PlayerDebugMode=1` under `HKCU\Software\Adobe\CSXS.11` and `...\CSXS.12`.
  Per-user HKCU — no admin needed. Make it idempotent and loud on failure
  (pause so the window stays open with any error visible).

**Step 3 — Package and document.** A build script (`scripts/build-dist.sh`)
that produces a `dist/` folder:
- `AutoZoom-<version>-mac.zip` (extension + mac installer + INSTALL.md)
- `AutoZoom-<version>-win.zip` (extension + win installer + INSTALL.md)
- `AutoZoom-<version>.zxp` if signing succeeds
Version comes from `ExtensionBundleVersion` in `AutoZoom/CSXS/manifest.xml`
(bump it). `INSTALL.md` must be written for a non-technical editor: numbered
steps, where to find the panel afterwards (Window → Extensions → Auto Zoom),
the one-time adjustment-layer note from README.md, how to uninstall, and a
troubleshooting line for "panel doesn't appear" (the CSXS.11 fallback,
restart Premiere).

**Constraints and verification.** You can't run Premiere or Windows in this
session: verify installer scripts by inspection and dry-runs (e.g. run the mac
installer against a temp target dir via an env override; lint the .bat
mentally line by line — it will run on a machine where nobody can debug it).
I will test the macOS artifacts in Premiere myself and report back like I did
during v1 (screenshots of any error banner — host errors include file:line).
My friend tests Windows cold, so the Windows path must be the most defensive.
When everything is built, give me a short test checklist for me and a separate
one I can forward to my friend.
