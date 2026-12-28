# Cloud folder & WebDAV

These options work on desktop only; the [phone app](/start/phone) needs [Dropbox](/sync/dropbox).

## Cloud folder

The simplest option if you already have **iCloud Drive**, or the Dropbox, Google Drive or OneDrive desktop app, syncing a folder on your computer. Local Lib writes its sync files into that folder and the cloud app does the rest.

1. In **Settings → Sync & backup**, click **Cloud folder**.
2. Click **Choose…** and pick a folder inside iCloud Drive, Dropbox, Google Drive or OneDrive. Local Lib creates a **Local Lib** subfolder there.
3. Choose your options and click **Sync now**.
4. On your other computers, choose the **same** folder.

**Show in Finder** opens the folder so you can see what's there.

::: tip iCloud Drive
Pick a folder under **iCloud Drive** in the Finder sidebar.
:::

## WebDAV {#webdav}

Use your own server: Nextcloud, ownCloud, Synology, or any WebDAV host.

1. In **Settings → Sync & backup**, click **WebDAV**.
2. Enter the **Server URL** of a folder for Local Lib, for example on Nextcloud: `https://cloud.example.com/remote.php/dav/files/<username>/LocalLib`.
3. Enter your **Username** and **Password**. Use an **app password** if your server supports them (Nextcloud: Settings → Security → Devices & sessions). The password is stored in your system keychain.
4. Choose your options and click **Sync now**.
