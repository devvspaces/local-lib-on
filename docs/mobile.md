# Local Lib on your phone

Setup and usage are in the user guide:

- [Get it on your phone](https://devvspaces.github.io/local-lib-on/docs/start/phone)
- [Using the phone app](https://devvspaces.github.io/local-lib-on/docs/phone/using)
- [Sync with Dropbox](https://devvspaces.github.io/local-lib-on/docs/sync/dropbox), [OneDrive](https://devvspaces.github.io/local-lib-on/docs/sync/onedrive#phone) or [WebDAV](https://devvspaces.github.io/local-lib-on/docs/sync/folder-and-webdav#phone)

The app itself is at **https://devvspaces.github.io/local-lib-on/**.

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
- `.github/workflows/pages.yml` deploys the app, with the user guide at `docs/`, on every push to `master`. To turn it on once: repo Settings → Pages → Source: **GitHub Actions**.
- `bun run screenshots:phone` regenerates the guide's phone screenshots (`site/public/screenshots/phone/`) and doubles as a smoke test.
