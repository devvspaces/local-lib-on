# Sync with Dropbox

Dropbox is the recommended way to sync, and the only one the [phone app](/start/phone) supports. Setup takes about 10 minutes and costs nothing.

## 1. Get a Dropbox account

Sign up at [dropbox.com/basic](https://www.dropbox.com/basic). The free **Basic** plan gives you **2 GB**.

Your notes, highlights and progress take up almost no space. If you turn on **Also sync book files**, your books count towards the 2 GB; when the library is larger, Local Lib uploads what fits.

You don't need to install the Dropbox app on your computer: Local Lib talks to Dropbox directly.

## 2. Create your Local Lib app in Dropbox {#create-app}

Local Lib signs in through a small "app" registration that **you** own. This keeps your files private to you, and you only do it once.

1. Go to the [Dropbox App Console](https://www.dropbox.com/developers/apps) and click **Create app**.
2. Choose **Scoped access**, then **App folder**. Local Lib can then only see its own folder, never the rest of your Dropbox.
3. Name the app, e.g. `Local Lib (Sam)`. The name must be unique across Dropbox, so add something personal. Click **Create app**.
4. Open the **Permissions** tab, tick **`files.content.write`** and **`files.content.read`**, then click **Submit** at the bottom of the page.

   ::: warning Do this before signing in
   Sign-ins made before you submit the permissions don't get them, and syncing fails. If that happens, sign out and sign in again.
   :::
5. Open the **Settings** tab. Under **OAuth 2 → Redirect URIs**, add each of these, clicking **Add** after each one:
   - `http://127.0.0.1` (for the desktop app)
   - `http://127.0.0.1/callback` (also for the desktop app)
   - `https://devvspaces.github.io/local-lib-on/` (for the phone app, with the trailing slash)
6. On the same page, copy the **App key**. You don't need the App secret.

::: details Can I share my app key with friends?
Yes. The app key identifies the app, not your account. When someone else signs in with it, Dropbox asks them to log in to **their own** Dropbox, and their data goes into their own `Apps/<app name>` folder. You can't see their files and they can't see yours. See the [FAQ](/help/faq#app-key) for more.
:::

## 3. Connect the desktop app

1. In Local Lib, open **Settings → Sync & backup** and click **Dropbox**.
2. Paste the App key into **Client ID**, then click **Sign in with browser**.
3. Approve the request in your browser. When it says you can close the window, go back to Local Lib. It now shows **Signed in ✓**.
4. Optional: turn on [**End-to-end encryption**](/sync/encryption).
5. Tick **Also sync book files** if you want your books on other devices or your phone.
6. Tick **Sync automatically**, then click **Sync now**. The first sync uploads your books, so it can take a while.

To check it worked, open [dropbox.com/home/Apps](https://www.dropbox.com/home/Apps). Inside your app's folder you'll find a `sync` folder containing `devices` (and `files`, if you sync book files).

<!-- Screenshot needed: desktop Settings → Sync & backup with Dropbox selected and signed in. -->
::: info Screenshot coming soon
A picture of Settings → Sync & backup with Dropbox connected will go here.
:::

## 4. Add your other devices

- **Another computer:** install Local Lib, then repeat step 3 with the **same App key** and, if you use encryption, the same passphrase.
- **Your phone:** follow [Get it on your phone](/start/phone#connect). Paste the same App key in the phone app's Settings and tap **Sign in with Dropbox**.

<div class="shots">
  <figure><img src="/screenshots/phone/settings.png" alt="Phone Settings with Dropbox"><figcaption>The phone app's Dropbox settings</figcaption></figure>
</div>

## Troubleshooting {#troubleshooting}

| What you see | What to do |
| --- | --- |
| **"Invalid redirect_uri"** in the browser | The address you're signing in from isn't in your app's Redirect URIs. Check step 5 for a missing trailing slash or a typo. |
| **A permission or "scope" error** | The permissions weren't submitted before you signed in (step 4). Submit them, then sign out and sign in again on that device. |
| **"No readable file for this book"** on the phone | Tick **Also sync book files** on the computer and let it finish syncing. |
| **Your Dropbox is full** | Your books don't fit in the free 2 GB. Untick **Also sync book files**, or upgrade your Dropbox plan. |

More fixes are in [Troubleshooting](/help/troubleshooting).
