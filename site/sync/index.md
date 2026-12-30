# How sync works

Sync keeps your **notes, highlights, bookmarks, reading progress, collections, tags, covers, flashcards, reviews, study plans and research chats** the same on all your devices. If you like, it carries the **book files** too. There's no Local Lib account or server: everything goes through storage you already own.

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
- **Sync automatically**: syncs a few seconds after you change something, when you come back to the Local Lib window, and every 2 minutes for changes from your other devices. The **cloud** button in the top bar shows when it last synced: click it to sync right away. A book you have open updates by itself; if another device read further, you're offered **Go there** instead of being moved.
- **End-to-end encryption**: optional. Everything is encrypted on your device before upload. See [Encryption](/sync/encryption).
- **Also sync book files**: uploads each book once, so your other devices (and your phone) can download books they don't have. Other computers save downloaded books into their Downloads folder. Without this, only your notes and progress sync, and each device needs its own copy of the files.

## What happens when two devices disagree

Devices can be offline for as long as you like. When they sync again they always end up with the same library, whatever order they sync in, without asking you to pick a side.

- **Changes merge detail by detail.** Mark a book finished on your phone while your computer fills in its author, and both stick. Change a highlight's color on one device and its note on another, and you get both.
- **When the same detail changed in two places, the later change wins.** "Later" is decided by a clock that also counts what each device had already seen, so a device whose clock is wrong can't undo newer work.
- **Tags and collections merge.** Add a tag on one device and remove another tag on a second device: both happen.
- **Deletions sync too.** Delete a bookmark on one device and it disappears everywhere. If another device edited it after the deletion, without having seen it, the edit wins and the bookmark stays.
- **Notes edited in two places are never lost.** If the same note is changed on two devices between syncs, you get both versions: the other one appears as "(conflict copy)".
- **Books are matched by their content.** The same file on two devices counts as one book, even if the file names or folders differ. Details you looked up or typed in beat ones guessed from a file name.
- **Card reviews add up.** Reviews from every device count towards the card's schedule.

## What doesn't sync

- Display preferences such as theme, zoom and text size, which stay per device.
- App settings, API keys and passwords.
- Read-aloud voices and OCR language downloads. (Research chats with the assistant do sync, so you can read them on the phone.)

## Is this a backup?

Not by itself: if you delete something, sync deletes it everywhere. Turn on [backups](/sync/backups) too. They save dated snapshots of your library to the same location.
