import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Set DHP_DEBUG=1 in gnome-shell's environment to log what the extension
// detects and decides.
const DEBUG = !!GLib.getenv('DHP_DEBUG');

export function debug(msg) {
    if (DEBUG)
        console.log(`[dock-hover-preview] ${msg}`);
}

export function animationDuration(settings) {
    return St.Settings.get().enable_animations ? settings.get_int('animation-duration') : 0;
}

// Action tooltips share the title tooltip's theme and stay inside the monitor.
export function addTooltip(actor, text, {shouldShow = () => actor.hover || actor.has_key_focus()} = {}) {
    const timer = new Timer();
    let tooltip = null;
    const hide = () => {
        timer.stop();
        if (tooltip) {
            Main.layoutManager.removeChrome(tooltip);
            tooltip.destroy();
            tooltip = null;
        }
    };
    const sync = () => {
        hide();
        if (!actor.reactive || !actor.mapped || !shouldShow())
            return;
        timer.start(500, () => {
            if (!actor.mapped || !shouldShow())
                return;
            const monitor = Main.layoutManager.findMonitorForActor(actor);
            if (!monitor)
                return;
            const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const margin = 8 * scale;
            tooltip = new St.Label({
                style_class: 'dhp-title-tooltip',
                text: typeof text === 'function' ? text() : text,
                reactive: false,
            });
            if (Main.getStyleVariant() === 'light')
                tooltip.add_style_class_name('dhp-light');
            tooltip.clutter_text.line_wrap = true;
            tooltip.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            tooltip.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            Main.layoutManager.addTopChrome(tooltip);
            const [, naturalWidth] = tooltip.get_preferred_width(-1);
            tooltip.width = Math.min(naturalWidth, 480 * scale, monitor.width - 2 * margin);
            const [, height] = tooltip.get_preferred_height(tooltip.width);
            const [x, y] = actor.get_transformed_position();
            const [width, actorHeight] = actor.get_transformed_size();
            const top = y - height - margin;
            tooltip.set_position(
                Math.round(Math.max(monitor.x + margin,
                    Math.min(x + width / 2 - tooltip.width / 2,
                        monitor.x + monitor.width - tooltip.width - margin))),
                Math.round(Math.max(monitor.y + margin,
                    Math.min(top < monitor.y + margin ? y + actorHeight + margin : top,
                        monitor.y + monitor.height - height - margin))));
        });
    };
    actor.connect('notify::hover', sync);
    actor.connect('key-focus-in', sync);
    actor.connect('key-focus-out', sync);
    actor.connect('notify::mapped', hide);
    actor.connect('notify::reactive', hide);
    actor.connect('destroy', hide);
    actor._dhpHideTooltip = hide;
    actor._dhpSyncTooltip = sync;
    return {hide, sync};
}

// St.BoxLayout gained `orientation` in GNOME 48; 47 only has `vertical`.
const HAS_ORIENTATION = St.BoxLayout.find_property('orientation') !== null;

// Constructor properties for a box laid out in `orientation`, whichever
// property this shell version understands.
export function orientationProps(orientation) {
    return HAS_ORIENTATION
        ? {orientation}
        : {vertical: orientation === Clutter.Orientation.VERTICAL};
}

export function setOrientation(box, orientation) {
    if (HAS_ORIENTATION)
        box.orientation = orientation;
    else
        box.vertical = orientation === Clutter.Orientation.VERTICAL;
}

export function isVertical(box) {
    return HAS_ORIENTATION ? box.orientation === Clutter.Orientation.VERTICAL : box.vertical;
}

// A single restartable GLib timeout, so callers don't juggle source ids.
export class Timer {
    constructor() {
        this._id = 0;
    }

    get pending() {
        return this._id !== 0;
    }

    start(ms, callback) {
        this.stop();
        this._id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._id = 0;
            callback();
            return GLib.SOURCE_REMOVE;
        });
    }

    stop() {
        if (this._id) {
            GLib.source_remove(this._id);
            this._id = 0;
        }
    }
}
