#!/bin/bash
# Installs the Auto Zoom panel for Premiere Pro (current user only).
# Double-click this file to run it. No admin password needed.
#
# Test override: set AUTOZOOM_EXTENSIONS_DIR to install into another folder.
# In that mode the Adobe preference writes are skipped so dry runs touch
# nothing real.

set -u

fail() {
  echo ""
  echo "*** INSTALL FAILED: $1"
  echo "*** Send a screenshot of this whole window to whoever gave you the plugin."
  echo ""
  read -r -p "Press Return to close this window... "
  exit 1
}

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)" || fail "could not locate the folder containing this script"
SRC="$SCRIPT_DIR/AutoZoom"

EXT_DIR="${AUTOZOOM_EXTENSIONS_DIR:-$HOME/Library/Application Support/Adobe/CEP/extensions}"
DEST="$EXT_DIR/AutoZoom"

echo "Auto Zoom installer (macOS)"
echo "==========================="
echo ""

if [ ! -f "$SRC/CSXS/manifest.xml" ]; then
  fail "the AutoZoom folder is missing next to this script.
    Unzip the whole download first, then run the copy of this file
    that sits INSIDE the unzipped folder."
fi

mkdir -p "$EXT_DIR" || fail "could not create $EXT_DIR"

# Idempotent: clear any previous install (or a dev symlink) at the target.
if [ -L "$DEST" ]; then
  rm "$DEST" || fail "could not remove the existing symlink at $DEST"
elif [ -e "$DEST" ]; then
  rm -rf "$DEST" || fail "could not remove the previous install at $DEST"
fi

cp -R "$SRC" "$DEST" || fail "could not copy the extension to $DEST"

if [ ! -f "$DEST/CSXS/manifest.xml" ]; then
  fail "the copy finished but $DEST/CSXS/manifest.xml is missing"
fi

if [ -z "${AUTOZOOM_EXTENSIONS_DIR:-}" ]; then
  # Lets Premiere load panels that are not from the Adobe marketplace.
  # Per-user preference; both CSXS versions Premiere 2024/2025 may read.
  defaults write com.adobe.CSXS.11 PlayerDebugMode 1 \
    || fail "could not write the com.adobe.CSXS.11 preference"
  defaults write com.adobe.CSXS.12 PlayerDebugMode 1 \
    || fail "could not write the com.adobe.CSXS.12 preference"
else
  echo "(test mode: skipped the Adobe preference writes)"
fi

echo ""
echo "Done! Auto Zoom is installed."
echo ""
echo "Next steps:"
echo "  1. Quit Premiere Pro completely if it is open (Cmd+Q)."
echo "  2. Open Premiere Pro and any project."
echo "  3. Top menu: Window > Extensions > Auto Zoom."
echo ""
read -r -p "Press Return to close this window... "
exit 0
