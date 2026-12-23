# OBS-Win10-Background — Agent Guide

## What this is

A Windows 10 Fluent Design-style OBS livestream background template.  
Plain HTML/CSS/JS frontend + a Node.js config server.

## Quick start

Requires Node.js 18.11+.

```bash
npm install                 # needed — has adm-zip dependency for self-update
node src/server.js          # starts on 127.0.0.1:18080, tries up to 18089 if busy
```

On Windows you can also double-click `启动服务器.bat`.

## Architecture

- **Entrypoint:** `src/server.js` — raw `http` module, no framework
- **Frontend:** `public/` — vanilla JS, no bundler, no build step
- **Server modules:**
  - `src/routes/` — API handlers (`config.js`, `version.js`, `update.js`)
  - `src/middleware/` — static file serving (`static.js`)
  - `src/config/` — config manager + app info (`manager.js`, `app-info.js`)
  - `src/utils/` — shared helpers (`file.js`, `http.js`, `version.js`)
- **Scene page:** `/` → `public/index.html` — OBS browser source (display only)
- **Config page:** `/config` → `public/config.html` — full-page settings UI

## API endpoints

- `GET/POST /api/config` — read/save current profile config (`POST` supports `{ profileId, config }`; `GET` returns `X-Profile-Id` header)
- `POST /api/config/reset` — reset to defaults (removes custom profiles)
- `GET /api/profiles` — list all profiles
- `POST /api/profiles/switch` — switch active profile (`{ profileId }`)
- `POST /api/profiles/create` — new profile (`{ name }`)
- `POST /api/profiles/rename` — rename (`{ profileId, newName }`)
- `POST /api/profiles/duplicate` — duplicate (`{ profileId }`)
- `POST /api/profiles/delete` — delete (`{ profileId }`)
- `GET /api/version` — app version + repo URL
- `GET /api/check-update` — check latest GitHub Release
- `POST /api/apply-update` — download and apply release files (keeps `configs/config.json`)

## Config format

`configs/config.json` uses a multi-profile structure:
```json
{
  "currentProfile": "default",
  "profiles": {
    "default": { "name": "默认配置", "isDefault": true, "config": { ... } }
  }
}
```
Old flat config files (root dir, `src/config/`) are auto-migrated on first run.  
`isFirstLaunch` is a global field, not per-profile.

## JS load order

### Scene page (index.html)
1. `utils/color-utils.js`
2. `utils/config-applier.js`
3. `scene-init.js` (loads config, applies to DOM, binds gear icon)

### Config page (config.html)
1. `utils/w10-popup.js`
2. `utils/w10-select.js`
3. `utils/w10-number-input.js`
4. `utils/color-utils.js`
5. `utils/w10-color-picker.js`
6. `utils/notification-manager.js`
7. `utils/dialog-manager.js`
8. `utils/api-service.js`
9. `utils/config-applier.js`
10. `utils/icon-picker.js`
11. `utils/event-binder.js`
12. `utils/preview-panel.js`
13. `config-manager.js` (last — instantiates `ConfigManager` globally)

## Key shortcuts (config page only)

| Keys | Action |
|------|--------|
| `Ctrl+S` / `Cmd+S` | Save config |

Only `Ctrl+S` is implemented. The README lists older shortcuts (Ctrl+K, Esc, etc.) that no longer exist in the code.

## Gotchas

- **Segoe MDL2 Assets** font is Windows-only; icons use its unicode codepoints. macOS/Linux keep text labels and functionality, but icon glyphs require that font.
- Server listens on loopback `127.0.0.1` only; requests are checked for loopback `Host` and same-origin `Origin`.
- Server auto-opens browser to `/config` on start (Cross-platform: `start`/`open`/`xdg-open`)
- `configs/config.json.bak` is written before each save and used to recover corrupted config files; `config.json.tmp` is used for atomic writes.
- Port fallback: tries `PORT` env var, then 18080, incrementing up to 10 attempts (`EADDRINUSE` and `EACCES`)
- No tests, no linter, no typechecker
- CI: `.github/workflows/ci.yml` runs version consistency checks (`npm run check:version`) and JS syntax checks; `.github/workflows/release.yml` builds a Windows portable ZIP (bundled `node.exe`) on `v*` tag pushes and creates a GitHub Release. Follow `docs/RELEASE.md` when releasing.
- CSS variable `background-color: transparent` is required for OBS chroma key
- `configs/` dir and `configs/config.json` are gitignored; only `configs/config.default.json` is tracked
