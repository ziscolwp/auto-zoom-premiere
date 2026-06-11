#!/bin/bash
# Removes the Auto Zoom panel for the current user. Double-click to run.
# Leaves the Adobe PlayerDebugMode preference alone (other panels may use it).

set -u

EXT_DIR="${AUTOZOOM_EXTENSIONS_DIR:-$HOME/Library/Application Support/Adobe/CEP/extensions}"
DEST="$EXT_DIR/AutoZoom"

echo "Auto Zoom uninstaller (macOS)"
echo "============================="
echo ""

if [ -L "$DEST" ]; then
  rm "$DEST" && echo "Removed $DEST (symlink)."
elif [ -e "$DEST" ]; then
  rm -rf "$DEST" && echo "Removed $DEST."
else
  echo "Auto Zoom was not installed (nothing at $DEST)."
fi

echo ""
echo "Restart Premiere Pro and the panel will be gone."
echo ""
read -r -p "Press Return to close this window... "
exit 0
