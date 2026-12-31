<p align="center"><img src=".github/images/icon.png" width="112" alt=""></p>
<h1 align="center">Freefall</h1>
<p align="center">A desktop app for coding agents: your chats, your agents, and plugins you can make yourself.<br>For Mac, Windows and Linux.</p>
<p align="center">
  <b><a href="https://github.com/getfreefall/freefall/releases/latest">Download</a></b> ·
  <a href="#install">How to install it</a>: <a href="#mac">Mac</a> · <a href="#windows">Windows</a> · <a href="#linux">Linux</a>
</p>

<p align="center"><img src=".github/images/film.webp" width="880" alt="The Freefall film: tabs for your chats, an approval card, drawing on a video, a plugin an agent makes, the marketplace, and Freefall on a phone."></p>
<p align="center"><sub><a href="https://github.com/getfreefall/freefall/raw/main/.github/images/film.mp4">Download the film with sound</a> (44 seconds, 10 MB)</sub></p>

**Unofficial.** Freefall is based on the source code of T3 Code and on refurnish, a different interface for it. It is not affiliated with, endorsed by or maintained by T3 Tools, Inc.

It is made and used on a Mac; the versions for Windows and Linux are only checked to install, start and update. The chats and the agent in the pictures are made up.

## What it adds

- **Plugins.** A page beside your chats, a section in the chat, a program of its own. Make one yourself, or describe it and let an agent build it. Share one as a zip, or in the [marketplace](https://github.com/getfreefall/marketplace) where everybody finds it: **Settings > Plugins > Browse**.
- **Tabs** above your chats, for your own way of sorting them.
- **Approval cards** in the chat: pick between pictures, sounds and videos an agent made.
- **Use a frame:** pause a video, draw on it, and put it in your message.
- **A prompt shelf, chat faces and a dither glow.** Each has a switch.
- **Your phone:** open Freefall over Tailscale, put it on the home screen, and get alerts when a chat is done or needs you.
- **Import** your chats from T3 Code. It only reads them.

### Say yes in the chat

An agent shows you what it made, and you pick.

![You ask for a logo. The agent shows two on a card, you say yes to one, and it goes on with that.](.github/images/card.gif)

### Say what you want, and it is a plugin

An agent builds it, and you switch it on right in the chat.

![You ask for a focus timer. The agent makes the plugin, you switch it on, and it counts beside the chat.](.github/images/plugin.gif)

### Also on your phone

<p align="center"><img src=".github/images/phone.png" width="560" alt="Freefall on a phone: the list of chats, and a chat with the new plugin."></p>

## Install

Take the file for your computer from the [newest release](https://github.com/getfreefall/freefall/releases/latest), under **Assets**:

| Your computer | File |
| --- | --- |
| Mac with an Apple chip (M1 or newer), macOS 13 or newer | `Freefall-…-arm64.dmg` |
| Mac with an Intel chip, macOS 13 or newer | `Freefall-…-x64.dmg` |
| Windows 10 or 11 (most PCs) | `Freefall-…-x64.exe` |
| Windows 11 on ARM (Snapdragon, such as many Copilot+ PCs) | `Freefall-…-arm64.exe` |
| Ubuntu, Debian, Linux Mint, Pop!_OS, Zorin OS | `Freefall-…-amd64.deb` |
| Fedora, Arch, Manjaro, openSUSE and every other Linux | `Freefall-x86_64.AppImage` |
| Linux on ARM: Ubuntu, Debian, Raspberry Pi OS (64-bit) | `Freefall-…-arm64.deb` |
| Linux on ARM: every other | `Freefall-arm64.AppImage` |

Not sure which one you have?

- **Mac:** Apple menu > **About This Mac**. It says "Chip: Apple M…" or "Processor: … Intel …".
- **Windows:** Settings > System > **About** > System type. It says "x64-based" or "ARM-based processor".
- **Linux:** type `uname -m`. `x86_64` is the normal one, `aarch64` is ARM.

You only choose once: updates take the right file by themselves. A 32-bit computer cannot run Freefall. The other files (`.zip`, `.blockmap`, `.yml`) are for updates; you don't need them.

Freefall is not signed with a paid certificate, so a Mac and Windows warn you the first time. Below is how to go on.

### Mac

1. Open the `.dmg` and drag Freefall to **Applications**.
2. Open Freefall from Applications. macOS says it cannot check it: click **Done**.
3. Go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to Freefall.
4. macOS asks for access to your folders. Click **Allow**, or Freefall cannot see your projects.

After an update macOS can ask for step 4 again.

### Windows

1. Open the `.exe`.
2. If you see "Windows protected your PC": click **More info**, then **Run anyway**.
3. Freefall installs and opens by itself. After that it is in the Start menu.

### Linux

**Ubuntu, Debian, Linux Mint, Pop!_OS, Zorin OS:** open a terminal in the folder with the file:

```bash
sudo apt install ./Freefall-*.deb
```

Freefall is then in your app menu. It asks for your password when it installs an update.

**Fedora, Arch, Manjaro, openSUSE and others:** the AppImage is one file that runs as it is. Put it where it can stay, such as `~/Applications`, and open a terminal there:

```bash
chmod +x Freefall-x86_64.AppImage
./Freefall-x86_64.AppImage
```

On ARM the file is called `Freefall-arm64.AppImage`.

Or without a terminal: right-click the file > Properties > allow it to run as a program, and double-click it.

If it says something about **FUSE**, install that once:

| Distro | Command |
| --- | --- |
| Fedora | `sudo dnf install fuse3` |
| Arch, Manjaro, EndeavourOS, CachyOS | `sudo pacman -S fuse3` |
| openSUSE | `sudo zypper install fuse3` |
| NixOS | Start it with `nix-shell -p appimage-run --run "appimage-run Freefall-x86_64.AppImage"` |

It still does not start? `./Freefall-x86_64.AppImage --appimage-extract-and-run` works without FUSE.

GitHub tests all four files on Ubuntu. The other distros are not tested one by one.

### Updates

Freefall looks for a newer version by itself. When there is one, press the update button at the bottom of the sidebar. (On NixOS: download the new file.)

## The two folders

| Folder | What |
| --- | --- |
| [`app`](app) | The app around it: window, server, plugins, import. The guide is [`app/FREEFALL.md`](app/FREEFALL.md) |
| [`web`](web) | What you see. Freefall's own parts are in [`web/apps/web/src/freefall`](web/apps/web/src/freefall) |

How to make a plugin: [`app/apps/desktop/resources/freefall/PLUGINS.md`](app/apps/desktop/resources/freefall/PLUGINS.md).

## Build it yourself (Mac with an Apple chip)

You need the Node version in `app/package.json` (`engines`), pnpm, and Rust with the target `aarch64-apple-darwin`.

```bash
(cd app && pnpm install)
(cd web && pnpm install)
app/scripts/build-freefall.sh
```

This puts Freefall in `/Applications`. It is not signed with a paid certificate, so macOS asks for your permission after every build.

## Branches

| Branch | What |
| --- | --- |
| `main` | What works. Releases are made from here |
| `dev` | Where the work goes. Every push is checked: the code and the tests |

Something bigger gets a branch of its own from `dev`. When it works: into `dev`, and `dev` into `main`.

## License

MIT, see [LICENSE](LICENSE). The license covers the code, not the brand of T3 Tools, Inc.: see [`app/TRADEMARK.md`](app/TRADEMARK.md) and [`web/THIRD-PARTY.md`](web/THIRD-PARTY.md).
