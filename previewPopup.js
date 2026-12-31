import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {MediaCard} from './contentCards.js';
import {playingWindowIndex} from './mediaMatch.js';
import {inTravelCorridor} from './previewGeometry.js';
import {addTooltip, animationDuration, debug, isVertical, setOrientation} from './util.js';
import {WindowCard} from './windowCard.js';

const SLIDE_DISTANCE = 8;
const DARK_BACKGROUND = [28, 28, 30];
const LIGHT_BACKGROUND = [250, 250, 251];
const GAP_FROM_ICON = 8;
const SCREEN_FRACTION = 0.9; // how much of the screen edge the popup may use
const REFOCUS_TIMEOUT_US = 1000 * 1000;

/**
 * @typedef {object} Extras
 * @property {object|null} player   MPRIS player to show controls for
 */

// The floating box of window cards shown next to a dock icon. It only knows
// how to draw windows and where to sit; when to show or hide it is decided
// by the extension.
export const PreviewPopup = GObject.registerClass({
    Signals: {
        // The hovered card's window, or null when no card is hovered.
        'card-hover-changed': {param_types: [GObject.TYPE_OBJECT]},
        // A card was clicked and its window activated or minimized.
        'window-activated': {},
        // A card is being dragged (to a workspace in the overview), and
        // the drag is over. The cards stay alive while one is dragged.
        'window-drag-begin': {},
        'window-drag-end': {},
    },
}, class PreviewPopup extends St.BoxLayout {
    constructor(settings) {
        super({
            style_class: 'dhp-popup',
            reactive: true,
            track_hover: true,
            visible: false,
        });
        this._settings = settings;
        this._icon = null;
        this._app = null;
        this._lastIcon = null;
        this._extras = {player: null};
        this._windows = [];
        this._playerWindow = null;
        this._maxCardsLength = 0;
        this._side = St.Side.BOTTOM;
        this._cards = new St.BoxLayout({style_class: 'dhp-cards'});
        this._scroll = new St.ScrollView({
            child: this._cards,
            enable_mouse_scrolling: false,
            overlay_scrollbars: false,
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.NEVER,
        });
        this._scrollBack = this._scrollButton(-1);
        this._scrollForward = this._scrollButton(1);
        this.add_child(this._scrollBack);
        this.add_child(this._scroll);
        this.add_child(this._scrollForward);
        this._scroll.connect('scroll-event', (_, event) => this._onScroll(event));
        for (const adjustment of [this._scroll.hadjustment, this._scroll.vadjustment]) {
            adjustment.connectObject('notify::value', () => {
                this._clearCardHover();
                this._syncScrollButtons();
                const focus = global.stage.key_focus;
                if (focus && this.contains(focus)) {
                    if (focus instanceof WindowCard)
                        focus.syncTitleTooltip();
                    else
                        focus._dhpSyncTooltip?.();
                }
            }, 'notify::upper', () => this._syncScrollButtons(),
            'notify::page-size', () => this._syncScrollButtons(), this);
        }
        // Key presses bubble up here from the focused card.
        this.connect('key-press-event', (_, event) => this._onKeyPress(event));

        // The real size is only known after the first layout (styles,
        // fonts), so re-place the popup whenever its allocation changes.
        this.connect('notify::allocation', () => {
            if (this._icon)
                this._reposition();
        });

        const settingsId = settings.connect('changed::background-opacity',
            () => this._syncBackground());
        settings.connectObject('changed::animation-duration', () => this._syncAnimation(), this);
        St.Settings.get().connectObject('notify::enable-animations', () => this._syncAnimation(), this);
        this._syncAnimation();
        this._syncBackground();
        this._scrollLater = 0;
        this._repositionLater = 0;
        this._destroyCardsLater = 0;
        this._dragging = false;
        this._hiddenForDrag = false;
        this._refocus = null; // {index, until} after closing a window with Delete
        this.connect('destroy', () => {
            settings.disconnect(settingsId);
            this._cancelScrollIntoView();
            this._cancelReposition();
            this._cancelDestroyCards();
        });
    }

    get isOpen() {
        return this.visible && this._icon !== null;
    }

    get icon() {
        return this._icon;
    }

    get windowCount() {
        return this._windows.length;
    }

    // Track text updates itself; rebuild only when controls change owner.
    syncMedia(player) {
        if (player !== this._extras.player || playingWindow(this._windows, player) !== this._playerWindow)
            this.setWindows(this._windows, {player});
    }

    /**
     * @param {Extras} [extras]  media controls
     */
    open(icon, app, windows, extras = {player: null}) {
        const wasOpen = this.isOpen;
        this._syncBackground(); // picks up a light/dark switch since last time
        this._icon = icon;
        this._app = app;
        this._side = getDockSide(icon);
        setOrientation(this._cards, this._side === St.Side.LEFT || this._side === St.Side.RIGHT
            ? Clutter.Orientation.VERTICAL
            : Clutter.Orientation.HORIZONTAL);
        setOrientation(this, isVertical(this._cards)
            ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL);
        this._scrollBack.child.icon_name = isVertical(this._cards) ? 'pan-up-symbolic' : 'pan-start-symbolic';
        this._scrollForward.child.icon_name = isVertical(this._cards) ? 'pan-down-symbolic' : 'pan-end-symbolic';

        if (!wasOpen || this._lastIcon !== icon) {
            this._scroll.hadjustment.value = 0;
            this._scroll.vadjustment.value = 0;
        }
        this._lastIcon = icon;

        this.setWindows(windows, extras);

        this.remove_all_transitions();
        // Stay above the dock, which may have been re-added after us.
        this.get_parent().set_child_above_sibling(this, null);
        this.reactive = true;
        this.show();

        const duration = animationDuration(this._settings);
        if (wasOpen || duration === 0) {
            // Moving between icons: jump straight to the new spot.
            this.opacity = 255;
            this.translation_x = this.translation_y = 0;
            return;
        }

        const [dx, dy] = slideOffset(this._side);
        this.opacity = 0;
        this.translation_x = dx;
        this.translation_y = dy;
        this.ease({
            opacity: 255,
            translation_x: 0,
            translation_y: 0,
            duration,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    /**
     * @param {Meta.Window[]} windows
     * @param {Extras} [extras]
     */
    setWindows(windows, extras = this._extras) {
        this._extras = extras;
        this._clearCardHover();
        // Preserve the selected window and action, even if earlier cards close.
        const focusedIndex = this._focusedCardIndex();
        const focusedWindow = focusedIndex >= 0 ? this._cards.get_child_at_index(focusedIndex).window : null;
        const focusedControl = global.stage.key_focus?.name;
        const hadFocus = Boolean(global.stage.key_focus && this.contains(global.stage.key_focus));
        const focusedScrollButton = [this._scrollBack, this._scrollForward].includes(global.stage.key_focus)
            ? global.stage.key_focus : null;
        if (hadFocus)
            this.grab_key_focus();
        this._cancelScrollIntoView();
        this._cancelDestroyCards();
        this._cards.destroy_all_children();
        this._windows = [...windows];

        const monitor = Main.layoutManager.findMonitorForActor(this._icon);
        const vertical = isVertical(this._cards);
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        // CSS lengths are logical pixels; monitor geometry is in stage pixels.
        // Bound both dimensions, including unusually tall media cards.
        const maxWidth = Math.max(1, Math.floor(monitor.width * SCREEN_FRACTION / scale - 20 - (vertical ? 0 : 64)));
        const maxHeight = Math.max(1, Math.floor(monitor.height * SCREEN_FRACTION / scale - 20 - (vertical ? 64 : 0)));
        this._scroll.style = `max-width: ${maxWidth}px; max-height: ${maxHeight}px;`;
        this._maxCardsLength = (vertical ? maxHeight : maxWidth) * scale;
        // With windows, the controls go inside the playing window's card;
        // only an app with no windows gets a separate media card.
        this._playerWindow = playingWindow(windows, extras.player);
        // The setting is in logical pixels; on X11 HiDPI the stage is scaled.
        const previewWidth = Math.max(1, Math.min(this._settings.get_int('preview-size') * scale,
            monitor.width * SCREEN_FRACTION - 40 * scale,
            (monitor.height * SCREEN_FRACTION - 140 * scale) / 0.66));
        const draggable = this._settings.get_boolean('drag-to-workspace');

        windows.forEach(win => {
            const card = new WindowCard({
                win,
                app: this._app,
                maxWidth: previewWidth,
                settings: this._settings,
                onActivated: () => this.emit('window-activated'),
                player: win === this._playerWindow ? extras.player : null,
                draggable,
            });
            card.connect('notify::hover', () =>
                this.emit('card-hover-changed', card.hover ? win : null));
            card.connect('drag-begin', () => {
                this._dragging = true;
                this.emit('window-drag-begin');
            });
            card.connect('drag-end', () => {
                this._dragging = false;
                this.emit('window-drag-end');
                // The popup got out of the way for the drag (staying
                // mapped: unmapping the dragged card breaks the drag).
                // Now it can really close; the dragged card is destroyed
                // a frame later, once the drag code is done with it.
                if (this._hiddenForDrag) {
                    this._hiddenForDrag = false;
                    this.hide();
                    this.reactive = true;
                    this._destroyCardsSoon();
                }
            });
            // A card focused from the keyboard behaves like a hovered one.
            card.connect('key-focus-in', () => {
                this._scrollIntoView(card);
                card.syncTitleTooltip(); // scrolling hid it
                this.emit('card-hover-changed', win);
            });
            card.connect('key-focus-out', () => this.emit('card-hover-changed', null));
            this._cards.add_child(card);
        });

        if (extras.player && windows.length === 0)
            this._cards.add_child(new MediaCard(extras.player));

        this._syncScrollbar();
        this._reposition();
        // Sizes are only right once the new cards are styled, and cards
        // the same size as the last ones don't change the popup's size, so
        // notify::size wouldn't re-place it. Check both before drawing.
        if (!this._repositionLater) {
            this._repositionLater = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                // The dock icon can still be awaiting its first allocation,
                // even when the popup itself has already been laid out.
                if (this._icon && (!this.has_allocation() || !this._icon.has_allocation()))
                    return GLib.SOURCE_CONTINUE;
                this._repositionLater = 0;
                if (this._icon) {
                    this._syncScrollbar();
                    this._reposition();
                }
                return GLib.SOURCE_REMOVE;
            });
        }
        if (focusedScrollButton?.visible && focusedScrollButton.reactive) {
            focusedScrollButton.grab_key_focus();
        } else if (hadFocus) {
            const survivingIndex = windows.indexOf(focusedWindow);
            this.focusCard(survivingIndex >= 0 ? survivingIndex : Math.max(0, focusedIndex), focusedControl);
        }
    }

    // Gives keyboard focus to a card (clamped to the ones there are).
    focusCard(index, control = null) {
        const cards = this._cards.get_children();
        if (cards.length === 0)
            return;
        const card = cards[clamp(index, 0, cards.length - 1)];
        if (control) {
            const find = actor => {
                if (actor.name === control && actor.can_focus && actor.reactive)
                    return actor;
                for (const child of actor.get_children()) {
                    const found = find(child);
                    if (found)
                        return found;
                }
                return null;
            };
            const button = find(card);
            if (button) {
                this._scrollIntoView(card);
                button.grab_key_focus();
                return;
            }
        }
        // The standalone media card isn't focusable itself; its buttons are.
        if (card.can_focus)
            card.grab_key_focus();
        else
            card.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
    }

    // Closing a window from the keyboard can hand focus to another window,
    // which takes it away from the popup. Takes it back for the card now in
    // the closed one's place; returns whether it did.
    reclaimKeyFocus() {
        const refocus = this._refocus;
        this._refocus = null;
        if (!this.isOpen || !refocus || GLib.get_monotonic_time() > refocus.until)
            return false;
        this.focusCard(refocus.index);
        return true;
    }

    // Shows the scrollbar only when the cards don't fit: St's AUTOMATIC
    // policy showed one even when they fitted exactly (GNOME 50).
    _syncScrollbar() {
        const vertical = isVertical(this._cards);
        const [, length] = vertical
            ? this._cards.get_preferred_height(-1)
            : this._cards.get_preferred_width(-1);
        const policy = length > this._maxCardsLength ? St.PolicyType.AUTOMATIC : St.PolicyType.NEVER;
        this._scroll.hscrollbar_policy = vertical ? St.PolicyType.NEVER : policy;
        this._scroll.vscrollbar_policy = vertical ? policy : St.PolicyType.NEVER;
        this._scrollBack.visible = this._scrollForward.visible = length > this._maxCardsLength;
        this._syncScrollButtons();
    }

    _scrollButton(direction) {
        const button = new St.Button({
            style_class: 'dhp-scroll-button',
            accessible_name: direction < 0 ? 'Previous windows' : 'More windows',
            can_focus: true,
            track_hover: true,
            visible: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({icon_name: direction < 0 ? 'pan-start-symbolic' : 'pan-end-symbolic'}),
        });
        button.connect('clicked', () => {
            const adjustment = isVertical(this._cards) ? this._scroll.vadjustment : this._scroll.hadjustment;
            this._scrollBy(direction * Math.max(120, adjustment.page_size * 0.8));
        });
        addTooltip(button, button.accessible_name);
        return button;
    }

    _syncScrollButtons() {
        const adjustment = isVertical(this._cards) ? this._scroll.vadjustment : this._scroll.hadjustment;
        this._scrollBack.reactive = adjustment.value > adjustment.lower + 1;
        this._scrollForward.reactive = adjustment.value < adjustment.upper - adjustment.page_size - 1;
        for (const button of [this._scrollBack, this._scrollForward]) {
            button.can_focus = button.reactive;
            button.opacity = button.reactive ? 255 : 80;
        }
    }

    _scrollBy(delta) {
        const adjustment = isVertical(this._cards) ? this._scroll.vadjustment : this._scroll.hadjustment;
        adjustment.value = clamp(adjustment.value + delta,
            adjustment.lower, Math.max(adjustment.lower, adjustment.upper - adjustment.page_size));
    }

    _cancelScrollIntoView() {
        if (this._scrollLater) {
            global.compositor.get_laters().remove(this._scrollLater);
            this._scrollLater = 0;
        }
    }

    _cancelReposition() {
        if (this._repositionLater) {
            global.compositor.get_laters().remove(this._repositionLater);
            this._repositionLater = 0;
        }
    }

    _destroyCardsSoon() {
        if (this._destroyCardsLater)
            return;
        this._destroyCardsLater = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._destroyCardsLater = 0;
            if (!this.visible && !this._dragging)
                this._finishClose();
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelDestroyCards() {
        if (this._destroyCardsLater) {
            global.compositor.get_laters().remove(this._destroyCardsLater);
            this._destroyCardsLater = 0;
        }
    }

    _focusedCardIndex() {
        const focus = global.stage.key_focus;
        return focus ? this._cards.get_children().findIndex(card => card.contains(focus)) : -1;
    }

    // Arrows along the popup move between cards, the arrow toward the dock
    // or Escape goes back to the icon, Tab moves through the buttons,
    // Delete closes the window. Enter and Space are handled by the card.
    _onKeyPress(event) {
        const key = event.get_key_symbol();
        const index = this._focusedCardIndex();
        const vertical = isVertical(this._cards);
        const rtl = !vertical && this._cards.get_text_direction() === Clutter.TextDirection.RTL;
        const previous = vertical ? Clutter.KEY_Up : rtl ? Clutter.KEY_Right : Clutter.KEY_Left;
        const next = vertical ? Clutter.KEY_Down : rtl ? Clutter.KEY_Left : Clutter.KEY_Right;

        switch (key) {
        case previous:
            this.focusCard(index - 1);
            break;
        case next:
            this.focusCard(index + 1);
            break;
        case Clutter.KEY_Home:
            this.focusCard(0);
            break;
        case Clutter.KEY_End:
            this.focusCard(this._cards.get_n_children() - 1);
            break;
        case Clutter.KEY_Escape:
        case keyTowardDock(this._side):
            this._icon?.grab_key_focus();
            break;
        case Clutter.KEY_Tab:
        case Clutter.KEY_ISO_Left_Tab: {
            const focus = global.stage.key_focus;
            const backward = key === Clutter.KEY_ISO_Left_Tab ||
                (event.get_state() & Clutter.ModifierType.SHIFT_MASK) !== 0;
            this.navigate_focus(focus === this ? null : focus,
                backward ? St.DirectionType.TAB_BACKWARD : St.DirectionType.TAB_FORWARD, true);
            break;
        }
        case Clutter.KEY_Delete:
        case Clutter.KEY_KP_Delete: {
            const card = this._cards.get_child_at_index(index);
            if (card instanceof WindowCard) {
                this._refocus = {index, until: GLib.get_monotonic_time() + REFOCUS_TIMEOUT_US};
                card.closeWindow();
            }
            break;
        }
        default:
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    // Scrolls just enough to show a card, e.g. one reached with the arrows.
    _scrollIntoView(card) {
        this._cancelScrollIntoView();
        if (!card.has_allocation()) {
            // Freshly rebuilt cards aren't laid out yet.
            this._scrollLater = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                this._scrollLater = 0;
                if (card.has_allocation())
                    this._scrollIntoView(card);
                return GLib.SOURCE_REMOVE;
            });
            return;
        }
        const vertical = isVertical(this._cards);
        const adjustment = vertical ? this._scroll.vadjustment : this._scroll.hadjustment;
        const box = card.get_allocation_box();
        const [start, end] = vertical ? [box.y1, box.y2] : [box.x1, box.x2];
        if (start < adjustment.value)
            adjustment.value = start;
        else if (end > adjustment.value + adjustment.page_size)
            adjustment.value = end - adjustment.page_size;
    }

    // Gets out of the way of a card drag without unmapping it: hiding the
    // popup mid-drag would break the drag's grab. drag-end really closes it.
    hideForDrag() {
        this._clearCardHover();
        this._icon = null;
        this._app = null;
        this.remove_all_transitions();
        this._hiddenForDrag = true;
        this.reactive = false;
        this.opacity = 0;
    }

    close(animate = true) {
        if (this._hiddenForDrag)
            return;
        this._clearCardHover();
        if (!this.visible)
            return;

        // A hidden card must not keep receiving keys.
        const focus = global.stage.key_focus;
        if (focus && this.contains(focus))
            global.stage.set_key_focus(null);

        this._icon = null;
        this._app = null;
        this.remove_all_transitions();

        const duration = animationDuration(this._settings);
        if (!animate || duration === 0) {
            this._finishClose();
            return;
        }

        const [dx, dy] = slideOffset(this._side);
        this.ease({
            opacity: 0,
            translation_x: dx,
            translation_y: dy,
            duration,
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onStopped: isFinished => {
                // A reopen during the fade cancels this transition.
                if (isFinished)
                    this._finishClose();
            },
        });
    }

    _finishClose() {
        this._cancelScrollIntoView();
        this._cancelReposition();
        this.hide();
        this._cards.destroy_all_children();
        this._windows = [];
        this._extras = {player: null};
        this._playerWindow = null;
        this._refocus = null;
    }

    _clearCardHover() {
        const hideActions = actor => {
            actor._dhpHideTooltip?.();
            for (const child of actor.get_children())
                hideActions(child);
        };
        hideActions(this);
        for (const card of this._cards.get_children()) {
            if (card instanceof WindowCard)
                card.hideTitleTooltip();
        }
        this.emit('card-hover-changed', null);
    }

    _onScroll(event) {
        if (event.is_pointer_emulated())
            return Clutter.EVENT_STOP;
        let delta;
        switch (event.get_scroll_direction()) {
        case Clutter.ScrollDirection.UP:
        case Clutter.ScrollDirection.LEFT:
            delta = -1;
            break;
        case Clutter.ScrollDirection.DOWN:
        case Clutter.ScrollDirection.RIGHT:
            delta = 1;
            break;
        case Clutter.ScrollDirection.SMOOTH: {
            const [dx, dy] = event.get_scroll_delta();
            delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
            break;
        }
        default:
            return Clutter.EVENT_PROPAGATE;
        }
        this._scrollBy(delta * 60);
        return Clutter.EVENT_STOP;
    }

    pointerInTravelCorridor(x, y) {
        if (!this.isOpen)
            return false;
        const [ix, iy] = this._icon.get_transformed_position();
        const [iw, ih] = this._icon.get_transformed_size();
        const [px, py] = this.get_transformed_position();
        const [pw, ph] = this.get_transformed_size();
        const side = {
            [St.Side.TOP]: 'top', [St.Side.BOTTOM]: 'bottom',
            [St.Side.LEFT]: 'left', [St.Side.RIGHT]: 'right',
        }[this._side];
        return inTravelCorridor({x, y}, {x: ix, y: iy, width: iw, height: ih},
            {x: px, y: py, width: pw, height: ph}, side,
            12 * St.ThemeContext.get_for_stage(global.stage).scale_factor);
    }

    // The background is inline so "background-opacity" can apply. The
    // "dhp-light" class and the background color are switched together on
    // every open; GNOME doesn't always reload extension stylesheets after a
    // theme change, so stylesheet-light.css can't be relied on.
    _syncBackground() {
        const light = Main.getStyleVariant() === 'light';
        if (light)
            this.add_style_class_name('dhp-light');
        else
            this.remove_style_class_name('dhp-light');

        const alpha = this._settings.get_int('background-opacity') / 100;
        const [r, g, b] = light ? LIGHT_BACKGROUND : DARK_BACKGROUND;
        this.style = `background-color: rgba(${r}, ${g}, ${b}, ${alpha});`;
    }

    _syncAnimation() {
        if (animationDuration(this._settings) === 0)
            this.add_style_class_name('dhp-no-animation');
        else
            this.remove_style_class_name('dhp-no-animation');
    }

    _reposition() {
        const icon = this._icon;
        const monitor = Main.layoutManager.findMonitorForActor(icon);
        const [ix, iy] = icon.get_transformed_position();
        const [iw, ih] = icon.get_transformed_size();
        const [, , width, height] = this.get_preferred_size();
        // Newly added or disappearing dock icons may not have a valid
        // transform yet. In particular, never feed NaN back into layout.
        if (![ix, iy, iw, ih, width, height].every(Number.isFinite))
            return;

        let x, y;
        switch (this._side) {
        case St.Side.TOP:
            x = ix + iw / 2 - width / 2;
            y = iy + ih + GAP_FROM_ICON;
            break;
        case St.Side.LEFT:
            x = ix + iw + GAP_FROM_ICON;
            y = iy + ih / 2 - height / 2;
            break;
        case St.Side.RIGHT:
            x = ix - width - GAP_FROM_ICON;
            y = iy + ih / 2 - height / 2;
            break;
        default:
            x = ix + iw / 2 - width / 2;
            y = iy - height - GAP_FROM_ICON;
        }

        x = clamp(x, monitor.x, monitor.x + monitor.width - width);
        y = clamp(y, monitor.y, monitor.y + monitor.height - height);
        this.set_position(Math.round(x), Math.round(y));
        debug(`popup ${Math.round(width)}x${Math.round(height)} at ${Math.round(x)},${Math.round(y)}`);
    }
});

function playingWindow(windows, player) {
    if (!player)
        return null;
    const index = playingWindowIndex(windows.map(win => win.get_title() ?? ''), player.trackTitle,
        windows.findIndex(win => win.has_focus()));
    return windows[index] ?? null;
}

// Which screen edge the dock is on, judged by the edge nearest the icon.
function getDockSide(icon) {
    const monitor = Main.layoutManager.findMonitorForActor(icon);
    const [ix, iy] = icon.get_transformed_position();
    const [iw, ih] = icon.get_transformed_size();
    const distances = [
        [St.Side.BOTTOM, monitor.y + monitor.height - (iy + ih)],
        [St.Side.TOP, iy - monitor.y],
        [St.Side.LEFT, ix - monitor.x],
        [St.Side.RIGHT, monitor.x + monitor.width - (ix + iw)],
    ];
    distances.sort((a, b) => a[1] - b[1]);
    return distances[0][0];
}

// The arrow key pointing from the dock toward its popup, and back.
export function keyIntoPopup(icon) {
    return {
        [St.Side.TOP]: Clutter.KEY_Down,
        [St.Side.LEFT]: Clutter.KEY_Right,
        [St.Side.RIGHT]: Clutter.KEY_Left,
    }[getDockSide(icon)] ?? Clutter.KEY_Up;
}

function keyTowardDock(side) {
    return {
        [St.Side.TOP]: Clutter.KEY_Up,
        [St.Side.LEFT]: Clutter.KEY_Left,
        [St.Side.RIGHT]: Clutter.KEY_Right,
    }[side] ?? Clutter.KEY_Down;
}

// The popup slides in from the dock's direction.
function slideOffset(side) {
    switch (side) {
    case St.Side.TOP:
        return [0, -SLIDE_DISTANCE];
    case St.Side.LEFT:
        return [-SLIDE_DISTANCE, 0];
    case St.Side.RIGHT:
        return [SLIDE_DISTANCE, 0];
    default:
        return [0, SLIDE_DISTANCE];
    }
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
}
