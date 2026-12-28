# Backups & restore

Backups are zipped snapshots of your library database: books' details, collections, tags, notes, highlights, cards and reading history. They're saved to your sync location, in a `backups` folder. Book files aren't included (they stay where they are on disk), but image-occlusion card images are.

## Make backups

In **Settings → Sync & backup → Backups**:

- Tick **Daily backup** to make one automatically each day.
- **keep last** sets how many to keep. Older ones are deleted.
- Click **Back up now** for one right away, for example before a big tidy-up.

If [encryption](/sync/encryption) is on, backups are encrypted too.

## Restore

1. Click **Restore…** to list your backups by date.
2. Click **Restore** next to the one you want, then **Restore and restart**.

Your current database is kept as a copy before the restore, so you can change your mind. Book files are never touched.

::: tip Restoring on a new computer
Install Local Lib, connect the same sync location (and passphrase, if you use encryption), then use **Restore…**.
:::

**Show backups in Finder** (or **Open in browser** for cloud locations) shows the backup files themselves.
