// Finds the media player an app is playing on, via GNOME Shell's own MPRIS
// tracker, for the popup's media card.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {playerBelongsToApp} from './mediaMatch.js';

export class MediaSource {
    constructor(onChanged) {
        this._onChanged = onChanged;
        this._pids = new Map(); // bus name -> pid, looked up once per player
        this._watched = new Map();
        this._cancellable = new Gio.Cancellable();
        const messageList = Main.panel.statusArea.dateMenu._messageList;
        // GNOME 48–50 moved media tracking into MessageView. Borrow the
        // shell's existing tracker: creating another one leaves D-Bus watches
        // behind because MprisSource has no public destruction method.
        this._legacy = !messageList._messageView;
        if (!this._legacy) {
            this._source = messageList._messageView._mediaSource;
            this._events = this._source;
            this._events.connectObject(
                'player-added', () => this._syncPlayers(),
                'player-removed', () => this._syncPlayers(), this);
        } else {
            // GNOME 47 represents playable players as message-list children.
            this._source = messageList._mediaSection;
            this._events = this._source._list;
            this._events.connectObject(
                'child-added', () => this._syncPlayers(),
                'child-removed', () => this._syncPlayers(), this);
        }
        this._syncPlayers();
    }

    destroy() {
        this._cancellable.cancel();
        this._events.disconnectObject(this);
        for (const player of this._watched.values())
            player.disconnectObject(this);
        this._watched.clear();
        this._pids.clear();
        // The borrowed source belongs to GNOME Shell and must stay alive.
        this._events = null;
        this._source = null;
        this._cancellable = null;
        this._onChanged = null;
    }

    get _players() {
        if (this._legacy) {
            // GNOME 47 has no canPlay getter; _visible tracks CanPlay, and
            // _playerProxy is cleared before the animated message disappears.
            return [...this._source._players.values()]
                .filter(player => player._visible && player._playerProxy !== null);
        }
        return this._source.players;
    }

    _syncPlayers() {
        const players = this._players;
        let changed = false;
        for (const [name, player] of this._watched) {
            if (!players.includes(player)) {
                player.disconnectObject(this);
                this._watched.delete(name);
                this._pids.delete(name);
                changed = true;
            }
        }
        for (const player of players) {
            if (this._watched.get(player._busName) === player)
                continue;
            this._watched.set(player._busName, player);
            player.connectObject('changed', () => this._onChanged(), this);
            if (this._legacy) {
                player.connectObject('hide', () => this._syncPlayers(),
                    'closed', () => this._syncPlayers(), this);
            }
            this._lookupPid(player);
            changed = true;
        }
        if (changed)
            this._onChanged();
    }

    /**
     * The media player that belongs to `app`, if it's playing or paused.
     *
     * @param {Shell.App} app
     * @returns {Mpris.MprisPlayer|null}
     */
    playerFor(app) {
        this._syncPlayers();
        const info = {desktopId: app.get_id(), pids: app.get_pids()};
        for (const player of this._players) {
            if (!this._pids.has(player._busName))
                this._lookupPid(player);
            const desktopEntry = player.app?.get_id()?.replace(/\.desktop$/, '') ?? null;
            if (playerBelongsToApp({busName: player._busName, desktopEntry, pid: this._pids.get(player._busName)}, info))
                return player;
        }
        return null;
    }

    _lookupPid(player) {
        const busName = player._busName;
        if (this._pids.has(busName))
            return;
        this._pids.set(busName, null);
        Gio.DBus.session.call('org.freedesktop.DBus', '/org/freedesktop/DBus',
            'org.freedesktop.DBus', 'GetConnectionUnixProcessID', new GLib.Variant('(s)', [busName]),
            null, Gio.DBusCallFlags.NONE, -1, this._cancellable, (connection, result) => {
                let reply;
                try {
                    reply = connection.call_finish(result);
                } catch (error) {
                    if (!(error instanceof GLib.Error))
                        throw error;
                    // A cancelled, denied or expired lookup does not prevent name matching.
                    return;
                }
                if (this._watched.get(busName) === player) {
                    this._pids.set(busName, reply.deepUnpack()[0]);
                    this._onChanged();
                }
            });
    }
}
