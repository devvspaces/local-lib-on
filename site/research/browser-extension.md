# Browser extension

**Save to Local Lib** adds the paper or book you're looking at in your browser to your library, in one click. It works on DOI pages, arXiv, journals, Open Library and direct PDF links. When an open-access PDF is available it downloads that too, and you can pick a collection.

## Install

The extension isn't in the browser stores yet, so you load it from the Local Lib source code:

1. Download the code: on [GitHub](https://github.com/devvspaces/local-lib-on) click **Code → Download ZIP**, and unzip it. The extension is the `extension` folder.
2. Load it:
   - **Chrome, Edge, Brave:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder.
   - **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick `extension/manifest.json`. Firefox removes temporary add-ons when it restarts.

## Connect it to Local Lib

1. In Local Lib, open **Settings → Browser & citing**.
2. Make sure **Enable connector** is ticked, then click **Copy** next to the **Token**.
3. Click the extension's icon in your browser and paste the token. You only do this once.

Now click the icon on any paper or book page to save it.

::: info Privacy
The extension only talks to Local Lib on your own computer (`127.0.0.1`). Requests without your token are rejected, and ordinary web pages can't reach Local Lib. Click **Regenerate** to make a new token if you ever need to.
:::

## Using the Zotero Connector instead

If you already have the official **Zotero Connector** extension, tick **Zotero-compatible mode** in the same settings. The Zotero Connector then saves into Local Lib. This uses Zotero's own port, so it only works while the Zotero app itself is closed.
