# Market Watch
Your personal grocery price tracker. Runs locally on your Mac — your data never leaves your computer.

## Setup (one time)

1. Make sure Python 3 is installed. Check by opening Terminal and typing:
   ```
   python3 --version
   ```
   If you see a version number, you're good. If not, download from https://python.org.

2. Move the `marketwatch` folder somewhere you want to keep it permanently.
   Suggested: your home folder, e.g. `~/marketwatch`

## Running the app

**Option A — Terminal (recommended):**
```bash
cd ~/marketwatch
bash run.sh
```
Your browser will open automatically to http://localhost:5000.

**Option B — Double-click:**
Right-click `run.sh` in Finder → Open With → Terminal.
(You may need to do this once to approve it on macOS.)

Press `Ctrl+C` in Terminal to stop the server.

## Your data

All data is stored in `marketwatch.db` — a single SQLite file in this folder.

**Back it up** by copying `marketwatch.db` to iCloud, Dropbox, or an external drive.

**Export to CSV** anytime using the "Export CSV" button in the app. Files land in the `exports/` folder.

**Inspect your data** with the free app [DB Browser for SQLite](https://sqlitebrowser.org) — open `marketwatch.db` and browse or query your prices directly.

## Folder structure

```
marketwatch/
  app.py           ← Flask server
  marketwatch.db   ← Your data (auto-created on first run)
  requirements.txt ← Python dependencies
  run.sh           ← Launch script
  static/
    app.js         ← Frontend logic
    style.css      ← Styles
  templates/
    index.html     ← App shell
  exports/         ← CSV exports land here
  .venv/           ← Python environment (auto-created, safe to delete and re-run)
```

## Updating

If you get a new version of the app files, copy them into your folder.
Your `marketwatch.db` is untouched — all your data stays.
