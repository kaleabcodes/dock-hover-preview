import assert from 'node:assert/strict';
import {test} from 'node:test';
import {playerBelongsToApp} from '../mediaMatch.js';
import {loadModule} from './loadModule.mjs';

class Emitter {
    handlers = new Map();
    connectObject(...args) {
        const owner = args.pop();
        for (let i = 0; i < args.length; i += 2)
            this.handlers.set(args[i], {callback: args[i + 1], owner});
    }
    disconnectObject(owner) {
        for (const [name, handler] of this.handlers)
            if (handler.owner === owner) this.handlers.delete(name);
    }
    emit(name) { this.handlers.get(name)?.callback(this); }
}

class BusError extends Error {}

function mediaHarness(legacy = false) {
    const replies = [];
    let changes = 0;
    let cancelled = false;
    class Source extends Emitter { players = []; }
    const source = legacy ? {_players: new Map(), _list: new Emitter()} : new Source();
    const events = legacy ? source._list : source;
    const shellOwner = {};
    events.connectObject('shell-event', () => {}, shellOwner);
    const connection = {
        call: (...args) => replies.push(reply => args.at(-1)(connection, reply)),
        call_finish: reply => { if (reply instanceof Error) throw reply; return reply; },
    };
    const {MediaSource} = loadModule('contentSources.js', {
        Gio: {_promisify() { throw Error('must not modify shared GI prototypes'); },
            Cancellable: class { cancel() { cancelled = true; } }, DBusCallFlags: {NONE: 0},
            DBus: {session: connection}},
        GLib: {Variant: class {}, Error: BusError},
        Main: {panel: {statusArea: {dateMenu: {_messageList: legacy
            ? {_mediaSection: source} : {_messageView: {_mediaSource: source}}}}}},
        playerBelongsToApp,
    }, ['MediaSource']);
    const media = new MediaSource(() => changes++);
    const player = () => Object.assign(new Emitter(), {
        _busName: 'org.mpris.MediaPlayer2.unrelated', app: null,
        _visible: true, _playerProxy: {},
    });
    return {media, source, events, player, replies, changes: () => changes,
        cancelled: () => cancelled};
}

test('media changes and async PID matching notify the controller', async () => {
    const h = mediaHarness();
    const player = h.player();
    h.media._source.players = [player];
    h.media._source.emit('player-added');
    const app = {get_id: () => 'test.app.desktop', get_pids: () => [42]};
    assert.equal(h.media.playerFor(app), null);
    h.replies[0]({deepUnpack: () => [42]});
    await new Promise(setImmediate);
    assert.equal(h.media.playerFor(app), player);
    const before = h.changes();
    player.emit('changed');
    assert.equal(h.changes(), before + 1);
    h.media._source.players = [];
    h.media._source.emit('player-removed');
    assert.equal(h.media.playerFor(app), null);
    assert.equal(player.handlers.size, 0);
    h.media.destroy();
    assert.equal(h.events.handlers.size, 1, 'only the shell-owned handler should remain');
    assert.equal(h.events.handlers.has('shell-event'), true);
    assert.equal(h.cancelled(), true);
});

test('old PID replies cannot overwrite a restarted player or notify after destruction', async () => {
    const h = mediaHarness();
    h.media._source.players = [h.player()];
    h.media._source.emit('player-added');
    h.media._source.players = [];
    h.media._source.emit('player-removed');
    h.media._source.players = [h.player()];
    h.media._source.emit('player-added');
    h.replies[0]({deepUnpack: () => [10]});
    await new Promise(setImmediate);
    assert.equal(h.media._pids.get('org.mpris.MediaPlayer2.unrelated'), null);
    h.media.destroy();
    const before = h.changes();
    h.replies[1]({deepUnpack: () => [20]});
    await new Promise(setImmediate);
    assert.equal(h.changes(), before);
    assert.equal(h.media._pids.size, 0);
});

test('GNOME 47 discovers players through shell signals without relying on canPlay', () => {
    const h = mediaHarness(true);
    const player = h.player();
    h.media._source._players.set(player._busName, player);
    h.events.emit('child-added');
    assert.equal(h.media._watched.size, 1);
    player._visible = false;
    player.emit('hide');
    assert.equal(h.media._watched.size, 0);
    h.media.destroy();
    assert.equal(h.events.handlers.size, 1);
    assert.equal(h.source._players.get(player._busName), player, 'borrowed shell state must stay intact');
});

test('a failed PID lookup leaves desktop-entry matching available', () => {
    const h = mediaHarness();
    const player = h.player();
    player.app = {get_id: () => 'test.app.desktop'};
    h.source.players = [player];
    h.events.emit('player-added');
    h.replies[0](new BusError('player exited or bus denied the request'));
    assert.equal(h.media.playerFor({get_id: () => 'test.app.desktop', get_pids: () => []}), player);
    h.media.destroy();
});

test('PID callback does not suppress programming errors', () => {
    const h = mediaHarness();
    h.source.players = [h.player()];
    h.events.emit('player-added');
    assert.throws(() => h.replies[0](new TypeError('invalid callback result')), TypeError);
    h.media.destroy();
});

test('animation duration follows the system setting as well as extension preferences', () => {
    let enabled = true;
    const {animationDuration} = loadModule('util.js', {
        GLib: {getenv: () => null},
        St: {BoxLayout: {find_property: () => true},
            Settings: {get: () => ({enable_animations: enabled})}},
    }, ['animationDuration']);
    const settings = {get_int: () => 250};
    assert.equal(animationDuration(settings), 250);
    enabled = false;
    assert.equal(animationDuration(settings), 0);
});
