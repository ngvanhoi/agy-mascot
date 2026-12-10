#!/usr/bin/env bash
set -euo pipefail

SRC_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="$HOME/.gemini/config/plugins/agy-mascot"

if ! command -v node >/dev/null 2>&1; then
  echo "[agy-mascot] Node.js >= 22 is required." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "[agy-mascot] Node.js >= 22 is required (found v$(node -v))." >&2
  exit 1
fi

mkdir -p "$TARGET_DIR"
if [ "$SRC_DIR" != "$TARGET_DIR" ]; then
  for f in daemon.cjs dual-mascot-rig.js mascot-winter-decor.js mascot-ui.js mascot.css uninstall.sh install.sh package.json config.example.json LICENSE THIRD_PARTY_NOTICES.md README.md test.cjs; do
    if [ -f "$SRC_DIR/$f" ]; then
      cp "$SRC_DIR/$f" "$TARGET_DIR/$f"
    fi
  done
  if [ ! -f "$TARGET_DIR/config.json" ] && [ -f "$SRC_DIR/config.example.json" ]; then
    cp "$SRC_DIR/config.example.json" "$TARGET_DIR/config.json"
  fi
fi

chmod +x "$TARGET_DIR/daemon.cjs" "$TARGET_DIR/uninstall.sh" "$TARGET_DIR/install.sh"

# Patch Antigravity .desktop shortcut with --remote-debugging-port=0
DESKTOP_FILE="$HOME/.local/share/applications/antigravity.desktop"
if [ -f "$DESKTOP_FILE" ] && ! grep -q -- "--remote-debugging-port=0" "$DESKTOP_FILE"; then
  sed -i 's|^Exec=\(.*\) %U$|Exec=\1 --remote-debugging-port=0 %U|' "$DESKTOP_FILE"
  if ! grep -q -- "--remote-debugging-port=0" "$DESKTOP_FILE"; then
    sed -i 's|^Exec=\(.*\)$|Exec=\1 --remote-debugging-port=0|' "$DESKTOP_FILE"
  fi
fi

# Register autostart on Linux desktop login
mkdir -p "$HOME/.config/autostart"
cat > "$HOME/.config/autostart/agy-mascot.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=AGY Mascot
Comment=Standalone pixel mascot for Antigravity
Exec=/usr/bin/env node $TARGET_DIR/daemon.cjs --start
Hidden=false
NoDisplay=true
X-GNOME-Autostart-enabled=true
EOF

# Restart daemon cleanly
node "$TARGET_DIR/daemon.cjs" --remove >/dev/null 2>&1 || true
node "$TARGET_DIR/daemon.cjs" --start

echo "[agy-mascot] Installed to $TARGET_DIR."
echo "[agy-mascot] If Antigravity was already open without --remote-debugging-port=0, close and reopen it once."
