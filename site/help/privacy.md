# Privacy & your data

Local Lib is **local-first**: everything lives on your devices, and nothing is sent anywhere unless you turn on a feature that needs it.

## Where your data lives

| What | Where (macOS) |
| --- | --- |
| Library database: books' details, notes, highlights, cards, reading history, OCR text | `~/Library/Application Support/com.locallib.app/library.sqlite3` |
| Covers | `~/Library/Application Support/com.locallib.app/covers/` |
| Downloaded books | `~/Books/Local Lib/` (change it on the Downloads screen) |
| API keys and passwords | macOS Keychain (or your system's keychain) |
| Your own book files | Wherever you keep them. Never modified. |

On the phone, everything is stored in the browser's private storage for the app, on the phone itself.

## What leaves your device, and when

| Feature | What's sent | To whom |
| --- | --- | --- |
| Finding metadata and covers | ISBN, DOI, title and author | Crossref, Open Library, Google Books |
| Citation styles | Style name | GitHub (the official CSL repository) |
| Sync and backups | Your library data, and book files if you choose | Your own storage: Dropbox, OneDrive, Google Drive, your cloud folder or WebDAV server. Encrypted first if you turn on [encryption](/sync/encryption). |
| Discover and downloads | Your searches | The source you're searching |
| AI assistant (optional) | The relevant passages, your selection and question | The AI provider you chose, or nobody with a local model |
| KOReader / Readwise (optional) | Reading position / highlights | The service you connect |
| Update checks | Nothing about you | GitHub Releases |

**These never leave your device:** read-aloud voices, speech recognition and OCR all run on your computer.

There's no analytics, telemetry or tracking, and no Local Lib server.
