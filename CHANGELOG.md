# Changelog — FTP Express

## [0.4.0] — 2026-04-22

### ✨ New Features
- **Settings UI** — Graphical glassmorphism settings panel (`Ftp-sync: Settings ⚡`), no more raw JSON editing
- **Connection status bar** — Persistent indicator showing connected/disconnected state
- **Browse Remote** — Navigate and manage files on the FTP server live
- **Edit JSON button** — Open raw `ftp-sync.json` directly from the Settings panel

### 🔧 Performance & Stability
- **Throttle fix** — Replaced unbounded recursive `ftp.list()` fan-out with serial BFS queue; eliminates "Too many connections" errors
- **Connect race condition** — Fixed stacked `.once('ready')` listeners with a `connecting` flag and pending callback queue
- **Upload debounce** — 300ms debounce on `uploadOnSave` prevents duplicate uploads on rapid saves
- **SFTP channel caching** — Reuses SFTP channel instead of opening a new one per operation

### 🔒 Security
- **Credential log filtering** — Passwords and private keys are suppressed from all log output
- **Auto .gitignore** — `ftp-sync.json` automatically added to `.gitignore` on init
- **Crash prevention** — `try/catch` on user-supplied RegExp patterns in ignore/allow config
- **Persistent error handler** — FTP/SFTP socket errors no longer crash the extension silently

### 📦 Dependencies
- Updated `ssh2` → v1.17.0
- Replaced `scp2` (bundled old vulnerable ssh2) with direct `ssh2 v1.x` SFTP
- Updated `lodash`, `mkdirp`, `stat-mode`, `upath`, `fs-walk` to latest
- Removed unused `fs-cp` and deprecated `vscode` npm SDK
- **0 known vulnerabilities**

### 🏷️ Branding
- Renamed to **FTP Express** — maintained by Blackmoon (blackmoon@mail.com)

---

## [0.3.x] — Legacy (lukasz-wronski)
Previous versions maintained by the original author. See git history for details.
