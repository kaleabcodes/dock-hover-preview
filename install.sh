#!/usr/bin/env bash
# Installs Dock Hover Preview for the current user.
#
# From GitHub (downloads the latest version and installs a copy):
#   curl -fsSL https://raw.githubusercontent.com/kaleabcodes/dock-hover-preview/main/install.sh | bash
#
# From a clone (links the folder, so edits apply at your next login):
#   ./install.sh
#
# Uninstall (either way):
#   ./install.sh --uninstall
#   curl -fsSL https://raw.githubusercontent.com/kaleabcodes/dock-hover-preview/main/install.sh | bash -s -- --uninstall
set -euo pipefail

REPO=kaleabcodes/dock-hover-preview
BRANCH=main
UUID=dock-hover-preview@kaleabcodes.dev
EXT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
DEST="$EXT_DIR/$UUID"
FILES=(extension.js prefs.js iconTracker.js previewPopup.js previewGeometry.js windowCard.js contentCards.js contentSources.js mediaMatch.js
       windowPeek.js previewController.js util.js stylesheet.css metadata.json LICENSE)

# Adds or removes the extension in GNOME's list of enabled extensions, so
# it's on (or off) from the next login without needing the shell running.
set_enabled() {
    local current
    current=$(gsettings get org.gnome.shell enabled-extensions)
    gsettings set org.gnome.shell enabled-extensions "$(python3 - "$current" "$UUID" "$1" <<'PY'
import ast, sys
raw, uuid, enable = sys.argv[1], sys.argv[2], sys.argv[3] == "on"
raw = raw.removeprefix("@as ")
items = [i for i in ast.literal_eval(raw) if i != uuid]
if enable:
    items.append(uuid)
print(repr(items))
PY
)"
}

if [[ "${1:-}" == "--uninstall" ]]; then
    gnome-extensions disable "$UUID" 2>/dev/null || true
    set_enabled off
    rm -rf "$DEST"
    echo "Removed $UUID. Log out and back in to finish."
    exit 0
fi

mkdir -p "$EXT_DIR"
TMP=$(mktemp -d "$EXT_DIR/.dock-hover-preview.XXXXXX")
cleanup() {
    local status=$?
    if [[ $status -ne 0 && ( -e "$TMP/previous" || -L "$TMP/previous" ) ]]; then
        rm -rf -- "$DEST"
        mv -- "$TMP/previous" "$DEST"
        echo "Installation failed; restored the previous version." >&2
    fi
    rm -rf -- "$TMP"
    return "$status"
}
trap cleanup EXIT

# Running from a clone: link it for development.
SRC=$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" 2>/dev/null && pwd -P || true)
if [[ -n "$SRC" && -f "$SRC/metadata.json" && -f "$SRC/extension.js" ]]; then
    for file in "${FILES[@]}"; do
        if [[ ! -f "$SRC/$file" ]]; then
            echo "Missing source file: $file" >&2
            exit 1
        fi
    done
    glib-compile-schemas --strict "$SRC/schemas"
    ln -s "$SRC" "$TMP/new"
else
    # Piped from curl: download the latest code and install a copy.
    mkdir "$TMP/source"
    echo "Downloading $REPO ($BRANCH)..."
    curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$BRANCH" |
        tar -xz -C "$TMP/source" --strip-components=1

    mkdir -p "$TMP/new/schemas"
    for f in "${FILES[@]}"; do
        cp "$TMP/source/$f" "$TMP/new/"
    done
    cp "$TMP/source"/schemas/*.gschema.xml "$TMP/new/schemas/"
    glib-compile-schemas --strict "$TMP/new/schemas"
fi

python3 - "$TMP/new/metadata.json" "$UUID" <<'PY'
import json, sys
with open(sys.argv[1]) as source:
    metadata = json.load(source)
if metadata.get("uuid") != sys.argv[2]:
    raise SystemExit("Downloaded extension has an unexpected UUID")
PY

if [[ -e "$DEST" || -L "$DEST" ]]; then
    mv -- "$DEST" "$TMP/previous"
fi
mv -T -- "$TMP/new" "$DEST"
set_enabled on
# Takes effect now if GNOME already knows the extension (e.g. an update).
gnome-extensions enable "$UUID" 2>/dev/null || true

echo "Installed to $DEST"
echo "Done. Log out and back in to start Dock Hover Preview."
echo "Settings: gnome-extensions prefs $UUID"
