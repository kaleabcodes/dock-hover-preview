import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const AUTHOR = 'Kaleab Tesfaye';
const EMAIL = 'kaleabcodes@gmail.com';
const WEBSITE = 'https://kaleabcodes.dev';

export default class DockHoverPreviewPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        // Keep the settings object alive as long as the window.
        window._settings = settings;
        window.search_enabled = true;

        window.add(this._behaviorPage(settings));
        window.add(this._appearancePage(settings, window));
        window.add(this._aboutPage(window));
    }

    _behaviorPage(settings) {
        const page = new Adw.PreferencesPage({
            title: 'Behavior',
            icon_name: 'preferences-system-symbolic',
        });

        const timing = new Adw.PreferencesGroup({title: 'Timing'});
        timing.add(spinRow(settings, 'hover-delay', 'Hover delay',
            'Milliseconds to rest on an icon before the preview opens', 0, 2000, 50));
        timing.add(spinRow(settings, 'hide-delay', 'Hide delay',
            'Milliseconds the preview stays open after the pointer leaves', 0, 2000, 50));
        page.add(timing);

        const windows = new Adw.PreferencesGroup({title: 'Windows'});
        windows.add(switchRow(settings, 'current-workspace-only', 'Current workspace only',
            'Otherwise windows on other workspaces are shown with their workspace number'));
        windows.add(switchRow(settings, 'current-monitor-only', 'Current monitor only',
            'Only show windows on the screen containing the hovered dock icon'));
        windows.add(switchRow(settings, 'click-focused-minimizes', 'Click focused window to minimize',
            'Clicking the preview of the window that already has focus minimizes it'));
        windows.add(switchRow(settings, 'middle-click-close', 'Middle-click to close',
            'Middle-clicking a preview closes that window'));
        windows.add(switchRow(settings, 'scroll-cycles-windows', 'Scroll over icon to switch windows',
            'Scrolling the wheel over a running app\'s dock icon activates its next or previous window'));
        windows.add(switchRow(settings, 'drag-to-workspace', 'Drag previews to move windows',
            'Dragging a preview opens the overview, where it can be dropped on a workspace'));
        page.add(windows);

        const peek = new Adw.PreferencesGroup({
            title: 'Peek',
            description: 'Rest on a preview to fade out other windows and see it in place',
        });
        peek.add(switchRow(settings, 'peek-on-hover', 'Peek at window', null));
        const peekDelay = spinRow(settings, 'peek-delay', 'Peek delay',
            'Milliseconds to rest on a preview before peeking', 0, 3000, 50);
        settings.bind('peek-on-hover', peekDelay, 'sensitive', Gio.SettingsBindFlags.GET);
        peek.add(peekDelay);
        page.add(peek);

        const content = new Adw.PreferencesGroup({title: 'Media'});
        content.add(switchRow(settings, 'show-media-controls', 'Media controls',
            'Album art and play/pause/next for apps playing music or video, even with no window open'));
        page.add(content);

        const help = new Adw.PreferencesGroup({
            title: 'Keyboard & Touch',
            description: 'Press Ctrl+Alt+Tab and choose Dock or Dash to focus the dock icons.',
        });
        help.add(new Adw.ActionRow({
            title: 'Open and browse previews',
            subtitle: 'Press the arrow away from the dock to enter previews. Use arrows, Home and End to choose a window.',
        }));
        help.add(new Adw.ActionRow({
            title: 'Switch, close and return',
            subtitle: 'Enter switches windows. Delete closes a window. Tab reaches buttons. Escape returns to the dock.',
        }));
        help.add(new Adw.ActionRow({
            title: 'Touch screen',
            subtitle: 'Hold a dock icon to open previews. Tap outside to dismiss. Moving your finger cancels a pending hold.',
        }));
        page.add(help);

        return page;
    }

    _appearancePage(settings, window) {
        const page = new Adw.PreferencesPage({
            title: 'Appearance',
            icon_name: 'applications-graphics-symbolic',
        });

        const preview = new Adw.PreferencesGroup({title: 'Previews'});
        preview.add(spinRow(settings, 'preview-size', 'Preview width',
            'Maximum width of each window thumbnail, in pixels', 100, 480, 10));
        preview.add(switchRow(settings, 'show-titles', 'Show window titles', null));
        preview.add(switchRow(settings, 'show-app-icon', 'Show app icon', null));
        preview.add(switchRow(settings, 'show-close-button', 'Show close button', null));
        page.add(preview);

        const style = new Adw.PreferencesGroup({title: 'Style'});
        style.add(spinRow(settings, 'background-opacity', 'Background opacity',
            'Popup background opacity, in percent', 0, 100, 5));
        style.add(spinRow(settings, 'animation-duration', 'Animation duration',
            'Milliseconds for popup and peek animations; 0 turns them off. Also follows the system animation setting.', 0, 500, 25));
        page.add(style);

        const reset = new Adw.PreferencesGroup();
        const resetRow = new Adw.ButtonRow({title: 'Reset All Settings'});
        resetRow.add_css_class('destructive-action');
        resetRow.connect('activated', () => {
            const dialog = new Adw.AlertDialog({
                heading: 'Reset all settings?',
                body: 'Your preview appearance and behavior will return to their defaults.',
                close_response: 'cancel',
                default_response: 'cancel',
            });
            dialog.add_response('cancel', 'Cancel');
            dialog.add_response('reset', 'Reset All Settings');
            dialog.set_response_appearance('reset', Adw.ResponseAppearance.DESTRUCTIVE);
            dialog.connect('response', (_, response) => {
                if (response === 'reset') {
                    for (const key of settings.settings_schema.list_keys())
                        settings.reset(key);
                }
            });
            dialog.present(window);
        });
        reset.add(resetRow);
        page.add(reset);

        return page;
    }

    _aboutPage(window) {
        const page = new Adw.PreferencesPage({
            title: 'About',
            icon_name: 'help-about-symbolic',
        });

        const info = new Adw.PreferencesGroup({
            title: this.metadata.name,
            description: this.metadata.description,
        });
        info.add(new Adw.ActionRow({
            title: 'Version',
            subtitle: this.metadata['version-name'] ?? `${this.metadata.version ?? ''}`,
        }));
        info.add(new Adw.ActionRow({title: 'Author', subtitle: AUTHOR}));
        page.add(info);

        const links = new Adw.PreferencesGroup({title: 'Contact'});
        links.add(linkRow(window, 'Website', WEBSITE, WEBSITE));
        links.add(linkRow(window, 'Source code', this.metadata.url, this.metadata.url));
        links.add(linkRow(window, 'Email', EMAIL, `mailto:${EMAIL}`));
        page.add(links);

        return page;
    }
}

function linkRow(window, title, subtitle, uri) {
    const row = new Adw.ActionRow({title, subtitle, activatable: true});
    row.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
    row.connect('activated', () => new Gtk.UriLauncher({uri}).launch(window, null, null));
    return row;
}

function spinRow(settings, key, title, subtitle, min, max, step) {
    const row = Adw.SpinRow.new_with_range(min, max, step);
    row.set_title(title);
    if (subtitle)
        row.set_subtitle(subtitle);
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function switchRow(settings, key, title, subtitle) {
    const row = new Adw.SwitchRow({title});
    if (subtitle)
        row.set_subtitle(subtitle);
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}
