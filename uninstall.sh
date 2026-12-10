#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
node "$DIR/daemon.cjs" --remove || true

# Remove autostart entry if present
rm -f "$HOME/.config/autostart/agy-mascot.desktop"

# Restore antigravity.desktop shortcut (remove --remote-debugging-port=0)
DESKTOP_FILE="$HOME/.local/share/applications/antigravity.desktop"
if [ -f "$DESKTOP_FILE" ]; then
  sed -i 's/ --remote-debugging-port=0//g' "$DESKTOP_FILE"
fi

rm -rf "$DIR"
echo "Uninstalled agy-mascot cleanly."
