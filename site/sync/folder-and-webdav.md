# Cloud folder & WebDAV

A cloud folder works on the desktop only. WebDAV also works in the [phone app](#phone) if your server allows it.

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

## Use WebDAV on the phone {#phone}

The [phone app](/start/phone) runs in the browser, and browsers only let a web page talk to a server that allows it. This is called **CORS**. Most WebDAV servers don't allow it out of the box, so this takes a change on your server. If you can't change your server's settings, use [Dropbox](/sync/dropbox) or [OneDrive](/sync/onedrive#phone) on the phone instead.

**What the server needs:**

- An **https://** address. Browsers block plain `http://` from the phone app.
- To answer **OPTIONS** requests without asking for a login.
- To send these headers:

```
Access-Control-Allow-Origin: https://devvspaces.github.io
Access-Control-Allow-Methods: GET, PUT, PROPFIND, MKCOL, OPTIONS
Access-Control-Allow-Headers: Authorization, Depth, Content-Type
```

How you add these depends on your server. Often it's done in the web server or reverse proxy in front of it. For example, in **nginx** inside the `location` that serves WebDAV:

```nginx
if ($request_method = OPTIONS) {
    add_header Access-Control-Allow-Origin "https://devvspaces.github.io";
    add_header Access-Control-Allow-Methods "GET, PUT, PROPFIND, MKCOL, OPTIONS";
    add_header Access-Control-Allow-Headers "Authorization, Depth, Content-Type";
    return 204;
}
add_header Access-Control-Allow-Origin "https://devvspaces.github.io" always;
```

**Then connect the phone:**

1. In the phone app, open **Settings** and choose **WebDAV** under **Sync**.
2. Enter the **same** Server URL, Username and Password as on your computer. Use an app password if your server has them.
3. Tap **Connect**.

The phone checks the address before saving it:

- "That folder doesn't exist" means the URL doesn't point at an existing folder.
- "Couldn't reach the WebDAV server from this page" means the server blocked the browser. Check the headers above.

The password is stored on the phone only, inside the app's storage.

