# Install the desktop app

Local Lib is free. Download the installer for your computer from the latest release:

**[Download from GitHub Releases →](https://github.com/devvspaces/local-lib-on/releases/latest)**

| Computer | File to download |
| --- | --- |
| Mac with Apple Silicon (M1 and later) | `Local.Lib_<version>_aarch64.dmg` |
| Mac with an Intel processor | `Local.Lib_<version>_x64.dmg` |
| Windows 10 or 11 | `Local.Lib_<version>_x64-setup.exe` (or `_x64_en-US.msi`) |
| Linux | `Local.Lib_<version>_amd64.AppImage`, `.deb` or `.rpm` |

::: tip Not sure which Mac you have?
Open the Apple menu → **About This Mac**. If it says **Chip: Apple M…**, choose Apple Silicon. If it says **Processor: Intel**, choose Intel.
:::

## macOS

1. Open the `.dmg` and drag **Local Lib** into **Applications**.
2. Local Lib isn't notarized by Apple yet, so macOS blocks it the first time. Open **Terminal** (in Applications → Utilities), paste this line and press Return:

   ```sh
   xattr -cr "/Applications/Local Lib.app"
   ```

   This `xattr` command removes the "downloaded from the internet" flag from the app. You only need to do it once: updates installed from inside the app don't need it.
3. Open Local Lib from Applications or Launchpad.

::: details Why is this step needed?
Apple charges developers a yearly fee to notarize apps. Without notarization, macOS says the app "is damaged and can't be opened". It isn't damaged; the command above just tells macOS you trust it. Every release is built in the open by GitHub Actions from the public source code.
:::

## Windows

1. Run the `-setup.exe` installer.
2. If Windows SmartScreen says "Windows protected your PC", click **More info → Run anyway**.
3. For [audiobook export](/reading/read-aloud#audiobooks), also install ffmpeg. Open PowerShell and run `winget install ffmpeg`.

## Linux

- **AppImage:** make it executable (`chmod +x Local.Lib_*_amd64.AppImage`) and run it.
- **Debian/Ubuntu:** `sudo apt install ./Local.Lib_*_amd64.deb`
- **Fedora:** `sudo dnf install ./Local.Lib-*.x86_64.rpm`

For audiobook export, install `ffmpeg` from your package manager.

## Next steps

- [Add your books](/start/first-library)
- [Set up sync](/sync/) so your notes and progress follow you
- [Get Local Lib on your phone](/start/phone)
