# Sync with OneDrive

Use this with a **personal Microsoft account**. OneDrive works on desktop only; the [phone app](/start/phone) needs [Dropbox](/sync/dropbox).

::: tip Already have the OneDrive app installed?
Skip this page and use a [cloud folder](/sync/folder-and-webdav) inside your OneDrive folder instead. No sign-in needed.
:::

## 1. Register Local Lib with Microsoft

You do this once. It's free.

1. Go to the [Azure portal](https://portal.azure.com) → **App registrations** → **New registration**.
2. Give it a name such as `Local Lib`. Under **Supported account types**, choose **Personal Microsoft accounts only**.
3. Under **Redirect URI**, choose the platform **Public client/native (mobile & desktop)** and enter `http://localhost`. Click **Register**.
4. Open **Authentication** and set **Allow public client flows** to **Yes**. Save.
5. Open **API permissions** → **Add a permission** → **Microsoft Graph** → **Delegated permissions**, and add `Files.ReadWrite.AppFolder` and `offline_access`.
6. On the **Overview** page, copy the **Application (client) ID**.

## 2. Connect Local Lib

1. In **Settings → Sync & backup**, click **OneDrive**.
2. Paste the ID into **Client ID**, click **Sign in with browser**, and approve.
3. Choose your options (encryption, book files, sync automatically) and click **Sync now**.

Your files appear in `OneDrive/Apps/<your app name>/`.

Repeat step 2 on each computer, using the same Client ID.
