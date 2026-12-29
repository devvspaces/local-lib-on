# Sync with OneDrive

Use this with a **personal Microsoft account**. It works on the desktop and in the [phone app](#phone).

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

## Use OneDrive on the phone {#phone}

The [phone app](/start/phone) uses the **same** app registration, so it sees the same `Apps/<your app name>/` folder.

1. In the [Azure portal](https://portal.azure.com), open your app → **Authentication** → **Add a platform** → **Single-page application**.
2. Enter `https://devvspaces.github.io/local-lib-on/` exactly, and click **Configure**. Keep the existing `http://localhost` entry: the desktop app still uses it.
3. In the phone app, open **Settings**, choose **OneDrive** under **Sync**, and paste the same **Client ID**.
4. Tap **Sign in with Microsoft** and approve.

::: info You'll sign in again about once a day
Microsoft limits web apps to a sign-in of about 24 hours. When it runs out, the phone says so; open **Settings** and tap **Sign in with Microsoft**. If you're still signed in to Microsoft in the browser, it's one tap. Dropbox doesn't have this limit.
:::

It has to be the **Single-page application** platform. Under "Mobile and desktop", Microsoft refuses the sign-in with an "AADSTS9002326" error.

