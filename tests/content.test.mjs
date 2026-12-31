// Run with: npm test
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {playerBelongsToApp, playingWindowIndex} from '../mediaMatch.js';
import {loadModule} from './loadModule.mjs';

test('media players match their app', () => {
    const spotify = {desktopId: 'com.spotify.Client.desktop', pids: [10]};
    const brave = {desktopId: 'com.brave.Browser.desktop', pids: [20]};
    assert.ok(playerBelongsToApp({busName: 'org.mpris.MediaPlayer2.spotify', desktopEntry: null, pid: null}, spotify));
    assert.ok(playerBelongsToApp({busName: 'org.mpris.MediaPlayer2.x', desktopEntry: 'com.spotify.Client', pid: null}, spotify));
    assert.ok(playerBelongsToApp({busName: 'org.mpris.MediaPlayer2.brave.instance55', desktopEntry: null, pid: null}, brave));
    assert.ok(playerBelongsToApp({busName: 'org.mpris.MediaPlayer2.chromium.instance1', desktopEntry: null, pid: 20}, brave));
    assert.ok(!playerBelongsToApp({busName: 'org.mpris.MediaPlayer2.spotify', desktopEntry: null, pid: null}, brave));
    assert.ok(!playerBelongsToApp({busName: 'org.mpris.MediaPlayer2.instance9', desktopEntry: null, pid: null}, brave));
});

function controlsHarness(compact) {
    class Actor {
        constructor(params = {}) { Object.assign(this, params); this.children = []; this.clutter_text = {}; this.signals = {}; }
        add_child(child) { this.children.push(child); }
        connect(name, callback) { this.signals[name] = callback; }
        add_style_class_name() {}
    }
    const {MediaControls} = loadModule('contentCards.js', {
        GObject: {registerClass: klass => klass},
        St: {BoxLayout: Actor, Bin: Actor, Icon: Actor, Label: Actor, Button: Actor},
        Gio: {ThemedIcon: class {}}, Pango: {EllipsizeMode: {END: 0}},
        Clutter: {Orientation: {HORIZONTAL: 0, VERTICAL: 1}, ActorAlign: {CENTER: 0}},
        orientationProps: orientation => ({orientation}), addTooltip() {},
    }, ['MediaControls']);
    let changed;
    const calls = [];
    const player = {
        status: 'Playing', canGoPrevious: true, canGoNext: true,
        connectObject: (_signal, callback) => { changed = callback; },
        previous: () => calls.push('previous'), playPause: () => calls.push('playPause'), next: () => calls.push('next'),
    };
    for (const [key, value] of Object.entries({trackTitle: 'Test track', trackArtists: ['Test artist'], trackCoverUrl: ''})) {
        Object.defineProperty(player, key, {get: () => {
            assert.equal(compact, false, 'window controls must not read or load track details');
            return value;
        }});
    }
    return {controls: new MediaControls(player, {compact}), player, calls, changed: () => changed()};
}

test('window media row contains playback buttons only and stays functional on player changes', () => {
    const {controls, player, calls, changed} = controlsHarness(true);
    assert.equal(controls.children.length, 1);
    assert.equal(controls._art, null);
    assert.equal(controls._title, null);
    const buttons = controls.children[0].children;
    assert.equal(buttons.length, 3);
    buttons.forEach(button => button.signals.clicked());
    assert.deepEqual(calls, ['previous', 'playPause', 'next']);
    player.status = 'Paused';
    player.canGoNext = false;
    changed();
    assert.equal(controls._playPause.accessible_name, 'Play');
    assert.equal(controls._playPause.child.icon_name, 'media-playback-start-symbolic');
    assert.equal(controls._next.reactive, false);
    assert.equal(controls._next.can_focus, false);
});

test('standalone media controls retain album art and track information', () => {
    const {controls} = controlsHarness(false);
    assert.equal(controls.children.length, 3);
    assert.ok(controls._art);
    assert.equal(controls._title.text, 'Test track');
    assert.equal(controls._artist.text, 'Test artist');
});

test('media controls go in the playing window, else the focused one', () => {
    const titles = ['Downloads', 'Astrid S - Breathe - VLC media player'];
    assert.equal(playingWindowIndex(titles, 'Breathe', -1), 1);
    assert.equal(playingWindowIndex(titles, 'breathe', 0), 1, 'title match beats focus');
    assert.equal(playingWindowIndex(titles, 'Other Song', 0), 0);
    assert.equal(playingWindowIndex(titles, '', 1), 1);
    assert.equal(playingWindowIndex(titles, 'Other', -1), 0);
    assert.equal(playingWindowIndex([], 'x', -1), -1);
});
