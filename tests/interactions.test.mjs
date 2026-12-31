import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadModule} from './loadModule.mjs';

class Timer {
    get pending() { return Boolean(this.callback); }
    start(_ms, callback) { this.callback = callback; }
    stop() { this.callback = null; }
    fire() { const callback = this.callback; this.stop(); callback?.(); }
}

test('touchpad scroll is scoped to one icon and expires after an idle interval', () => {
    let now = 1000;
    const activated = [];
    const {PreviewController} = loadModule('previewController.js', {
        Main: {activateWindow: win => activated.push(win)},
        GLib: {get_monotonic_time: () => now * 1000},
        Clutter: {EVENT_PROPAGATE: 0, EVENT_STOP: 1,
            ScrollDirection: {UP: 0, LEFT: 1, DOWN: 2, RIGHT: 3, SMOOTH: 4}},
        debug: () => {},
    }, ['PreviewController']);
    const controller = Object.create(PreviewController.prototype);
    Object.assign(controller, {
        _settings: {get_boolean: () => true}, _scrollAccumulator: 0,
        _scrollIcon: null, _lastScrollTime: 0,
        _getWindows: app => [{has_focus: () => false, app}],
    });
    const a = {get_id: () => 'A'}, b = {get_id: () => 'B'};
    const event = delta => ({is_pointer_emulated: () => false,
        get_scroll_direction: () => 4, get_scroll_delta: () => [0, delta]});
    controller._onIconScroll(a, a, event(0.6));
    controller._onIconScroll(b, b, event(0.5));
    assert.equal(activated.length, 0, 'partial scroll must not carry across icons');
    controller._onIconScroll(b, b, event(0.6));
    assert.equal(activated.length, 1);
    controller._onIconScroll(b, b, event(0.7));
    now += 600;
    controller._onIconScroll(b, b, event(0.4));
    assert.equal(activated.length, 1, 'old partial scroll must expire');
});

test('a late windowless media match opens only while the original icon remains hovered', () => {
    const stage = {key_focus: null};
    const {PreviewController} = loadModule('previewController.js', {global: {stage}}, ['PreviewController']);
    const icon = {_delegate: {app: {}}};
    for (const hovered of [icon, null]) {
        let opens = 0;
        const controller = Object.create(PreviewController.prototype);
        Object.assign(controller, {
            _waitingMediaIcon: icon, _mediaRefreshTimer: new Timer(),
            _tracker: {hoveredIcon: hovered}, _getExtras: () => ({player: {}}),
            _open: () => opens++,
        });
        controller._queueMediaRefresh();
        controller._mediaRefreshTimer.fire();
        assert.equal(opens, hovered ? 1 : 0);
    }
});

function touchTracker() {
    let capture;
    let opened = 0;
    const types = {TOUCH_BEGIN: 1, TOUCH_UPDATE: 2, TOUCH_END: 3, TOUCH_CANCEL: 4};
    const signals = new Map();
    let nextId = 0;
    const icon = {
        _delegate: {app: {get_id: () => 'test'}},
        connect: (name, callback) => { signals.set(++nextId, {name, callback}); return nextId; },
        disconnect: id => signals.delete(id),
        fake_release: () => {},
        get_parent: () => container,
    };
    class DashItemContainer {}
    const container = new DashItemContainer();
    const {IconTracker} = loadModule('iconTracker.js', {
        Timer, debug: () => {}, Dash: {DashItemContainer},
        St: {ThemeContext: {get_for_stage: () => ({scale_factor: 1})}},
        Clutter: {EventType: types, EVENT_PROPAGATE: 0, EVENT_STOP: 1},
        global: {stage: {
            connect: (name, callback) => { if (name === 'captured-event') capture = callback; return 1; },
            disconnect: () => {}, get_event_actor: event => event.actor,
        }},
    }, ['IconTracker']);
    const tracker = new IconTracker({
        onPress: () => {}, onIconEnter: () => {}, onIconLeave: () => {},
        onIconLongPress: () => { opened++; return true; },
    });
    const send = (type, x = 0, sequence = 'first') => capture(null, {
        actor: icon, type: () => types[type], get_coords: () => [x, 0],
        get_event_sequence: () => sequence,
    });
    return {tracker, send, opened: () => opened, destroyIcon: () => {
        for (const signal of [...signals.values()])
            if (signal.name === 'destroy') signal.callback();
    }};
}

test('sliding or destroying an icon cancels its pending touch hold', () => {
    for (const cancel of [h => h.send('TOUCH_UPDATE', 30), h => h.destroyIcon()]) {
        const h = touchTracker();
        h.send('TOUCH_BEGIN');
        cancel(h);
        h.tracker._longPress.fire();
        assert.equal(h.opened(), 0);
        h.tracker.destroy();
    }
});

test('small touch motion allows holding; another finger cannot end that hold', () => {
    const h = touchTracker();
    h.send('TOUCH_BEGIN');
    h.send('TOUCH_UPDATE', 5);
    h.send('TOUCH_END', 0, 'other');
    h.tracker._longPress.fire();
    assert.equal(h.opened(), 1);
    assert.equal(h.send('TOUCH_END'), 1, 'the held touch must not activate the dock icon');
    h.tracker.destroy();
});

test('a second finger cancels a pending long press', () => {
    const h = touchTracker();
    h.send('TOUCH_BEGIN');
    h.send('TOUCH_BEGIN', 0, 'other');
    h.tracker._longPress.fire();
    assert.equal(h.opened(), 0);
    h.tracker.destroy();
});
