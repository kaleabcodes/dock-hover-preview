import assert from 'node:assert/strict';
import {test} from 'node:test';
import {playingWindowIndex} from '../mediaMatch.js';
import {loadModule} from './loadModule.mjs';

function popupHarness() {
    const stage = {key_focus: null};
    class Actor {
        constructor(params = {}) { Object.assign(this, params); this.children = []; }
        get_children() { return this.children; }
        add_child(child) { this.children.push(child); }
        get_child_at_index(index) { return this.children[index] ?? null; }
        destroy_all_children() { this.children = []; }
        connect() {}
        contains(actor) { return this === actor || this.children.some(child => child.contains(actor)); }
        grab_key_focus() { stage.key_focus = this; }
        has_allocation() { return true; }
    }
    class WindowCard extends Actor {
        constructor(params) {
            super({window: params.win, can_focus: true});
            this.add_child(new Actor({name: 'close-window', can_focus: true, reactive: true}));
        }
    }
    const {PreviewPopup} = loadModule('previewPopup.js', {
        GObject: {TYPE_OBJECT: 0, registerClass: (_params, klass) => klass},
        St: {BoxLayout: Actor, ThemeContext: {get_for_stage: () => ({scale_factor: 1})}},
        Main: {layoutManager: {findMonitorForActor: () => ({width: 1280, height: 800})}},
        global: {stage, compositor: {get_laters: () => ({add: () => 1})}},
        Meta: {LaterType: {BEFORE_REDRAW: 0}},
        isVertical: () => false, WindowCard, playingWindowIndex,
    }, ['PreviewPopup']);
    const popup = Object.create(PreviewPopup.prototype);
    Object.assign(popup, {
        _cards: new Actor(), _scroll: {}, _extras: {player: null},
        _settings: {get_int: () => 240, get_boolean: () => false},
        _scrollBack: new Actor(), _scrollForward: new Actor(),
        _clearCardHover() {}, _cancelScrollIntoView() {}, _cancelDestroyCards() {},
        _syncScrollbar() {}, _reposition() {}, _scrollIntoView() {},
        contains(actor) { return actor === this || this._cards.contains(actor); },
        grab_key_focus() { stage.key_focus = this; },
    });
    return {popup, stage, WindowCard};
}

const win = title => ({get_title: () => title, has_focus: () => false});

test('rebuilding cards preserves the selected window and focused close button', () => {
    for (const control of [null, 'close-window']) {
        const {popup, stage} = popupHarness();
        const a = win('A'), b = win('B'), c = win('C');
        popup.setWindows([a, b, c]);
        popup.focusCard(1, control);
        popup.setWindows([b, c]);
        const selected = popup._cards.get_child_at_index(0);
        assert.equal(selected.window, b);
        assert.equal(stage.key_focus, control ? selected.children[0] : selected);
    }
});

test('closing the selected window falls back to its neighbor', () => {
    const {popup, stage} = popupHarness();
    const a = win('A'), b = win('B'), c = win('C');
    popup.setWindows([a, b, c]);
    popup.focusCard(1);
    popup.setWindows([a, c]);
    assert.equal(stage.key_focus.window, c);
});

test('media controls move to the playing window without rebuilding on unrelated player updates', () => {
    const {popup} = popupHarness();
    const a = win('Alpha — Player'), b = win('Beta — Player');
    const player = {trackTitle: 'Alpha'};
    popup.setWindows([a, b], {player});
    assert.equal(popup._playerWindow, a);
    const firstCard = popup._cards.children[0];
    popup.syncMedia(player);
    assert.equal(popup._cards.children[0], firstCard, 'same attachment must preserve actors');
    player.trackTitle = 'Beta';
    popup.syncMedia(player);
    assert.equal(popup._playerWindow, b);
    assert.notEqual(popup._cards.children[0], firstCard);
    popup.syncMedia(null);
    assert.equal(popup._playerWindow, null);
});
