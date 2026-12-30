# Troubleshooting

## Installing

**macOS says "Local Lib is damaged and can't be opened."**
It isn't damaged, it just isn't notarized by Apple. Run this in Terminal, then open it again:
```sh
xattr -cr "/Applications/Local Lib.app"
```

**Windows says "Windows protected your PC."**
Click **More info → Run anyway**.

**Audiobook export says it needs ffmpeg** (Windows or Linux).
Install it: `winget install ffmpeg` on Windows, or your package manager on Linux. Then restart Local Lib.

## Sync

**"Invalid redirect_uri" when signing in to Dropbox.**
The address you're signing in from isn't in your Dropbox app's Redirect URIs. Add `http://127.0.0.1`, `http://127.0.0.1/callback` and `https://devvspaces.github.io/local-lib-on/` exactly as written. See [Dropbox setup](/sync/dropbox#create-app).

**A "permission", "scope" or "missing_scope" error from Dropbox.**
The permissions weren't submitted before you signed in. In the Dropbox App Console, tick `files.content.read` and `files.content.write` and click **Submit**. Then sign out and sign in again on each device.

**"Last sync failed" in Settings.**
The message after it says why. Common causes: no internet connection, a sign-in that expired (sign out and back in), or a wrong encryption passphrase on this device.

**My changes from another device haven't arrived.**
Both devices have to be online with Local Lib open: the one with the changes uploads them within a few seconds, and the other picks them up within 2 minutes. To hurry it along, click the cloud button in the top bar (or **Sync** on the phone) on the device with the changes, then on the other.

**A note appears twice.**
It was edited on two devices before they synced. Local Lib keeps both versions so nothing is lost: the other one is titled "(conflict copy)". Delete the one you don't want.

**"Couldn't unlock" or a passphrase error.**
The passphrase must match the one used when encryption was turned on, exactly, including capitals. If it's truly lost, see [Encryption](/sync/encryption): the synced copy can't be recovered, but each device's own library is fine.

## Phone app

**The library is empty.**
Make sure you're signed in (Settings → Sync), with the same service and account as the computer, and tap **Sync now**. The computer has to have synced at least once.

**"No readable file for this book."**
The book file isn't in your cloud storage yet. On the computer, tick **Also sync book files** in Settings → Sync & backup and click **Sync now**.

**"OneDrive session expired. Sign in again in Settings."**
Normal for OneDrive on the phone: Microsoft limits web apps to about a day per sign-in. Open **Settings** and tap **Sign in with Microsoft**. If you're still signed in to Microsoft in the browser, it's one tap.

**"AADSTS9002326" or "Cross-origin token redemption is permitted only for the 'Single-Page Application' client-type" on OneDrive.**
The phone app's address was added under the wrong platform. In the Azure portal, add it under **Single-page application**, not "Mobile and desktop". See [Use OneDrive on the phone](/sync/onedrive#phone).

**"Couldn't reach the WebDAV server from this page."**
Your server doesn't allow requests from the phone app (CORS), or the address is wrong. See [Use WebDAV on the phone](/sync/folder-and-webdav#phone).

**My library disappeared after a while.**
It was probably opened in a Safari tab instead of the Home Screen app, and iOS cleared the storage. [Add it to the Home Screen](/start/phone#install-on-iphone-or-ipad), sign in again, and sync. Nothing was lost from your cloud storage.

**Long-press doesn't select text in a PDF.**
Some PDFs are scans with no text layer, so there's nothing to select. OCR text from the desktop is kept in the desktop's library and doesn't reach the phone, so on the phone these pages can only be read, not highlighted.

**I want to start fresh.**
Settings → **Reset phone**. Nothing in your cloud storage is deleted.

## Reader

**A scanned PDF can't be searched or highlighted.**
Use [OCR](/reading/ocr) to make it searchable.

**Highlights from another app don't show up.**
Open the reader's export menu and choose **Re-import annotations from PDF**.

## Still stuck?

[Open an issue on GitHub](https://github.com/devvspaces/local-lib-on/issues/new). Describe what you did, what you expected, and the exact error message.
