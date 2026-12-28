# End-to-end encryption

With encryption on, everything is encrypted **on your device** before it's uploaded. Dropbox, Google, Microsoft or your WebDAV host only ever store unreadable data. It works with every sync location, including the phone app.

## Turn it on

1. Set up a sync location first (see [How sync works](/sync/)).
2. In **Settings → Sync & backup → End-to-end encryption**, choose a passphrase of at least 8 characters and click **Turn on**.
3. On every other computer, enter the **same passphrase** and click **Unlock**.
4. On your phone, open **Settings → End-to-end encryption**, enter the passphrase and tap **Unlock**.

::: danger A forgotten passphrase can't be recovered
Nobody, including the Local Lib developers, can decrypt your synced data without it. Write it down somewhere safe, or keep it in a password manager. Your library on each device is unaffected: only the synced copy is locked.
:::

## What's protected

| Encrypted | Not encrypted |
| --- | --- |
| Your library data: books' details, notes, highlights, bookmarks, progress, cards and reviews | File names: device IDs, content fingerprints of book files, backup dates |
| Book files | `sync/crypto.json`, which holds the salt and a check value (never the key) |
| Backups | |

The encryption is Argon2id (to turn your passphrase into a key) and XChaCha20-Poly1305.

## On the phone

The phone app keeps only the key derived from your passphrase, not the passphrase itself. To remove it, tap **Remove** in Settings → End-to-end encryption; the phone then stops syncing until you unlock again.
