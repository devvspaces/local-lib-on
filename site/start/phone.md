# Get it on your phone

Local Lib on your phone is a **free web app** that you add to your Home Screen. There's nothing to buy and no App Store. It joins your **Dropbox** sync as one more device, so you can carry on reading where your computer left off, and everything you do on the phone syncs back.

<div class="shots">
  <figure><img src="/screenshots/phone/library.png" alt="Library on the phone"><figcaption>Your library</figcaption></figure>
  <figure><img src="/screenshots/phone/reader-epub.png" alt="Reading an EPUB on the phone"><figcaption>Reading</figcaption></figure>
  <figure><img src="/screenshots/phone/review.png" alt="Reviewing flashcards on the phone"><figcaption>Flashcards</figcaption></figure>
</div>

## Before you start

You need Local Lib on a computer, syncing to Dropbox with book files included:

1. Follow [Sync with Dropbox](/sync/dropbox) to set up Dropbox on the computer.
2. In **Settings → Sync & backup**, tick **Also sync book files**, then click **Sync now**. The phone downloads your books from there, one at a time, when you open them.

## Install on iPhone or iPad

1. Open **[devvspaces.github.io/local-lib-on](https://devvspaces.github.io/local-lib-on/)** in **Safari**.
2. Tap the **Share** button, scroll down and tap **Add to Home Screen**, then **Add**.
3. Open **Local Lib** from your Home Screen. From now on, always open it from there.

::: warning Use the Home Screen app, not a Safari tab
iOS can clear a website's storage when it hasn't been used for 7 days. Apps added to the Home Screen are exempt, so your library and downloaded books stay put.
:::

## Install on Android

Open the link in **Chrome**, tap the **⋮** menu and choose **Install app** (or **Add to Home screen**).

## Connect it to Dropbox {#connect}

1. In the phone app, open **Settings**.
2. Paste the same **App key** your computer uses. You'll find it in the [Dropbox app console](https://www.dropbox.com/developers/apps) under your Local Lib app → Settings.
3. Make sure the address shown under the Dropbox heading (`https://devvspaces.github.io/local-lib-on/`) is listed in your Dropbox app's **Redirect URIs**. See [step 5 of the Dropbox guide](/sync/dropbox#create-app).
4. Tap **Sign in with Dropbox** and approve.
5. If you use [encryption](/sync/encryption), enter the same passphrase and tap **Unlock**.

Go to **Library**: your books appear after the first sync.

<div class="shots">
  <figure><img src="/screenshots/phone/settings.png" alt="Phone Settings with the Dropbox section"><figcaption>Settings → Dropbox</figcaption></figure>
</div>

Next: [Using the phone app](/phone/using)
