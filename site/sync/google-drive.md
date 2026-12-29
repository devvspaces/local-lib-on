# Sync with Google Drive

Google Drive works on desktop only. The [phone app](/start/phone) can use [Dropbox](/sync/dropbox), [OneDrive](/sync/onedrive#phone) or [WebDAV](/sync/folder-and-webdav#phone).

::: tip Already have Google Drive for desktop installed?
Skip this page and use a [cloud folder](/sync/folder-and-webdav) inside your Google Drive folder instead. No sign-in needed.
:::

## 1. Create a Google OAuth client

You do this once. It's free.

1. Go to [Google Cloud Console](https://console.cloud.google.com), create a project (e.g. `Local Lib`), and enable the **Google Drive API** for it.
2. Set up the **OAuth consent screen**: choose **External**, leave it in **Testing** mode, and add your own Google address as a **test user**.
3. Go to **Credentials → Create credentials → OAuth client ID** and choose the application type **Desktop app**.
4. Copy the **Client ID** and the **Client secret**.

::: info About the "secret"
For desktop apps, Google's client secret isn't really secret, but Google requires it anyway. It's stored in your system keychain.
:::

## 2. Connect Local Lib

1. In **Settings → Sync & backup**, click **Google Drive**.
2. Paste the **Client ID** and **Client secret**, click **Sign in with browser**, and approve. Google may warn that the app isn't verified: choose **Continue**, since it's your own app.
3. Choose your options and click **Sync now**.

Local Lib only asks for the `drive.file` permission, so it can see only the files it created, inside a **Local Lib** folder in your Drive.

Repeat step 2 on each computer, using the same Client ID and secret.
