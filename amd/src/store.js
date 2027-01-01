// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * The document model of one page: elements, local changes waiting to be sent, undo history and derived data.
 *
 * @module     mod_collabwhiteboard/store
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {uid, aabb, anchor, elbow, union} from 'mod_collabwhiteboard/geom';

export const wins = (a, b) => a.v > b.v || (a.v === b.v && a.n > b.n);
const nonce = () => 1 + Math.floor(Math.random() * 2147483000);
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/**
 * The data of an element. Lines and strokes always get a list of points, even if it is empty.
 *
 * @param {Object} r Raw row.
 * @returns {Object}
 */
const wireData = (r) => {
    const d = (r.d && !Array.isArray(r.d)) ? r.d : {};
    return ['line', 'pen'].includes(r.t) && !Array.isArray(d.pts) ? Object.assign({}, d, {pts: []}) : d;
};

/**
 * Normalises a row that came from the server.
 *
 * @param {Object} r Raw row.
 * @returns {Object}
 */
export const fromWire = (r) => ({
    id: r.id, t: r.t, d: wireData(r), z: r.z || 0, u: r.u || 0, v: r.v || 0, n: r.n || 0,
    x: r.x ? 1 : 0, p: r.p ? 1 : 0, l: r.l ? 1 : 0,
});

export class Doc {
    /**
     * Creates the document of a page.
     *
     * @param {number} pageid Page id.
     * @param {number} me Id of the current user.
     */
    constructor(pageid, me) {
        this.pageid = pageid;
        this.me = me;
        this.rev = 0;
        this.els = new Map();
        this.server = new Map();
        this.pending = new Map();
        this.listeners = new Set();
        this.undoStack = [];
        this.redoStack = [];
        this.tx = null;
        this.zmax = Date.now() * 1000;
        this.zmin = this.zmax;
        this._order = null;
        this._derived = null;
        this.loaded = false;
    }

