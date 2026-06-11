#!/bin/bash
# Builds the Auto Zoom distribution into dist/:
#   AutoZoom-<version>-mac.zip   extension + mac installer + INSTALL.md
#   AutoZoom-<version>-win.zip   extension + win installer + INSTALL.md
#   AutoZoom-<version>.zxp       self-signed ZXP (skipped if no ZXPSignCmd)
#
# Version is read from ExtensionBundleVersion in AutoZoom/CSXS/manifest.xml.
# Run from anywhere: ./scripts/build-dist.sh

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST="$ROOT/AutoZoom/CSXS/manifest.xml"
BUILD="$ROOT/build"
DIST="$ROOT/dist"

VERSION="$(sed -n 's/.*ExtensionBundleVersion="\([^"]*\)".*/\1/p' "$MANIFEST" | head -1)"
if [ -z "$VERSION" ]; then
  echo "ERROR: could not read ExtensionBundleVersion from $MANIFEST" >&2
  exit 1
fi
echo "Building Auto Zoom $VERSION"

rm -rf "$BUILD" "$DIST"
mkdir -p "$BUILD" "$DIST"

# --- stage the extension without dev-only files -----------------------------
STAGE_EXT="$BUILD/AutoZoom"
rsync -a --exclude '.debug' --exclude '.DS_Store' "$ROOT/AutoZoom/" "$STAGE_EXT/"

# --- macOS zip ---------------------------------------------------------------
MAC="$BUILD/mac/Auto Zoom"
mkdir -p "$MAC"
cp -R "$STAGE_EXT" "$MAC/AutoZoom"
cp "$ROOT/installers/mac/Install Auto Zoom.command" \
   "$ROOT/installers/mac/Uninstall Auto Zoom.command" \
   "$ROOT/installers/mac/INSTALL.md" "$MAC/"
chmod +x "$MAC/Install Auto Zoom.command" "$MAC/Uninstall Auto Zoom.command"
(cd "$BUILD/mac" && zip -qr "$DIST/AutoZoom-$VERSION-mac.zip" "Auto Zoom")
echo "  dist/AutoZoom-$VERSION-mac.zip"

# --- Windows zip -------------------------------------------------------------
WIN="$BUILD/win/Auto Zoom"
mkdir -p "$WIN"
cp -R "$STAGE_EXT" "$WIN/AutoZoom"
cp "$ROOT/installers/win/Install Auto Zoom.bat" \
   "$ROOT/installers/win/Uninstall Auto Zoom.bat" \
   "$ROOT/installers/win/INSTALL.md" "$WIN/"
(cd "$BUILD/win" && zip -qr "$DIST/AutoZoom-$VERSION-win.zip" "Auto Zoom")
echo "  dist/AutoZoom-$VERSION-win.zip"

# --- self-signed ZXP (best effort) -------------------------------------------
# Resolution order: $ZXPSIGNCMD -> PATH -> tools/ZXPSignCmd -> download.
ZXP_TOOL="${ZXPSIGNCMD:-}"
if [ -z "$ZXP_TOOL" ] && command -v ZXPSignCmd >/dev/null 2>&1; then
  ZXP_TOOL="$(command -v ZXPSignCmd)"
fi
if [ -z "$ZXP_TOOL" ] && [ -x "$ROOT/tools/ZXPSignCmd" ]; then
  ZXP_TOOL="$ROOT/tools/ZXPSignCmd"
fi
if [ -z "$ZXP_TOOL" ]; then
  echo "  ZXPSignCmd not found - downloading Adobe's 4.1.3 build..."
  mkdir -p "$ROOT/tools"
  if curl -fsSL -o "$ROOT/tools/ZXPSignCmd" \
      "https://raw.githubusercontent.com/Adobe-CEP/CEP-Resources/master/ZXPSignCMD/4.1.3/macOS/ZXPSignCmd"; then
    chmod +x "$ROOT/tools/ZXPSignCmd"
    ZXP_TOOL="$ROOT/tools/ZXPSignCmd"
  fi
fi

if [ -z "$ZXP_TOOL" ]; then
  echo "  WARNING: no ZXPSignCmd available - skipping the .zxp." >&2
  echo "  The mac/win zips above are complete on their own." >&2
else
  # Throwaway self-signed certificate, regenerated on every build. The
  # password protects nothing real; override with AUTOZOOM_CERT_PASSWORD.
  CERT="$BUILD/selfsign.p12"
  PASS="${AUTOZOOM_CERT_PASSWORD:-autozoom-selfsign}"
  ZXP_OUT="$DIST/AutoZoom-$VERSION.zxp"
  "$ZXP_TOOL" -selfSignedCert US NY "Ziscol Media" "Ziscol Media" "$PASS" "$CERT" >/dev/null

  # Timestamping needs the network; an untimestamped signature still installs.
  if ! "$ZXP_TOOL" -sign "$STAGE_EXT" "$ZXP_OUT" "$CERT" "$PASS" \
      -tsa "http://timestamp.digicert.com" >/dev/null 2>&1; then
    echo "  (timestamp server unreachable - signing without a timestamp)"
    "$ZXP_TOOL" -sign "$STAGE_EXT" "$ZXP_OUT" "$CERT" "$PASS" >/dev/null
  fi
  "$ZXP_TOOL" -verify "$ZXP_OUT" >/dev/null
  echo "  dist/AutoZoom-$VERSION.zxp (self-signed, verified)"
fi

echo "Done."
ls -lh "$DIST" | tail -n +2 | awk '{printf "  %8s  %s %s %s\n", $5, $9, $10, $11}'
