# Local Lib on your phone

Local Lib has a phone app that runs in the browser and installs to the Home Screen. No App Store and no developer account are needed. It joins your existing **Dropbox** sync as one more device, so you can:

- see your library and open your books (EPUB, PDF, FB2, MOBI/AZW3, CBZ, TXT/MD, DOCX/ODT)
- carry on reading where you left off on the Mac, and the other way round
- highlight, add notes and bookmarks, which all sync back
- review your flashcards, including image-occlusion cards
- use end-to-end encrypted sync

It's at **https://devvspaces.github.io/local-lib-on/** (or your fork's GitHub Pages URL).

## One-time setup

1. **On the Mac**, open Settings → Sync & backup:
   - Choose **Dropbox** as the location (see [cloud-setup.md](cloud-setup.md) if you haven't set up the Dropbox app yet).
   - Tick **Also sync book files**. The phone downloads books from there, and only when you open them.
   - Click **Sync now** once.
2. **In the [Dropbox app console](https://www.dropbox.com/developers/apps)**, open the app you made for Local Lib. Under Settings → OAuth 2 → Redirect URIs, add the phone app's URL exactly as Settings in the phone app shows it, e.g. `https://devvspaces.github.io/local-lib-on/`.
3. **On the iPhone**, open the URL in **Safari**, then tap Share → **Add to Home Screen**. Open Local Lib from the Home Screen.
4. In the phone app, go to **Settings**:
   - Paste the same **App key** the Mac uses.
   - Tap **Sign in with Dropbox**.
   - If encryption is on, enter the same passphrase.

The library appears after the first sync. On Android, use Chrome → menu → **Install app**.

## How syncing works
- The phone syncs when it opens, when you leave a book, when you switch away from the app, and when you tap **Sync**.
- The Mac picks up the phone's changes on its next sync.
- The phone writes only its own `sync/devices/<id>/state.json`. It never uploads book files and never changes the encryption settings.
- Highlights, notes, bookmarks, progress and card reviews use the same rules as between Macs: the newest change wins, deletions propagate, and a note edited on both sides keeps both copies.
- Display settings (text size, fit width, theme) stay on each device.

## Good to know
- **Use the Home Screen app, not a Safari tab.** iOS may clear a website's storage after 7 days without use. Installed Home Screen apps are exempt.
- **Offline:** books you've opened stay on the phone and work in airplane mode. Changes sync once you're back online. To free space, use Settings → **Remove downloads**.
- **Desktop-only features:** OCR, AI assistant, read-aloud, audiobooks, DjVu, and making occlusion cards.
- **Covers** aren't synced. EPUB covers appear after you open the book once; other books get a title card.

## For developers
```bash
bun run dev:mobile       # http://localhost:1430 (also on your LAN, for testing on a phone)
bun run build:mobile     # → dist-mobile/  (set MOBILE_BASE=/<repo>/ for GitHub Pages)
bunx vitest run src/mobile
```
- The phone app is a second Vite build: `vite.mobile.config.ts`, with its entry at `mobile/index.html`.
- It reuses the desktop's reading engines (`src/reader/pdf`, `src/reader/foliate`). Build-time aliases swap `@/lib/api` for `src/mobile/webApi.ts`, which keeps the synced rows in IndexedDB, and stub the Tauri plugins.
- `src/mobile/sync/merge.ts` is a port of `cloudsync::merge` and must stay in step with it. `crypto.ts` matches `crypto.rs`.
- Both are tested against fixtures that the Rust code writes: `cd src-tauri && cargo test export_mobile_fixtures -- --ignored`.
- The Vitest suite writes `phone-state.json`, and `cloudsync::tests::merges_phone_state_fixture` merges it back on the Rust side.
- `.github/workflows/pages.yml` deploys the app on every push to `master`. To turn it on once: repo Settings → Pages → Source: **GitHub Actions**.
