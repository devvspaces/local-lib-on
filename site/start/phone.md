# Get it on your phone

Local Lib on your phone is a **free web app** that you add to your Home Screen. There's nothing to buy and no App Store. It joins your **Dropbox**, **OneDrive** or **WebDAV** sync as one more device, so you can carry on reading where your computer left off, and everything you do on the phone syncs back.

<div class="shots">
  <figure><img src="/screenshots/phone/library.png" alt="Library on the phone"><figcaption>Your library</figcaption></figure>
  <figure><img src="/screenshots/phone/reader-epub.png" alt="Reading an EPUB on the phone"><figcaption>Reading</figcaption></figure>
  <figure><img src="/screenshots/phone/review.png" alt="Reviewing flashcards on the phone"><figcaption>Flashcards</figcaption></figure>
</div>

## Before you start

You need Local Lib on a computer, syncing with book files included:

1. Set up sync on the computer with [Dropbox](/sync/dropbox), [OneDrive](/sync/onedrive) or [WebDAV](/sync/folder-and-webdav#webdav). Dropbox is the easiest on the phone. Google Drive and cloud folders don't work on the phone.
2. In **Settings → Sync & backup**, tick **Also sync book files**, then click **Sync now**. The phone downloads your books from there, one at a time, when you open them.

<div class="shots">
  <figure><img src="/screenshots/phone/install.png" alt="The install banner in the library"><figcaption>The app shows how to install it in your browser</figcaption></figure>
</div>

Until it's installed, the app shows a banner at the top of the library with the steps for the browser you're using. Tap **×** to hide it for two weeks.

## Install on iPhone or iPad

1. Open **[devvspaces.github.io/local-lib-on](https://devvspaces.github.io/local-lib-on/)** in **Safari**. On iOS 16.4 or later, Chrome and Edge work too.
2. Tap the **Share** button (in Chrome and Edge it's in the address bar), scroll down and tap **Add to Home Screen**, then **Add**.
3. Open **Local Lib** from your Home Screen. From now on, always open it from there.

::: warning Use the Home Screen app, not a Safari tab
iOS can clear a website's storage when it hasn't been used for 7 days. Apps added to the Home Screen are exempt, so your library and downloaded books stay put.
:::

## Install on Android

Open the link in **Chrome** and tap **Install** in the banner at the top of the library. If there's no Install button, tap the **⋮** menu and choose **Install app** (or **Add to Home screen**).

- **Samsung Internet:** tap the **≡** menu, then **Add page to → Home screen**.
- **Firefox:** tap the **⋮** menu, then **Install**.

## Connect it {#connect}

In the phone app, open **Settings** and choose the same service your computer uses under **Sync**.

### Dropbox

1. Paste the same **App key** your computer uses. You'll find it in the [Dropbox app console](https://www.dropbox.com/developers/apps) under your Local Lib app → Settings.
2. Make sure the address shown above the App key (`https://devvspaces.github.io/local-lib-on/`) is listed in your Dropbox app's **Redirect URIs**. See [step 5 of the Dropbox guide](/sync/dropbox#create-app).
3. Tap **Sign in with Dropbox** and approve.

### OneDrive

Follow [Use OneDrive on the phone](/sync/onedrive#phone). You add the phone app's address to your Microsoft app registration once, then sign in.

### WebDAV

Follow [Use WebDAV on the phone](/sync/folder-and-webdav#phone). Your server has to allow the phone app to connect, which takes a settings change on most servers.

### Then

If you use [encryption](/sync/encryption), enter the same passphrase and tap **Unlock**.

Go to **Library**: your books appear after the first sync.

<div class="shots">
  <figure><img src="/screenshots/phone/settings.png" alt="Phone Settings with the Sync section"><figcaption>Settings → Sync</figcaption></figure>
</div>

Next: [Using the phone app](/phone/using)
