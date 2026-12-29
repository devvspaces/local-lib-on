# FAQ

## Is Local Lib free?

Yes, completely, and it's open source (GPL-3.0). There are no accounts, no subscriptions and no ads. Optional extras that use other companies' services, such as an AI provider or a paid Dropbox plan, are between you and them.

## Does Local Lib change or move my book files?

No. It indexes them where they are and never modifies them. Annotated or filled-in PDFs are always saved as **copies**.

## Why is there no iPhone app in the App Store?

Publishing there needs a paid Apple developer account. The [phone web app](/start/phone) does the same job for free: add it to your Home Screen and it behaves like an app, and works offline.

## Why do I have to create my own Dropbox app? {#own-app}

It keeps the project free and your data private: you control the app that can access your Dropbox, and nobody else's usage limits affect yours. It's a one-time, 10-minute step. See [Sync with Dropbox](/sync/dropbox).

## If someone else uses my Dropbox app key, is their data stored in my account? {#app-key}

**No.** The app key identifies the app, not your account. When someone signs in with it, Dropbox asks them to log in to **their own** account, and their data goes into `Apps/<your app name>/` in **their** Dropbox, using their storage. You can't see their files and they can't see yours.

Good to know when sharing a key:
- They'll see your app's name on Dropbox's approval screen.
- Apps in Dropbox's "Development" status can be linked by a limited number of users (500 at the time of writing). That's plenty for friends and family.
- You can see how many people have linked the app, but nothing about their files.
- The app key isn't a secret. Never share the **App secret**, though; Local Lib doesn't use it.

## Which sync services work on my phone?

Dropbox, OneDrive and WebDAV. Google Drive and cloud folders (such as iCloud Drive) work on the desktop only: a web app can't keep a folder on your phone open, and Google doesn't let a public web page stay signed in the way Dropbox and Microsoft do. See [Get it on your phone](/start/phone#connect).

## Can I add books from my phone?

Not yet. Add them on your computer with **Also sync book files** turned on; they appear on the phone after the next sync.

## How much Dropbox space do I need?

Your notes, highlights and progress take a few megabytes at most. With **Also sync book files** on, add up the size of your books. The free plan gives 2 GB.

## Does the AI assistant send my books to the AI company?

No. Only the passages needed to answer each question are sent, along with your selection and question. With a local model (Ollama or LM Studio), nothing leaves your computer. See [AI assistant](/research/ai-assistant#what-s-sent-to-the-provider).

## How do I move to a new computer?

Install Local Lib on the new computer and connect the same sync location (and passphrase, if you use encryption). Your notes, highlights, progress and cards come across. If you sync book files, the books download too; otherwise copy your book folders over and add them to the library: they're matched by content, so your notes reattach.

## Where can I suggest a feature?

[Open an issue on GitHub](https://github.com/devvspaces/local-lib-on/issues). The [roadmap](https://github.com/devvspaces/local-lib-on/blob/master/docs/ROADMAP.md) shows what's planned.
