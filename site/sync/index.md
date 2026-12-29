# How sync works

Sync keeps your **notes, highlights, bookmarks, reading progress, collections, tags, flashcards, reviews and study plans** the same on all your devices. If you like, it carries the **book files** too. There's no Local Lib account or server: everything goes through storage you already own.

## Pick where to sync

Open **Settings → Sync & backup** and choose a location:

| Location | Best for | Guide |
| --- | --- | --- |
| **Dropbox** | Most people. The easiest with the phone app. Free 2 GB plan. | [Dropbox](/sync/dropbox) |
| **OneDrive** | You already pay for Microsoft 365. Works with the phone app. | [OneDrive](/sync/onedrive) |
| **Google Drive** | You already use Google Drive. | [Google Drive](/sync/google-drive) |
| **Cloud folder** | iCloud Drive, or a Dropbox/Drive/OneDrive desktop app you already have installed. No sign-in needed. | [Cloud folder & WebDAV](/sync/folder-and-webdav) |
| **WebDAV** | Your own server: Nextcloud, Synology, ownCloud… Works with the phone app if the server allows it. | [Cloud folder & WebDAV](/sync/folder-and-webdav#webdav) |

::: tip Planning to read on your phone?
Choose **Dropbox**, **OneDrive** or **WebDAV**. The [phone app](/start/phone) can't use Google Drive or a cloud folder. Dropbox is the simplest: OneDrive asks you to sign in again on the phone about once a day, and WebDAV needs a server setting.
:::

## The settings that matter

- **This device**: the name other devices see, e.g. "MacBook" or "Office PC".
- **Sync automatically**: syncs when Local Lib opens and every 10 minutes. You can also click **Sync now** at any time.
- **End-to-end encryption**: optional. Everything is encrypted on your device before upload. See [Encryption](/sync/encryption).
- **Also sync book files**: uploads each book once, so your other devices (and your phone) can download books they don't have. Other computers save downloaded books into their Downloads folder. Without this, only your notes and progress sync, and each device needs its own copy of the files.

## What happens when two devices disagree

- **The newest change wins**, item by item. If you highlight on your phone and edit a different highlight on your Mac, both changes are kept.
- **Deletions sync too.** Delete a bookmark on one device and it disappears everywhere.
- **Notes edited in two places are never lost.** If the same note is changed on two devices between syncs, you get both versions: the second appears as a copy.
- **Books are matched by their content.** The same file on two computers counts as one book, even if the file names or folders differ.
- **Card reviews add up.** Reviews from every device count towards the card's schedule.

## What doesn't sync

- Display preferences such as theme, zoom and text size, which stay per device.
- App settings, API keys and passwords.
- AI chat history, read-aloud voices and OCR language downloads.

## Is this a backup?

Not by itself: if you delete something, sync deletes it everywhere. Turn on [backups](/sync/backups) too. They save dated snapshots of your library to the same location.
