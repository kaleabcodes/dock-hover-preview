<div align="center">

<img src="assets/icon.svg" alt="" width="128" height="128">

# Dock Hover Preview

**Live window previews for the GNOME dock.**

Hover a running app in the dock to see its open windows, then switch to one,
peek at it or close it without leaving the dock.

[![GNOME Extensions](https://img.shields.io/badge/GNOME%20Extensions-Dock%20Hover%20Preview-4a86cf.svg?logo=gnome&logoColor=white)](https://extensions.gnome.org/extension/11074/dock-hover-preview/)
[![GNOME Shell 47–50](https://img.shields.io/badge/GNOME%20Shell-47%20%7C%2048%20%7C%2049%20%7C%2050-4a86cf.svg)](#requirements)
[![License: GPL-2.0-or-later](https://img.shields.io/badge/license-GPL--2.0--or--later-blue.svg)](LICENSE)
[![CI](https://github.com/kaleabcodes/dock-hover-preview/actions/workflows/ci.yml/badge.svg)](https://github.com/kaleabcodes/dock-hover-preview/actions/workflows/ci.yml)

[<img src="https://raw.githubusercontent.com/andyholmes/gnome-shell-extensions-badge/master/get-it-on-ego.svg" alt="Get it on GNOME Extensions" height="100">](https://extensions.gnome.org/extension/11074/dock-hover-preview/)

![Window previews above the dock](screenshots/preview.png)

</div>

## Features

**Previews**

- **Live thumbnails** of every window of the hovered app, updated in real time
- **Peek**: rest on a thumbnail to fade out the other windows and see that one in place
- **Full titles**: rest on a cut-off title to read it in a tooltip
- **Scrolling** with the wheel, touchpad, scrollbar or arrow buttons when an app
  has more windows than fit on screen
- **Minimized windows** are dimmed and marked, so you can tell them apart
- **Media controls**: a centered row of previous / play-pause / next buttons
  below the playing window. Players without an open window get a standalone
  card with album art, track title and artist.
- Previews adapt when a window is resized, and keyboard selection stays on
  the same window when another one closes

**Actions**

- Click a preview to switch to that window, click again to minimize it
- Middle-click, or click ×, to close a window
- Drag a preview onto a workspace in the overview to move the window there
- Optionally scroll over a dock icon to cycle through the app's windows

**Fits your desktop**

- Works with **Dash to Dock, Ubuntu Dock and the built-in dash**, on any screen edge
- Follows the **light and dark** system style
- Can show only windows on the **current workspace** or **current monitor**
- Full **keyboard** and **touch screen** support
- Delays, sizes, visible elements, opacity and animations are all adjustable

![Peeking at a window](screenshots/peek.png)

## Installation

### From GNOME Extensions (recommended)

Install it from the [extension's page on extensions.gnome.org](https://extensions.gnome.org/extension/11074/dock-hover-preview/)
using the on/off switch (this needs the GNOME browser integration), or search
for **Dock Hover Preview** in the **Extension Manager** app. Updates are
installed automatically.

### With the install script

```bash
curl -fsSL https://raw.githubusercontent.com/kaleabcodes/dock-hover-preview/main/install.sh | bash
```

Then **log out and back in**. On Wayland, GNOME only loads new or updated
extension code at login. Run the same command again to update.

<details>
<summary>From source</summary>

```bash
git clone https://github.com/kaleabcodes/dock-hover-preview.git
cd dock-hover-preview
./install.sh
```

This links the folder into `~/.local/share/gnome-shell/extensions`, so
`git pull` followed by a new login updates it.

</details>

<details>
<summary>Uninstall</summary>

If you installed from GNOME Extensions, remove it in the **Extensions** or
**Extension Manager** app. If you used the script:

```bash
curl -fsSL https://raw.githubusercontent.com/kaleabcodes/dock-hover-preview/main/install.sh | bash -s -- --uninstall
```

</details>

### Requirements

- **GNOME Shell 47, 48, 49 or 50**, for example Ubuntu 24.10 or newer,
  Fedora 41 or newer, or Debian 13. Check yours with `gnome-shell --version`.
- A dock: Dash to Dock, Ubuntu Dock, or GNOME's own dash (shown in the
  overview). Docks built on GNOME Shell's dash items may work too, but are not
  tested.

## Usage

| Action | Result |
| --- | --- |
| Hover a running app's dock icon | Show its window previews |
| Click a preview | Switch to that window |
| Click the focused window's preview | Minimize it |
| Rest on a preview | Peek at the window in place |
| Rest on a cut-off title | Show the full title |
| Scroll over the previews | Browse windows that don't fit |
| Middle-click a preview, or click × | Close the window |
| Drag a preview | Move the window to a workspace in the overview |
| Scroll over a dock icon | Cycle through the app's windows (off by default) |
| Long-press a dock icon (touch) | Show the previews; a second long-press opens the app menu |

Moving from the icon to the popup has a short grace period, so the previews
stay open while you cross the gap, even diagonally.

### Keyboard

Press **Ctrl+Alt+Tab** and choose **Dock** (or **Dash**) to focus the dock
icons. Then:

| Key | Result |
| --- | --- |
| Arrows along the dock | Move between icons; a running app's previews open after the hover delay |
| Arrow away from the dock (↑ for a bottom dock) | Move into the previews |
| Arrows along the previews, Home, End | Move between previews |
| Enter or Space | Switch to that window |
| Delete | Close the window |
| Tab, Shift+Tab | Move through previews, close buttons and media controls |
| Arrow toward the dock, or Esc | Go back to the dock icon; Esc there closes the previews |

## Settings

Open the **Extensions** app and click the settings button next to Dock Hover
Preview, or run:

```bash
gnome-extensions prefs dock-hover-preview@kaleabcodes.dev
```

The settings window has a search button, and **Reset All Settings** (on the
Appearance page) restores the defaults after asking for confirmation.
Preview size and visibility options update an open popup immediately. Keyboard
and touch instructions are included on the Behavior page. Close, playback and
scroll buttons show tooltips when hovered or focused.

| Page | Setting | Default | What it does |
| --- | --- | --- | --- |
| Behavior | Hover delay | 300 ms | How long to rest on an icon before the previews open |
| | Hide delay | 250 ms | How long the previews stay open after the pointer leaves |
| | Current workspace only | On | Hide windows on other workspaces (when off, they show their workspace number) |
| | Current monitor only | Off | Only show windows on the same screen as the dock |
| | Click focused window to minimize | On | Clicking the active window's preview minimizes it |
| | Middle-click to close | On | Middle-clicking a preview closes the window |
| | Scroll over icon to switch windows | Off | Scrolling over a dock icon cycles through the app's windows |
| | Drag previews to move windows | On | Dragging a preview opens the overview so you can drop the window on a workspace |
| | Peek at window | On | Fade out other windows while resting on a preview |
| | Peek delay | 700 ms | How long to rest on a preview before peeking |
| | Media controls | On | Show playback controls for apps playing media |
| Appearance | Preview width | 240 px | Maximum thumbnail width |
| | Show window titles | On | Title above each thumbnail |
| | Show app icon | On | App icon next to the title |
| | Show close button | On | × button on each preview |
| | Background opacity | 94 % | Opacity of the popup background |
| | Animation duration | 150 ms | Popup and peek animation time; `0` turns them off. Also follows the system animation setting |

<details>
<summary>Screenshot of the settings window</summary>

![Settings window](screenshots/settings.png)

</details>

## Troubleshooting

- **Nothing happens on hover.** Log out and back in after installing or
  updating, then check that the extension is enabled:
  `gnome-extensions info dock-hover-preview@kaleabcodes.dev`
- **An app shows its name tooltip instead of previews.** Previews only appear
  for apps with open windows (or playing media). With **Current workspace
  only** or **Current monitor only** on, windows elsewhere are not counted.
- **Something looks broken.** Check the shell log for errors:
  `journalctl -b -o cat _COMM=gnome-shell | grep -i dock-hover`

Still stuck? [Open an issue](https://github.com/kaleabcodes/dock-hover-preview/issues)
with your GNOME Shell version, your dock and any log output.

## Privacy

The extension runs on your computer and collects no data. Media controls read
the players' standard MPRIS information on your session bus. The only network
access is album art: when a player gives a web address for the cover (Spotify
does), GNOME downloads that image to show it. Turn off **Media controls** to
avoid this.

## Contributing

Bug reports, ideas and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the development setup, tests and
release process.

## License

Released under the [GNU General Public License v2.0 or later](LICENSE).

Made by [Kaleab Tesfaye](https://github.com/kaleabcodes).
