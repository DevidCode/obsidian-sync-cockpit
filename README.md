# Sync Cockpit

**Sync Cockpit** is an aviation-inspired **Dark Cockpit** companion for **Obsidian Sync**, `obsidian-headless`, iCloud, Syncthing, and Git vaults (desktop & mobile, English & French).

Silent sync failures happen all the time: an illegal character in a filename on macOS silently skipped on Windows, a 6 MB mobile screenshot quietly exceeding Obsidian Sync Standard's 5 MB file limit, a phone that stopped syncing days ago, or a fresh device overwriting your `.obsidian` settings. **Sync Cockpit** stays quiet when everything is nominal and lights up only when something needs your attention.

---

## Video Demo (English & Français)

| English Demo (1 min 45) | Démo Française (1 min 31) |
| :---: | :---: |
| [![Watch Sync Cockpit Demo (EN)](https://img.youtube.com/vi/Bw2YsUEbl74/maxresdefault.jpg)](https://youtu.be/Bw2YsUEbl74) | [![Voir la démo Sync Cockpit (FR)](https://img.youtube.com/vi/ceXxBahay9I/maxresdefault.jpg)](https://youtu.be/ceXxBahay9I) |

---

## Screenshots

| Preflight & 1 GB Storage Budget | Multi-Device Fleet Radar |
| :---: | :---: |
| ![Preflight](docs/screenshots/01-preflight.png) | ![Fleet Radar](docs/screenshots/02-fleet-radar.png) |

| Settings Safe | Storage Optimizer |
| :---: | :---: |
| ![Settings Safe](docs/screenshots/03-settings-safe.png) | ![Storage Optimizer](docs/screenshots/04-storage.png) |

---

## Features

### 1. Preflight & Storage Budget
- **Dark Cockpit status bar gauge**: muted when healthy, amber/red only on hazards or quota pressure.
- **Plan presets**: Obsidian Sync Standard (1 GB / 5 MB), Sync Plus (10 GB / 200 MB), or Custom limits.
- **Oversized file detector**: flags any file exceeding your single-file sync cap.
- **Cross-OS filename hazard detector**: spots forbidden characters (`: ? * < > | " \`), trailing spaces/dots, Windows reserved names (`CON`, `PRN`, `AUX`, `NUL`), and long paths (> 240 chars) with **safe link-preserving rename**.
- **Conflict copy & orphan attachment scanner**: finds sync conflict duplicates and unreferenced attachments taking up your storage quota.
- **Cross-platform WebP image optimizer**: converts heavy PNG/JPEG/BMP attachments to WebP using native browser canvas (works on desktop, Android, and iOS) while automatically updating links in your notes and safely moving originals to trash.

### 2. Multi-Device Fleet Radar
- Each device writes its own tiny JSON heartbeat into `_sync-cockpit/devices/<device-id>.md` (zero conflict between devices).
- Instantly see which desktop, phone, or **`obsidian-headless` Linux server** is active, quiet, or offline.
- Includes a 1-click copyable heartbeat snippet for `obsidian-headless` servers.

### 3. Settings Safe (Config Snapshots)
- Protects your vault's configuration (`app.json`, `appearance.json`, `hotkeys.json`, `core-plugins.json`, `community-plugins.json`, `graph.json`, `bookmarks.json`) against accidental reverse-sync overwrites.
- **Privacy by design**: plugin `data.json` files are intentionally excluded so API keys and secrets are never duplicated.
- Visual diff against live settings + automatic pre-restore safety snapshot before any restore.

---

## Free vs. Pro (Transparent Freemium Disclosure)

Sync Cockpit is open source (MIT) and fully usable for free:

| Capability | Free | Pro |
| :--- | :---: | :---: |
| Full Preflight diagnostics & Dark Cockpit gauge | ✅ | ✅ |
| Single-file safe rename, WebP conversion & orphan trash | ✅ | ✅ |
| Multi-device Fleet Radar (up to 2 devices) | ✅ | Unlimited |
| Silent device startup alerts | — | ✅ |
| Batch fixes (fix all filenames, batch WebP, trash all orphans) | — | ✅ |
| Auto-compress newly pasted large images to WebP | — | ✅ |
| Manual config snapshots (last 3) + diff + full restore | ✅ | ✅ |
| Automatic config snapshots on change (last 30) + selective file restore | — | ✅ |

**Network & privacy disclosure:** Sync Cockpit makes **zero background telemetry calls** and collects **no analytics**. The only external network request occurs if you voluntarily activate a Pro license key in plugin settings, which validates the key via Polar.sh's public Customer Portal API (`https://api.polar.sh/v1/customer-portal/license-keys/`) with a periodic 7-day revalidation (full offline grace when disconnected).

**Launch offer (first 50 buyers):** **$19** instead of $29 — one-time payment, lifetime license, 5 device activations ([Get Sync Cockpit Pro](https://buy.polar.sh/polar_cl_8u0Aju2eaoNQmt1WdVF4txJhxfBkJN5qYrALY14tpyo)).

---

## Installation & Development

```bash
npm install
npm run test
npm run build
```

Copy `main.js`, `manifest.json`, and `styles.css` into `<your-vault>/.obsidian/plugins/sync-cockpit/` (or install via BRAT).
