# AGY Mascot

Ultra-lightweight, standalone pixel mascot mini-plugin for **Google Antigravity** (Linux, Node.js >= 22, zero external npm dependencies).

- **100% native Antigravity UI**: Zero theme overrides, zero dock buttons, zero layout reflow during streaming (`MutationObserver` fast-path).
- **4 pixel companions + minis**: Crab (`clawd`), Cat (`cat`), Dragon (`dragon`), Whale (`whale`), and 3 mini crabs — draggable, stackable, and sleep automatically when idle.
- **Winter outfits for all 4 main pets**: Pixel-aligned Santa hat & red-gold scarf toggleable anytime via `config.json`.
- **Event-driven background daemon**: Watches `config.json` & `DevToolsActivePort` with automatic recovery after window reloads (`Ctrl+R`) and bounded log size (`<= 32 KB`).

---

## Install (Linux)

Requires **Node.js >= 22**. Run in your system terminal (outside Antigravity):

```bash
git clone https://github.com/ngvanhoi/agy-mascot.git
cd agy-mascot
./install.sh
```

Then close and reopen Antigravity once so it launches with `--remote-debugging-port=0`.

## Configuration

Edit `~/.gemini/config/plugins/agy-mascot/config.json` (changes apply live automatically without restarting Antigravity):

```json
{
  "mascot": "quad-minis",
  "winter": true
}
```

- `"mascot"`: `"crab"` | `"minis"` | `"quad"` | `"quad-minis"` | `"off"`
- `"winter"`: `true` | `false`

## Test

```bash
npm test
```

## Uninstall

```bash
~/.gemini/config/plugins/agy-mascot/uninstall.sh
```

Removes live DOM/styles, stops the background daemon, deletes the autostart entry, restores `antigravity.desktop`, and removes the plugin directory.

---

## Attribution & License

> Built upon [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) by [@RMvdesi](https://github.com/RMvdesi), licensed under [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html). Upstream component notices are preserved in `THIRD_PARTY_NOTICES.md`.

### Modifications from upstream (2026-12-10)
- Extracted only the pixel mascot engine (`dual-mascot-rig.js`, `mascot-winter-decor.js`) and minimal mascot-only CSS (`mascot.css`, 17 lines) into a standalone zero-dependency daemon (`daemon.cjs`).
- Extended `mascot-winter-decor.js` and `dual-mascot-rig.js` so all 4 main companions (`clawd`, `cat`, `dragon`, `whale`) support the winter Santa hat and scarf with per-species pixel alignment.
- Added automated unit and corner-case tests (`test.cjs`) and Linux install/uninstall scripts (`install.sh`, `uninstall.sh`).
