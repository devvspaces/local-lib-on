# Updating

## Desktop app

Local Lib updates itself from GitHub Releases.

- It checks **once a day**. When a new version is ready you'll see it in **Settings → Library → About & updates**, as a badge such as "0.2.0 available".
- Click **Update to …**. The update downloads, is verified against the project's signing key, and installs. Then click **Restart now**.
- To check right away, click **Check for updates** in the same place.
- To turn automatic checks off, untick **Check for updates automatically**.

Updates installed this way never need the macOS `xattr` step from the [install guide](/start/install#macos).

::: details Updating by hand
You can always download the latest installer from [GitHub Releases](https://github.com/devvspaces/local-lib-on/releases/latest) and install it over the old version. Your library, notes and settings are kept: they live in the app's data folder, not inside the app.

On macOS, run the `xattr -cr "/Applications/Local Lib.app"` command again after a manual install.
:::

## Phone app

The phone app updates itself. When a new version is published, it downloads in the background and is used the next time you open the app. If you want it right away, close the app fully (swipe it away in the app switcher) and open it again.

Your library and downloaded books on the phone are kept across updates.

## What changed?

See [What's new](/changelog) for the notes for every release.
