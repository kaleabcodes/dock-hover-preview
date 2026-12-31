# Contributing

Thanks for helping improve Dock Hover Preview! Bug reports, feature ideas and
pull requests are all welcome.

## Reporting bugs

[Open an issue](https://github.com/kaleabcodes/dock-hover-preview/issues)
with:

- Your GNOME Shell version (`gnome-shell --version`) and dock extension
- Steps to reproduce
- Relevant log output:
  `journalctl -b -o cat _COMM=gnome-shell | grep -i dock-hover`

## Development setup

```bash
git clone https://github.com/kaleabcodes/dock-hover-preview.git
cd dock-hover-preview
./install.sh
```

`install.sh` compiles the settings schema and links the folder into
`~/.local/share/gnome-shell/extensions`, so your edits apply at your next
login.

To test without logging out, run a nested GNOME Shell in a window:

```bash
dbus-run-session gnome-shell --devkit
```

Set `DHP_DEBUG=1` to log hover detection and popup placement:

```bash
DHP_DEBUG=1 dbus-run-session gnome-shell --devkit
```

Run `npm test`, `glib-compile-schemas --strict --dry-run schemas/`, and
`bash -n install.sh pack.sh` before submitting changes. The installer test uses
temporary folders and mocked commands; it never changes your installed extension.

For interaction changes, also check these in a GNOME session:

- Open enough windows to overflow the popup; test wheel, touchpad, arrow
  buttons and keyboard navigation on each dock edge.
- Focus a preview or its close button, then close an earlier window. Focus
  should stay on the same window and action.
- Resize a window and change preview settings while its popup is open.
- Start, change and stop media; controls should follow the playing window.
- Slide away from a touch hold and try multiple fingers; previews must not
  open from a cancelled hold.
- Test light/dark appearance, multiple monitors, scaling, animations disabled,
  and dragging a preview to a workspace (including cancelling the drag).

## Project layout

| File | Purpose |
| --- | --- |
| `extension.js` | When to open/close the preview and peek; which windows to show |
| `iconTracker.js` | Detects which dock icon the pointer is over |
| `previewPopup.js` | The popup: layout, placement next to the icon, animations |
| `windowCard.js` | One window card: header, live thumbnail, click handling |
| `windowPeek.js` | Fades other windows out and back in for peek |
| `util.js` | Debug logging and a timer helper |
| `prefs.js` | Settings window |
| `schemas/` | Settings definitions |
| `stylesheet.css` | Popup styling |

The extension uses only GNOME Shell's own APIs — please keep it independent
of any specific dock extension.

## Pull requests

- Keep changes focused, and match the existing code style
- Release every signal, timer and actor in `disable()` — this is required by
  the [extensions.gnome.org review guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html)
- Test in a nested shell before opening the PR

## Releasing

### Maintainer review and AI assistance

Read the current [EGO review rules](https://gjs.guide/extensions/review-guidelines/review-guidelines.html)
and [GNOME best practices](https://gjs.guide/extensions/review-guidelines/best-practices.html)
before uploading. Technical checks do not establish eligibility or guarantee
acceptance. GNOME requires the submitting developer to understand, explain,
debug and maintain the code.

Development of this version included AI assistance. The maintainer is responsible
for reviewing, understanding and maintaining every submitted file. Temporary
local-use notices are not included in this approved publication build; the build
script itself does not strip notices or certify compliance with EGO policy.

The package intentionally excludes tests, development instructions, installers,
screenshots and other files not needed at runtime. Test the GNOME versions
claimed in `metadata.json`, including disable/re-enable cleanup and pending
media lookups, before submitting. Currently the local runtime checks cover
GNOME 50; older versions have source and mocked compatibility checks.

Pushing a version tag publishes a release:

```bash
git tag v1.6
git push origin v1.6
```

The [Release workflow](.github/workflows/release.yml) checks the sources,
runs the tests, builds the zip, uploads it to extensions.gnome.org and creates a GitHub
release. It can also be run manually from the **Actions** tab.

It requires the repository secrets `EGO_USERNAME` and `EGO_PASSWORD`
(extensions.gnome.org login). Each upload is reviewed on extensions.gnome.org
before users receive it.

To build the zip locally (written to `dist/`):

```bash
./pack.sh          # or ./pack.sh 1.1 to set the version name
```