    /**
     * Subscribes to changes.
     *
     * @param {function(Object)} fn Called with {ids, remote, refused}.
     * @returns {function()} Unsubscribe.
     */
    on(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    emit(ids, remote, refused = false) {
        this._order = null;
        this._derived = null;
        this.listeners.forEach((fn) => fn({ids, remote, refused}));
    }

    get(id) {
        const r = this.els.get(id);
        return r && !r.x ? r : null;
    }

    /**
     * Live elements in drawing order.
     *
     * @returns {Object[]}
     */
    list() {
        if (!this._order) {
            this._order = [...this.els.values()].filter((r) => !r.x).sort((a, b) => (a.z - b.z) || (a.id < b.id ? -1 : 1));
        }
        return this._order;
    }

    count() {
        return this.list().length;
    }

    /**
     * Votes per target, comments and replies, rebuilt after any change.
     *
     * @returns {{votes: Map, replies: Map}}
     */
    derived() {
        if (!this._derived) {
            const votes = new Map();
            const replies = new Map();
            for (const r of this.list()) {
                if (r.t === 'vote' && r.d.ta) {
                    if (!votes.has(r.d.ta)) {
                        votes.set(r.d.ta, []);
                    }
                    votes.get(r.d.ta).push(r.u);
                } else if (r.t === 'reply' && r.d.pa) {
                    if (!replies.has(r.d.pa)) {
                        replies.set(r.d.pa, []);
                    }
                    replies.get(r.d.pa).push(r);
                }
            }
            this._derived = {votes, replies};
        }
        return this._derived;
    }

    /**
     * Path points of a line after binding to shapes and routing.
     *
     * @param {Object} row Line row.
     * @returns {number[][]}
     */
    path(row) {
        const flat = row.d.pts || [];
        let pts = [];
        for (let i = 0; i + 1 < flat.length; i += 2) {
            pts.push([flat[i], flat[i + 1]]);
        }
        if (pts.length < 2) {
            return pts;
        }
        const s = row.d.bs ? this.get(row.d.bs) : null;
        const e = row.d.be ? this.get(row.d.be) : null;
        if (s && s.t !== 'line') {
            const next = e && e.t !== 'line' ? this.center(e) : pts[1];
            pts[0] = anchor(s, next[0], next[1]);
        }
        if (e && e.t !== 'line') {
            const prev = s && s.t !== 'line' ? this.center(s) : pts[pts.length - 2];
            pts[pts.length - 1] = anchor(e, prev[0], prev[1]);
        }
        if (row.d.rt === 'elbow' && pts.length === 2) {
            pts = elbow(pts[0], pts[1]);
        } else if (row.d.rt === 'curved' && pts.length === 2) {
            const [a, b] = pts;
            const mx = (a[0] + b[0]) / 2;
            const my = (a[1] + b[1]) / 2;
            const nx = -(b[1] - a[1]) * 0.22;
            const ny = (b[0] - a[0]) * 0.22;
            const cx = mx + nx;
            const cy = my + ny;
            pts = [];
            for (let i = 0; i <= 20; i++) {
                const t = i / 20;
                const k = 1 - t;
                pts.push([k * k * a[0] + 2 * k * t * cx + t * t * b[0], k * k * a[1] + 2 * k * t * cy + t * t * b[1]]);
            }
        }
        return pts;
    }

    center(row) {
        const b = aabb(row);
        return [b.x + b.w / 2, b.y + b.h / 2];
    }

    /**
     * Bounds of any element, with bound connectors resolved.
     *
     * @param {Object} row Element row.
     * @returns {{x:number,y:number,w:number,h:number}}
     */
    bounds(row) {
        if (row.t === 'line') {
            const pts = this.path(row);
            if (!pts.length) {
                return {x: 0, y: 0, w: 0, h: 0};
            }
            const xs = pts.map((p) => p[0]);
            const ys = pts.map((p) => p[1]);
            const x = Math.min(...xs);
            const y = Math.min(...ys);
            return {x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y};
        }
        if (!row._b) {
            Object.defineProperty(row, '_b', {value: aabb(row), enumerable: false, writable: true});
        }
        return row._b;
    }

    contentBounds() {
        return union(this.list().filter((r) => r.t !== 'vote' && r.t !== 'reply').map((r) => this.bounds(r)));
    }

    // -------------------------------------------------------------------- local changes

    /**
     * Groups the changes made until end() into one undo step.
     */
    begin() {
        if (!this.tx) {
            this.tx = new Map();
        }
        this.txDepth = (this.txDepth || 0) + 1;
    }

    end() {
        this.txDepth = Math.max(0, (this.txDepth || 1) - 1);
        if (this.txDepth > 0 || !this.tx) {
            return;
        }
        const changes = [];
        for (const [id, c] of this.tx) {
            const same = JSON.stringify(c.before) === JSON.stringify(c.after);
            if (!same) {
                changes.push({id, before: c.before, after: c.after});
            }
        }
        this.tx = null;
        if (changes.length) {
            this.undoStack.push(changes);
            if (this.undoStack.length > 200) {
                this.undoStack.shift();
            }
            this.redoStack = [];
        }
    }

    snapshot(row) {
        return row && !row.x ? {t: row.t, d: clone(row.d), z: row.z, l: row.l, p: row.p} : null;
    }

    record(id, before) {
        if (this.tx) {
            const row = this.els.get(id);
            const entry = this.tx.get(id);
            if (!entry) {
                this.tx.set(id, {before, after: this.snapshot(row)});
            } else {
                entry.after = this.snapshot(row);
            }
        }
    }

    /**
     * Writes a new local version of an element and queues it.
     *
     * @param {string} id Element id.
     * @param {Object} next Fields of the new row (t, d, z, x, l, p).
     * @param {boolean} silent Do not notify.
     * @returns {Object|null} The row, null when somebody else has removed the element in the meantime.
     */
    write(id, next, silent = false) {
        const old = this.els.get(id);
        if (!next.t && (!old || (old.x && !next.x))) {
            return null;
        }
        const before = this.snapshot(old);
        const row = {
            id, t: next.t ?? old.t, d: next.d ?? old.d, z: next.z ?? old.z, u: old ? old.u : this.me,
            v: old ? old.v + 1 : 1, n: nonce(), x: next.x ?? 0, p: next.p ?? (old ? old.p : 0), l: next.l ?? (old ? old.l : 0),
        };
        this.els.set(id, row);
        this.pending.set(id, row);
        this.zmax = Math.max(this.zmax, row.z);
        this.zmin = Math.min(this.zmin, row.z);
        this.record(id, before);
        if (!silent) {
            this.emit([id], false);
        }
        return row;
    }

    create(type, data, opts = {}) {
        const id = opts.id || uid();
        this.zmax += 1;
        const z = opts.z ?? (opts.back ? --this.zmin : this.zmax);
        return this.write(id, {t: type, d: data, z, p: opts.p || 0, l: 0});
    }

    patch(id, changes, silent = false) {
        const old = this.get(id);
        if (!old) {
            return null;
        }
        const d = Object.assign({}, old.d, changes);
        for (const k of Object.keys(d)) {
            if (d[k] === undefined || d[k] === null) {
                delete d[k];
            }
        }
        return this.write(id, {d}, silent);
    }

    setMeta(id, meta) {
        return this.write(id, meta);
    }

    remove(id) {
        const old = this.get(id);
        if (!old) {
            return;
        }
        const next = this.write(id, {d: {}, x: 1}, true);
        next.x = 1;
        this.emit([id], false);
    }

    front(id) {
        this.zmax += 1;
        this.write(id, {z: this.zmax});
    }

    back(id) {
        this.zmin -= 1;
        this.write(id, {z: this.zmin});
    }

    undo() {
        const step = this.undoStack.pop();
        if (!step) {
            return false;
        }
        const redo = [];
        this.suspend = true;
        for (const c of step) {
            const now = this.snapshot(this.els.get(c.id));
            redo.push({id: c.id, before: c.after, after: c.before});
            this.applySnapshot(c.id, c.before, now);
        }
        this.suspend = false;
        this.redoStack.push(redo);
        this.emit(step.map((c) => c.id), false);
        return true;
    }

    redo() {
        const step = this.redoStack.pop();
        if (!step) {
            return false;
        }
        const undo = [];
        this.suspend = true;
        for (const c of step) {
            const now = this.snapshot(this.els.get(c.id));
            undo.push({id: c.id, before: c.after, after: c.before});
            this.applySnapshot(c.id, c.before, now);
        }
        this.suspend = false;
        this.undoStack.push(undo);
        this.emit(step.map((c) => c.id), false);
        return true;
    }

    applySnapshot(id, snap, current) {
        if (!snap) {
            if (current) {
                this.write(id, {d: {}, x: 1}, true);
            }
            return;
        }
        this.write(id, {t: snap.t, d: clone(snap.d), z: snap.z, l: snap.l, p: snap.p, x: 0}, true);
    }

    // -------------------------------------------------------------------- server changes

    /**
     * Forgets what the server sent, so that the next call loads the page again. Unsent changes stay.
     *
     * @param {number} me New id of the current user.
     */
    restart(me) {
        this.me = me;
        this.rev = 0;
        this.els = new Map(this.pending);
        this.server.clear();
        this.loaded = false;
        this.emit([], true);
    }

    /**
     * Applies rows from the server.
     *
     * @param {Object[]} rows Wire rows.
     * @param {boolean} full True to forget everything first. Unsent changes stay.
     * @returns {string[]} Ids that changed.
     */
    applyServer(rows, full = false) {
        const changed = [];
        if (full) {
            this.els = new Map(this.pending);
            this.server.clear();
        }
        for (const wire of rows) {
            const r = fromWire(wire);
            this.server.set(r.id, r);
            const local = this.els.get(r.id);
            if (local && !wins(r, local)) {
                continue;
            }
            this.pending.delete(r.id);
            this.els.set(r.id, r);
            this.zmax = Math.max(this.zmax, r.z);
            this.zmin = Math.min(this.zmin, r.z);
            changed.push(r.id);
        }
        this.loaded = true;
        if (changed.length || full) {
            this.emit(changed, true);
        }
        return changed;
    }

    /**
     * Up to a number of changes to send.
     *
     * @param {number} limit Maximum count.
     * @param {number} room Most characters of all changes together. The server refuses larger requests.
     * @returns {Object[]}
     */
    takePending(limit = 300, room = 250000) {
        const ops = [];
        let size = 0;
        for (const r of this.pending.values()) {
            const op = {id: r.id, t: r.t, d: r.x ? {} : r.d, z: r.z, v: r.v, n: r.n, x: r.x, l: r.l, p: r.p};
            size += JSON.stringify(op).length;
            if (ops.length > 0 && size > room) {
                break;
            }
            ops.push(op);
            if (ops.length >= limit) {
                break;
            }
        }
        return ops;
    }

    ack(sent) {
        for (const op of sent) {
            const cur = this.pending.get(op.id);
            if (cur && cur.v === op.v && cur.n === op.n) {
                this.pending.delete(op.id);
            }
        }
    }

    /**
     * Drops a refused change and goes back to what the server has.
     *
     * @param {string} id Element id.
     */
    revert(id) {
        this.pending.delete(id);
        const s = this.server.get(id);
        if (s) {
            this.els.set(id, s);
        } else {
            this.els.delete(id);
        }
        this.emit([id], true, true);
    }
}
