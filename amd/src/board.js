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
 * The board controller: wires the canvas, the tools, the sync loop and the interface together.
 *
 * @module     mod_collabwhiteboard/board
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable max-depth, no-nested-ternary */

/* eslint-disable max-len */

import {Renderer} from 'mod_collabwhiteboard/draw';
import {Doc} from 'mod_collabwhiteboard/store';
import {Tools} from 'mod_collabwhiteboard/tools';
import {Sync} from 'mod_collabwhiteboard/sync';
import * as Api from 'mod_collabwhiteboard/api';
import * as G from 'mod_collabwhiteboard/geom';
import {UI} from 'mod_collabwhiteboard/ui';
import Config from 'core/config';
import {LOST, SIGNED_OUT} from 'mod_collabwhiteboard/request';
import {cut, makeT, once, store, webUrl} from 'mod_collabwhiteboard/util';

const SKETCH_FONTS = ['sans', 'hand', 'serif', 'mono'];
void SKETCH_FONTS;

export class Board {
    /**
     * @param {HTMLElement} root Mount point.
     * @param {Object} cfg Configuration from the server.
     */
    constructor(root, cfg) {
        this.root = root;
        this.cfg = cfg;
        this.t = makeT(cfg.strings || {});
        this.set = Object.assign({}, cfg.set);
        this.caps = cfg.caps;
        this.me = cfg.me;
        this.users = {};
        this.users[cfg.me.id] = {n: cfg.me.name, c: cfg.me.color};
        this.pages = cfg.pages.slice();
        this.prefs = Object.assign({wheel: 'pan', snap: false, guides: true, board: 'auto', cursors: true, authors: true, minimap: true, quickAdd: true},
            store.get('prefs', {}));
        this.style = Object.assign({st: '#1e1e1e', fl: 'transparent', sw: 2, ds: 'solid', rg: 0, op: 100, fs: 20, ff: 'sans', co: '#fff176',
            ea: 'arrow', sa: 'none', rt: 'straight', marker: '#ffd43b'}, store.get('style', {}));
        this.stamp = store.get('stamp', '👍');
        this.tool = 'select';
        this.docs = new Map();
        this.doc = null;
        this.outEvents = [];
        this.laserBuf = [];
        this.trail = [];
        this.cursor = null;
        this.hand = false;
        this.presenting = false;
        this.following = 0;
        this.idle = false;
        this.lastInput = Date.now();
        this.people = new Map();
        this.status = 'connecting';
        this.seenEvents = new Set();
        this.dirtyWarn = false;
        this.uploads = new Set();
        this.pageAction = once((...args) => this.changePages(...args));
    }

    async start() {
        const root = this.root;
        root.innerHTML = '';
        root.setAttribute('tabindex', '-1');
        const canvas = document.createElement('canvas');
        canvas.className = 'cwb-canvas';
        canvas.setAttribute('aria-label', this.cfg.name);
        root.appendChild(canvas);
        this.canvas = canvas;
        const labels = {timesup: this.t('timesup'), paused: this.t('paused'), running: this.t('running')};
        this.R = new Renderer(canvas, {labels});
        this.R.mediaUrl = this.cfg.mediaurl;
        this.R.me = this.me.id;
        this.R.users = this.users;
        this.R.now = () => this.sync.serverNow();
        const baseDraw = this.R.draw.bind(this.R);
        this.R.draw = (ts) => {
            this.stepPeople();
            baseDraw(ts);
        };
        this.sync = new Sync({
            doc: () => this.doc,
            presence: () => this.presenceData(),
            takeEvents: () => this.takeEvents(),
            restoreEvents: (list) => {
                this.outEvents = list.concat(this.outEvents);
            },
            onResult: (res, doc) => this.onResult(res, doc),
            onRejected: (list) => this.onRejected(list),
            onPageGone: (doc) => this.pageGone(doc),
            onStatus: (state, detail) => this.onStatus(state, detail),
        }, this.cfg);
        this.sync.offset = this.cfg.now - Date.now() / 1000;
        this.ui = new UI(this);
        this.tools = new Tools(this, canvas);
        this.ui.build();
        this.applyAppearance();
        const initial = this.pages.find((p) => p.id === store.get('page_' + this.cfg.boardid, 0)) || this.pages[0];
        this.openPage(initial.id, true);
        this.watchResize();
        this.watchActivity();
        this.sync.start();
        window.addEventListener('beforeunload', (e) => {
            if (this.hasUnsent()) {
                e.preventDefault();
                e.returnValue = '';
            }
        });
        window.addEventListener('pagehide', () => this.leave());
    }

    leave() {
        if (this.left) {
            return;
        }
        this.left = true;
        this.sync.stop();
    }

    watchResize() {
        const fit = () => {
            this.R.resize();
            this.ui.layout();
        };
        if (window.ResizeObserver) {
            new ResizeObserver(fit).observe(this.root);
        } else {
            window.addEventListener('resize', fit);
        }
        fit();
    }

    watchActivity() {
        const touch = () => {
            this.lastInput = Date.now();
            this.idle = false;
        };
        ['pointermove', 'keydown', 'pointerdown', 'wheel'].forEach((n) => this.root.addEventListener(n, touch, {passive: true}));
        setInterval(() => {
            this.idle = document.hidden || Date.now() - this.lastInput > 90000;
        }, 5000);
    }

    // ----------------------------------------------------------- permissions

    get manage() {
        return !!this.caps.manage;
    }

    /**
     * Whether the current user may change an element.
     *
     * @param {Object} row Element.
     * @returns {boolean}
     */
    can(row) {
        if (!this.caps.draw) {
            return false;
        }
        if (this.manage) {
            return true;
        }
        if (this.set.lk || this.set.em === 2 || row.l) {
            return false;
        }
        return this.set.em === 0 || row.u === this.me.id;
    }

    /**
     * Whether the current user may add an element of a type.
     *
     * @param {string} type Element type.
     * @returns {boolean}
     */
    canCreate(type) {
        if (!this.caps.draw) {
            return false;
        }
        if (['comment', 'reply', 'vote'].includes(type) && !this.set.lk) {
            return true;
        }
        if (this.manage) {
            return true;
        }
        if (this.set.lk || this.set.em === 2) {
            return false;
        }
        return !this.doc || this.doc.count() < this.cfg.maxelements;
    }

    get readOnly() {
        return !this.canCreate('rect');
    }

    // ----------------------------------------------------------- pages and documents

    openPage(id, first = false) {
        let doc = this.docs.get(id);
        if (!doc) {
            doc = new Doc(id, this.me.id);
            this.docs.set(id, doc);
        }
        if (this.doc === doc) {
            return;
        }
        if (this.doc) {
            this.ui.finishEdit();
            this.tools.cancelDrag();
        }
        this.R.state.selection.clear();
        this.R.state.editing = null;
        if (this.unsub) {
            this.unsub();
        }
        this.doc = doc;
        this.R.doc = doc;
        this.unsub = doc.on((ev) => this.docChanged(ev));
        if (!doc.view) {
            doc.view = {x: -200, y: -150, z: 1};
            doc.fresh = true;
        }
        Object.assign(this.R.view, doc.view);
        this.R.invalidate();
        store.set('page_' + this.cfg.boardid, id);
        this.ui.pageChanged();
        this.ui.selectionChanged();
        if (!first) {
            this.sync.schedule(0);
        }
    }

    /**
     * Whether a page has changes that the server does not have yet.
     *
     * @returns {boolean}
     */
    hasUnsent() {
        return this.pages.some((page) => this.docs.has(page.id) && this.docs.get(page.id).pending.size > 0);
    }

    async switchPage(id) {
        if (!this.doc || id === this.doc.pageid) {
            return;
        }
        Object.assign(this.doc.view, this.R.view);
        this.ui.finishEdit();
        // A picture belongs to the page on which it was placed.
        await Promise.allSettled([...this.uploads]);
        await this.sync.flush();
        if (this.sync.failures > 0 && this.doc.pending.size > 0) {
            // Only the changes of the open page are sent, so stay here until the server has them.
            this.ui.toast(this.t(this.status === 'signedout' ? 'status_signedout' : 'status_offline'), 'warning');
            return;
        }
        if (this.pages.some((page) => page.id === id)) {
            this.openPage(id);
        }
    }

    /**
     * Somebody has deleted a page. Opens another one.
     *
     * @param {Doc} doc The document of the deleted page.
     */
    pageGone(doc) {
        this.docs.delete(doc.pageid);
        this.pages = this.pages.filter((page) => page.id !== doc.pageid);
        this.ui.toast(this.t('pagegone'), 'warning', 6000);
        if (!this.pages.length) {
            // The pages that exist now are only known to the server.
            this.sync.stop();
            window.location.reload();
        } else if (this.doc === doc) {
            this.openPage(this.pages[0].id);
        } else {
            this.ui.pagesChanged();
        }
    }

    docChanged(ev) {
        this.R.invalidate();
        if (!ev.remote) {
            this.sync.touch();
        }
        this.ui.docChanged(ev);
    }

    changed() {
        this.ui.refresh();
    }

    // ----------------------------------------------------------- sync callbacks

    onStatus(state, detail) {
        this.status = state;
        this.ui.status(state, detail);
    }

    /**
     * The server has not taken some changes, and the board shows the old state again. Says why.
     *
     * @param {Object[]} list Refused changes with id and why.
     */
    onRejected(list) {
        const reasons = new Set(list.map((refused) => refused.why));
        if (reasons.has('limit')) {
            this.ui.toast(this.t('boardfull'), 'danger', 8000);
        } else if (reasons.has('vote')) {
            this.ui.toast(this.t(this.set.vo ? 'novotes' : 'votingclosed'), 'warning');
        } else if (reasons.has('denied')) {
            this.ui.denied();
        } else {
            this.ui.toast(this.t('notsaved'), 'danger', 8000);
        }
    }

    /**
     * What to tell people about a failed request.
     *
     * @param {Error} e The error.
     * @returns {string}
     */
    reason(e) {
        if (e && e.errorcode === LOST) {
            return this.t('connectionlost');
        }
        if (e && e.errorcode === SIGNED_OUT) {
            return this.t('status_signedout');
        }
        return (e && e.errorcode && e.message) || this.t('failed');
    }

    /**
     * Learners get other ids when a teacher switches anonymity on or off. Starts over with the new ones.
     *
     * @param {Object} res Result of the sync call.
     */
    changeMe(res) {
        const label = res.users[res.me];
        Object.assign(this.me, {id: res.me, name: label.n, color: label.c});
        this.users = res.users;
        this.R.users = this.users;
        this.R.me = res.me;
        this.people.clear();
        this.following = 0;
        for (const doc of this.docs.values()) {
            doc.restart(res.me);
        }
        this.ui.peopleChanged();
        res.more = true;
    }

    onResult(res, doc) {
        Object.assign(this.users, res.users || {});
        this.R.users = this.users;
        if (res.me && res.me !== this.me.id) {
            this.changeMe(res);
            return;
        }
        if (res.set) {
            this.applySettings(res.set);
        }
        if (res.pages && res.pages.length) {
            const changed = JSON.stringify(res.pages) !== JSON.stringify(this.pages);
            this.pages = res.pages;
            if (changed) {
                if (!this.pages.some((p) => p.id === doc.pageid)) {
                    this.openPage(this.pages[0].id);
                }
                this.ui.pagesChanged();
            }
        }
        const wasFirst = !doc.loadedOnce;
        if (res.els && (res.els.length || res.full || !doc.loaded)) {
            doc.applyServer(res.els, !!res.full);
        }
        if (wasFirst && doc.loaded) {
            doc.loadedOnce = true;
            if (doc.fresh) {
                this.zoomFit(true);
                doc.fresh = false;
            }
            this.ui.loaded();
        }
        this.takePresence(res.pres || {}, doc);
        this.handleEvents(res.ev || [], res);
        this.ui.peopleChanged();
        this.ui.refresh();
    }

    // ----------------------------------------------------------- presence and events

    presenceData() {
        if (!this.caps.draw && !this.manage && !this.cursor) {
            return {idle: this.idle ? 1 : 0};
        }
        const R = this.R;
        const now = performance.now();
        const trail = [];
        const samples = this.trail.filter((s) => now - s[0] < 2500);
        this.trail = [];
        const step = Math.max(1, Math.ceil(samples.length / 12));
        for (let i = 0; i < samples.length; i += step) {
            trail.push([Math.round(now - samples[i][0]), samples[i][1], samples[i][2]]);
        }
        const p = {tool: this.tool.slice(0, 12), view: {x: R.view.x + R.w / R.view.z / 2, y: R.view.y + R.h / R.view.z / 2, z: R.w / R.view.z}};
        if (this.cursor) {
            p.x = this.cursor.x;
            p.y = this.cursor.y;
        }
        if (this.hand) {
            p.hand = 1;
        }
        if (this.presenting) {
            p.present = 1;
        }
        if (this.idle) {
            p.idle = 1;
        }
        if (trail.length) {
            p.trail = trail;
        }
        return p;
    }

    cursorMoved(wx, wy) {
        this.cursor = {x: wx, y: wy};
        const now = performance.now();
        const last = this.trail[this.trail.length - 1];
        if (!last || now - last[0] > 70) {
            this.trail.push([now, wx, wy]);
            if (this.trail.length > 60) {
                this.trail.shift();
            }
        }
    }

    takePresence(pres, doc) {
        const now = performance.now();
        const seen = new Set();
        for (const [key, data] of Object.entries(pres)) {
            const id = Number(key);
            seen.add(id);
            let p = this.people.get(id);
            if (!p) {
                p = {id, s: []};
                this.people.set(id, p);
            }
            const u = this.users[id] || {n: '?', c: '#6e56cf'};
            p.name = u.n;
            p.color = u.c;
            p.pg = data.pg;
            p.tool = data.tool || '';
            p.hand = !!data.hand;
            p.present = !!data.present;
            p.idle = !!data.idle;
            p.view = data.view || null;
            p.seen = now;
            if (data.x !== undefined) {
                const trail = data.trail && data.trail.length ? data.trail : [[0, data.x, data.y]];
                for (const [dt, x, y] of trail) {
                    p.s.push([now - dt, x, y]);
                }
                p.s.sort((a, b) => a[0] - b[0]);
                if (p.s.length > 80) {
                    p.s.splice(0, p.s.length - 80);
                }
            }
        }
        for (const id of [...this.people.keys()]) {
            if (!seen.has(id)) {
                this.people.delete(id);
                if (this.following === id) {
                    this.follow(0);
                }
            }
        }
        this.R.people = this.people;
        if (this.following) {
            const p = this.people.get(this.following);
            if (p && p.view) {
                this.applyRemoteView(p, doc);
            }
        }
    }

    applyRemoteView(p) {
        if (this.ui.editor || this.tools.drag) {
            // Whoever is writing or drawing follows as soon as this is done.
            return;
        }
        if (p.pg && p.pg !== this.doc.pageid && this.pages.some((x) => x.id === p.pg)) {
            this.switchPage(p.pg);
            return;
        }
        const R = this.R;
        const z = Math.max(0.05, Math.min(4, R.w / Math.max(50, p.view.z)));
        this.followView = true;
        this.setView(p.view.x - R.w / z / 2, p.view.y - R.h / z / 2, z, true);
        this.followView = false;
    }

    stepPeople() {
        const now = performance.now() - this.cfg.pollms * 1.1;
        for (const p of this.people.values()) {
            const s = p.s;
            if (!s.length) {
                continue;
            }
            while (s.length > 2 && s[1][0] < now) {
                s.shift();
            }
            if (s.length === 1 || now <= s[0][0]) {
                p.x = s[0][1];
                p.y = s[0][2];
            } else if (now >= s[s.length - 1][0]) {
                p.x = s[s.length - 1][1];
                p.y = s[s.length - 1][2];
            } else {
                const a = s[0];
                const b = s[1];
                const k = (now - a[0]) / Math.max(1, b[0] - a[0]);
                p.x = a[1] + (b[1] - a[1]) * k;
                p.y = a[2] + (b[2] - a[2]) * k;
            }
        }
    }

    takeEvents() {
        const out = this.outEvents.splice(0, 20);
        if (this.laserBuf.length) {
            const now = performance.now();
            const pts = this.laserBuf.splice(0, 40).map((s) => [Math.round(now - s[0]), s[1], s[2]]);
            out.push({t: 'laser', d: {pts}});
        }
        return out;
    }

    handleEvents(list) {
        const now = performance.now();
        for (const ev of list) {
            if (this.seenEvents.has(ev.id)) {
                continue;
            }
            this.seenEvents.add(ev.id);
            if (this.seenEvents.size > 400) {
                this.seenEvents.delete(this.seenEvents.values().next().value);
            }
            const u = this.users[ev.u] || {n: '?', c: '#6e56cf'};
            const d = ev.d || {};
            if (ev.t === 'laser' && d.pts) {
                let l = this.R.lasers.find((x) => x.u === ev.u);
                if (!l) {
                    l = {u: ev.u, color: u.c, pts: [], last: now};
                    this.R.lasers.push(l);
                }
                const maxdt = Math.max(...d.pts.map((s) => s[0]), 0);
                for (const s of d.pts) {
                    l.pts.push([s[1], s[2], now - (maxdt - s[0])]);
                }
                l.last = now;
            } else if (ev.t === 'react') {
                const x = d.x !== undefined ? d.x : this.R.visible().x + this.R.visible().w / 2;
                const y = d.y !== undefined ? d.y : this.R.visible().y + this.R.visible().h / 2;
                this.R.reactions.push({x, y, ch: d.ch || '👍', t0: now});
            } else if (ev.t === 'ping') {
                this.R.reactions.push({x: d.x, y: d.y, ch: '📍', t0: now});
            } else if (ev.t === 'summon' && ev.u !== this.me.id) {
                this.summoned(ev, d);
            }
        }
    }

    summoned(ev, d) {
        const u = this.users[ev.u] || {n: '?'};
        this.ui.toast(this.t('summoned', u.n), 'info');
        if (d.pg && d.pg !== this.doc.pageid && this.pages.some((x) => x.id === d.pg)) {
            this.switchPage(d.pg);
        }
        if (d.view) {
            const R = this.R;
            const z = Math.max(0.05, Math.min(4, R.w / Math.max(50, d.view.z)));
            this.setView(d.view.x - R.w / z / 2, d.view.y - R.h / z / 2, z, true);
        }
    }

    summon() {
        const R = this.R;
        this.outEvents.push({t: 'summon', d: {pg: this.doc.pageid, view: {x: R.view.x + R.w / R.view.z / 2, y: R.view.y + R.h / R.view.z / 2, z: R.w / R.view.z}}});
        this.sync.schedule(0);
        this.ui.toast(this.t('summonsent'), 'success');
    }

    react(ch) {
        const v = this.R.visible();
        const x = this.cursor ? this.cursor.x : v.x + v.w / 2;
        const y = this.cursor ? this.cursor.y : v.y + v.h / 2;
        this.R.reactions.push({x, y, ch, t0: performance.now()});
        this.outEvents.push({t: 'react', d: {ch, x, y}});
        this.sync.schedule(0);
    }

    ping() {
        if (this.cursor) {
            this.outEvents.push({t: 'ping', d: {x: this.cursor.x, y: this.cursor.y}});
            this.R.reactions.push({x: this.cursor.x, y: this.cursor.y, ch: '📍', t0: performance.now()});
            this.sync.schedule(0);
        }
    }

    laserPoint(x, y, start) {
        const now = performance.now();
        let l = this.R.lasers.find((o) => o.u === this.me.id);
        if (!l) {
            l = {u: this.me.id, color: this.me.color, pts: [], last: now};
            this.R.lasers.push(l);
        }
        if (start) {
            l.pts = [];
        }
        l.pts.push([x, y, now]);
        l.last = now;
        this.laserBuf.push([now, x, y]);
        this.cursorMoved(x, y);
    }

    laserEnd() {
        this.sync.schedule(100);
    }

    toggleHand() {
        this.hand = !this.hand;
        this.sync.schedule(0);
        this.ui.peopleChanged();
    }

    togglePresent() {
        this.presenting = !this.presenting;
        this.sync.schedule(0);
        this.ui.peopleChanged();
    }

    follow(id) {
        this.following = id || 0;
        this.ui.peopleChanged();
        if (id) {
            const p = this.people.get(id);
            if (p && p.view) {
                this.applyRemoteView(p);
            }
        }
    }

    // ----------------------------------------------------------- settings and look

    applySettings(set) {
        const before = JSON.stringify(this.set);
        Object.assign(this.set, set);
        if (JSON.stringify(this.set) !== before) {
            this.applyAppearance();
            this.ui.settingsChanged();
        }
    }

    applyAppearance() {
        const pref = this.prefs.board;
        this.R.dark = pref === 'dark' ? true : (pref === 'light' ? false : this.set.bg === 'dark');
        this.R.background = this.set.bg;
        this.R.authors = this.prefs.authors && !this.set.an;
        this.R.hideCursors = !this.prefs.cursors;
        this.R.state.quickAdd = this.prefs.quickAdd && !this.readOnly;
        this.root.classList.toggle('cwb-dark', this.R.dark);
        this.R.invalidate();
    }

    savePrefs() {
        store.set('prefs', this.prefs);
        this.applyAppearance();
        this.ui.minimapToggle();
    }

    setStyle(changes) {
        Object.assign(this.style, changes);
        store.set('style', this.style);
    }

    /**
     * Applies style changes to the selection; without selection they become the defaults.
     *
     * @param {Object} changes Data keys to set.
     */
    styleSelection(changes) {
        const rows = this.tools.selected().filter((r) => this.can(r));
        const rowChanges = {};
        for (const [k, v] of Object.entries(changes)) {
            rowChanges[k] = v;
        }
        if (rows.length) {
            this.doc.begin();
            for (const r of rows) {
                const own = {};
                for (const [k, v] of Object.entries(rowChanges)) {
                    if (k === 'co' && !['sticky', 'frame'].includes(r.t)) {
                        continue;
                    }
                    if ((k === 'fl') && ['line', 'pen', 'text', 'sticky'].includes(r.t)) {
                        continue;
                    }
                    if (['ea', 'sa', 'rt'].includes(k) && r.t !== 'line') {
                        continue;
                    }
                    own[k] = v;
                }
                if (Object.keys(own).length) {
                    this.doc.patch(r.id, own);
                }
            }
            this.doc.end();
        }
        this.setStyle(changes);
        this.ui.selectionChanged();
    }

    // ----------------------------------------------------------- view

    setView(x, y, z, silent = false) {
        const R = this.R;
        R.view.x = x;
        R.view.y = y;
        R.view.z = G.clamp(z, 0.03, 6);
        R.invalidate();
        if (!silent) {
            this.viewChanged();
        } else {
            this.ui.viewMoved();
        }
    }

    viewChanged(local) {
        if (local) {
            this.ui.reposition();
            return;
        }
        if (this.following && !this.followView) {
            this.follow(0);
        }
        this.R.invalidate();
        this.ui.viewMoved();
    }

    zoomTo(z, cx, cy) {
        const R = this.R;
        const sx = cx === undefined ? R.w / 2 : cx;
        const sy = cy === undefined ? R.h / 2 : cy;
        const [wx, wy] = R.toWorld(sx, sy);
        const nz = G.clamp(z, 0.03, 6);
        this.setView(wx - sx / nz, wy - sy / nz, nz);
    }

    zoomBy(f) {
        this.zoomTo(this.R.view.z * f);
    }

    zoomFit(silent = false, rows = null) {
        const R = this.R;
        const list = rows || this.doc.list().filter((r) => !['vote', 'reply'].includes(r.t));
        const b = G.union(list.map((r) => this.doc.bounds(r)));
        if (!b) {
            this.setView(-R.w / 2, -R.h / 2, 1, silent);
            return;
        }
        const pad = 90;
        const z = G.clamp(Math.min((R.w - pad * 2) / Math.max(1, b.w), (R.h - pad * 2) / Math.max(1, b.h)), 0.05, 1.5);
        this.setView(b.x + b.w / 2 - R.w / z / 2, b.y + b.h / 2 - R.h / z / 2, z, silent);
    }

    zoomSelection() {
        const rows = this.tools.selected();
        if (rows.length) {
            this.zoomFit(false, rows);
        }
    }

    centerOn(row) {
        const R = this.R;
        const c = this.doc.center(row);
        this.setView(c[0] - R.w / R.view.z / 2, c[1] - R.h / R.view.z / 2, R.view.z);
    }

    viewCenter() {
        const v = this.R.visible();
        return [v.x + v.w / 2, v.y + v.h / 2];
    }

    // ----------------------------------------------------------- tools and actions

    setTool(tool, arrow = false) {
        if (tool === 'line' && arrow) {
            this.style.ea = 'arrow';
        }
        this.tool = tool;
        this.tools.cancelDrag();
        this.R.state.ghost = null;
        this.ui.toolChanged();
    }

    afterCreate(row, edit) {
        this.setTool('select');
        this.R.state.selection.clear();
        this.R.state.selection.add(row.id);
        this.R.invalidate();
        this.ui.selectionChanged();
        if (edit) {
            this.ui.edit(row);
        }
    }

    undo() {
        this.doc.undo();
        this.ui.selectionChanged();
    }

    redo() {
        this.doc.redo();
        this.ui.selectionChanged();
    }

    deleteSelection() {
        const rows = this.tools.selected().filter((r) => this.can(r));
        if (!rows.length) {
            return;
        }
        this.doc.begin();
        const gone = new Set(rows.map((r) => r.id));
        for (const r of rows) {
            if (r.t === 'frame') {
                for (const child of this.frameChildren(r)) {
                    if (!gone.has(child.id) && this.can(child) && this.prefs.deleteFrameContent) {
                        gone.add(child.id);
                    }
                }
            }
        }
        for (const r of this.doc.list()) {
            if (['vote', 'reply'].includes(r.t) && (gone.has(r.d.ta) || gone.has(r.d.pa)) && this.can(r)) {
                gone.add(r.id);
            }
            if (r.t === 'reply' && gone.has(r.d.pa) && !this.can(r)) {
                gone.delete(r.id);
            }
        }
        gone.forEach((id) => this.doc.remove(id));
        this.doc.end();
        this.R.state.selection.clear();
        this.ui.selectionChanged();
    }

    nudge(dx, dy) {
        const rows = this.tools.selected().filter((r) => this.can(r) && !(r.t === 'line' && (r.d.bs || r.d.be)));
        if (!rows.length) {
            return;
        }
        this.doc.begin();
        for (const r of rows) {
            if (r.t === 'line' || r.t === 'pen') {
                this.doc.patch(r.id, {pts: r.d.pts.map((v, i) => v + (i % 2 === 0 ? dx : dy))});
            } else {
                this.doc.patch(r.id, {x: r.d.x + dx, y: r.d.y + dy});
            }
        }
        this.doc.end();
        this.ui.reposition();
    }

    groupSelection(group) {
        const rows = this.tools.selected().filter((r) => this.can(r));
        if (rows.length < (group ? 2 : 1)) {
            return;
        }
        this.doc.begin();
        const g = group ? G.uid() : null;
        for (const r of rows) {
            this.doc.patch(r.id, {g});
        }
        this.doc.end();
        this.ui.selectionChanged();
    }

    lockSelection(lock) {
        if (!this.manage) {
            return;
        }
        this.doc.begin();
        for (const r of this.tools.selected()) {
            this.doc.setMeta(r.id, {l: lock ? 1 : 0});
        }
        this.doc.end();
        this.ui.selectionChanged();
    }

    order(front) {
        const rows = this.tools.selected().filter((r) => this.can(r));
        this.doc.begin();
        for (const r of rows) {
            if (front) {
                this.doc.front(r.id);
            } else {
                this.doc.back(r.id);
            }
        }
        this.doc.end();
    }

    align(how) {
        const rows = this.tools.selected().filter((r) => this.can(r) && !['line', 'pen'].includes(r.t));
        if (rows.length < 2) {
            return;
        }
        const boxes = rows.map((r) => ({r, b: G.aabb(r)}));
        const u = G.union(boxes.map((o) => o.b));
        this.doc.begin();
        for (const {r, b} of boxes) {
            const p = {};
            if (how === 'left') {
                p.x = r.d.x + (u.x - b.x);
            } else if (how === 'right') {
                p.x = r.d.x + (u.x + u.w - b.x - b.w);
            } else if (how === 'center') {
                p.x = r.d.x + (u.x + u.w / 2 - b.x - b.w / 2);
            } else if (how === 'top') {
                p.y = r.d.y + (u.y - b.y);
            } else if (how === 'bottom') {
                p.y = r.d.y + (u.y + u.h - b.y - b.h);
            } else if (how === 'middle') {
                p.y = r.d.y + (u.y + u.h / 2 - b.y - b.h / 2);
            }
            this.doc.patch(r.id, p);
        }
        this.doc.end();
        this.ui.reposition();
    }

    distribute(axis) {
        const rows = this.tools.selected().filter((r) => this.can(r) && !['line', 'pen'].includes(r.t));
        if (rows.length < 3) {
            return;
        }
        const horiz = axis === 'h';
        const items = rows.map((r) => ({r, b: G.aabb(r)})).sort((a, c) => (horiz ? a.b.x - c.b.x : a.b.y - c.b.y));
        const first = items[0].b;
        const last = items[items.length - 1].b;
        const total = items.reduce((s, o) => s + (horiz ? o.b.w : o.b.h), 0);
        const span = horiz ? last.x + last.w - first.x : last.y + last.h - first.y;
        const gap = (span - total) / (items.length - 1);
        let pos = horiz ? first.x : first.y;
        this.doc.begin();
        for (const o of items) {
            const cur = horiz ? o.b.x : o.b.y;
            this.doc.patch(o.r.id, horiz ? {x: o.r.d.x + (pos - cur)} : {y: o.r.d.y + (pos - cur)});
            pos += (horiz ? o.b.w : o.b.h) + gap;
        }
        this.doc.end();
        this.ui.reposition();
    }

    /**
     * Arranges the selected items in a tidy grid.
     */
    tidy() {
        const rows = this.tools.selected().filter((r) => this.can(r) && !['line', 'pen', 'vote', 'reply'].includes(r.t));
        if (rows.length < 2) {
            return;
        }
        const boxes = rows.map((r) => ({r, b: G.aabb(r)}));
        const u = G.union(boxes.map((o) => o.b));
        const cols = Math.ceil(Math.sqrt(rows.length * (u.w / Math.max(1, u.h))));
        const cw = Math.max(...boxes.map((o) => o.b.w)) + 30;
        const ch = Math.max(...boxes.map((o) => o.b.h)) + 30;
        boxes.sort((a, c) => (a.b.y - c.b.y) || (a.b.x - c.b.x));
        this.doc.begin();
        boxes.forEach((o, i) => {
            const nx = u.x + (i % cols) * cw;
            const ny = u.y + Math.floor(i / cols) * ch;
            this.doc.patch(o.r.id, {x: o.r.d.x + (nx - o.b.x), y: o.r.d.y + (ny - o.b.y)});
        });
        this.doc.end();
        this.ui.reposition();
    }

    frameChildren(frame) {
        const b = G.box(frame);
        return this.doc.list().filter((r) => r.id !== frame.id && !['frame', 'vote', 'reply', 'comment'].includes(r.t) && (() => {
            const c = this.doc.center(r);
            return c[0] >= b.x && c[0] <= b.x + b.w && c[1] >= b.y && c[1] <= b.y + b.h;
        })());
    }

    /**
     * Copies rows (a frame brings its contents) and returns the new rows.
     *
     * @param {Object[]} rows Rows to copy.
     * @param {number} dx Offset x.
     * @param {number} dy Offset y.
     * @returns {Object[]}
     */
    duplicateRows(rows, dx, dy) {
        const doc = this.doc;
        const own = !doc.tx;
        if (own) {
            doc.begin();
        }
        const all = new Map();
        for (const r of rows) {
            all.set(r.id, r);
            if (r.t === 'frame') {
                this.frameChildren(r).forEach((c) => all.set(c.id, c));
            }
        }
        const ids = new Map();
        const groups = new Map();
        for (const r of all.values()) {
            ids.set(r.id, G.uid());
        }
        const out = [];
        for (const r of all.values()) {
            const d = JSON.parse(JSON.stringify(r.d));
            if (r.t === 'line' || r.t === 'pen') {
                d.pts = d.pts.map((v, i) => v + (i % 2 === 0 ? dx : dy));
                for (const k of ['bs', 'be']) {
                    if (d[k]) {
                        if (ids.has(d[k])) {
                            d[k] = ids.get(d[k]);
                        } else {
                            delete d[k];
                        }
                    }
                }
            } else if (d.x !== undefined) {
                d.x += dx;
                d.y += dy;
            }
            if (d.g) {
                if (!groups.has(d.g)) {
                    groups.set(d.g, G.uid());
                }
                d.g = groups.get(d.g);
            }
            if (r.t === 'timer') {
                delete d.en;
                d.ps = 1;
            }
            out.push(doc.create(r.t, d, {id: ids.get(r.id), back: r.t === 'frame', p: r.p}));
        }
        if (own) {
            doc.end();
        }
        return out.filter((r) => rows.some((o) => ids.get(o.id) === r.id) || true);
    }

    copy() {
        const rows = this.tools.selected();
        if (!rows.length) {
            return;
        }
        const all = new Map();
        rows.forEach((r) => {
            all.set(r.id, r);
            if (r.t === 'frame') {
                this.frameChildren(r).forEach((c) => all.set(c.id, c));
            }
        });
        this.clip = JSON.stringify([...all.values()].map((r) => ({id: r.id, t: r.t, d: r.d})));
        // The next person at a shared computer does not get it.
        store.set('clip', {user: Number(Config.userId), items: this.clip});
        this.ui.toast(this.t('copied'), 'info');
    }

    paste(at) {
        const kept = store.get('clip', null);
        const raw = this.clip || (kept && kept.user === Number(Config.userId) ? kept.items : null);
        if (!raw) {
            return;
        }
        let items;
        try {
            items = JSON.parse(typeof raw === 'string' ? raw : JSON.stringify(raw));
        } catch (e) {
            return;
        }
        this.pasteItems(items, at);
    }

    pasteItems(items, at) {
        const placed = (it) => (['line', 'pen'].includes(it.t) ? Array.isArray(it.d.pts) && it.d.pts.length > 1 && it.d.pts.every(Number.isFinite) :
            Number.isFinite(it.d.x) && Number.isFinite(it.d.y));
        const kept = items.filter((it) => this.canCreate(it.t) && !['vote', 'reply'].includes(it.t) && placed(it) &&
            (it.t !== 'link' || webUrl(it.d.ur)));
        if (!kept.length) {
            return;
        }
        const boxes = kept.map((it) => this.doc.bounds({t: it.t, d: it.d}));
        const u = G.union(boxes);
        const [cx, cy] = at || (this.cursor ? [this.cursor.x, this.cursor.y] : this.viewCenter());
        const dx = cx - (u.x + u.w / 2);
        const dy = cy - (u.y + u.h / 2);
        const ids = new Map(kept.map((it) => [it.id, G.uid()]));
        this.doc.begin();
        const created = [];
        for (const it of kept) {
            const d = JSON.parse(JSON.stringify(it.d));
            if (d.pts) {
                d.pts = d.pts.map((v, i) => v + (i % 2 === 0 ? dx : dy));
            } else if (d.x !== undefined) {
                d.x += dx;
                d.y += dy;
            }
            for (const k of ['bs', 'be']) {
                if (d[k]) {
                    if (ids.has(d[k])) {
                        d[k] = ids.get(d[k]);
                    } else {
                        delete d[k];
                    }
                }
            }
            delete d.g;
            created.push(this.doc.create(it.t, d, {id: ids.get(it.id), back: it.t === 'frame'}));
        }
        this.doc.end();
        this.tools.select(created.map((r) => r.id));
    }

    /**
     * Mind map style growth: a copy of the item next to it, joined by a connector.
     *
     * @param {Object} row Source item.
     * @param {string} dir n, e, s or w.
     */
    addNeighbor(row, dir) {
        if (!this.canCreate(row.t)) {
            this.ui.denied();
            return;
        }
        const b = G.box(row);
        const gap = row.t === 'sticky' ? 60 : 90;
        const vec = {e: [b.w + gap, 0], w: [-(b.w + gap), 0], s: [0, b.h + gap * 0.8], n: [0, -(b.h + gap * 0.8)]}[dir] || [b.w + gap, 0];
        let nx = row.d.x + vec[0];
        let ny = row.d.y + vec[1];
        const boxes = this.doc.list().filter((r) => !['line', 'pen', 'vote', 'reply', 'frame'].includes(r.t)).map((r) => G.aabb(r));
        const step = dir === 'n' || dir === 's' ? [b.w + 30, 0] : [0, b.h + 30];
        for (let i = 0; i < 12; i++) {
            const probe = {x: nx, y: ny, w: b.w, h: b.h};
            if (!boxes.some((o) => G.intersects(o, probe))) {
                break;
            }
            nx += step[0];
            ny += step[1];
        }
        const d = JSON.parse(JSON.stringify(row.d));
        d.x = nx;
        d.y = ny;
        d.tx = '';
        delete d.g;
        delete d.a;
        this.doc.begin();
        const created = this.doc.create(row.t, d);
        const line = this.doc.create('line', {pts: [0, 0, 0, 0], bs: row.id, be: created.id, st: this.style.st, sw: 2, ea: 'arrow', sa: 'none',
            rt: row.t === 'sticky' ? 'straight' : 'curved'});
        void line;
        this.doc.end();
        this.afterCreate(created, true);
        this.zoomKeepVisible(created);
    }

    zoomKeepVisible(row) {
        const R = this.R;
        const b = this.doc.bounds(row);
        const vis = R.visible();
        const m = 80 / R.view.z;
        let dx = 0;
        let dy = 0;
        if (b.x < vis.x + m) {
            dx = b.x - m - vis.x;
        } else if (b.x + b.w > vis.x + vis.w - m) {
            dx = b.x + b.w + m - vis.x - vis.w;
        }
        if (b.y < vis.y + m) {
            dy = b.y - m - vis.y;
        } else if (b.y + b.h > vis.y + vis.h - m) {
            dy = b.y + b.h + m - vis.y - vis.h;
        }
        if (dx || dy) {
            this.setView(R.view.x + dx, R.view.y + dy, R.view.z);
        }
    }

    toggleVote(row) {
        if (!this.set.vo) {
            this.ui.toast(this.t('votingclosed'), 'warning');
            return;
        }
        const id = 'v' + this.me.id + '_' + row.id;
        const existing = this.doc.get(id);
        if (existing) {
            this.doc.begin();
            this.doc.remove(id);
            this.doc.end();
        } else {
            const used = this.votesUsed();
            if (used >= this.set.mv) {
                this.ui.toast(this.t('novotes'), 'warning');
                return;
            }
            this.doc.begin();
            this.doc.create('vote', {ta: row.id}, {id});
            this.doc.end();
        }
        this.ui.votesChanged();
    }

    votesUsed() {
        // A vote on an item that is gone does not count: nobody can take it back any more.
        return this.doc.list().filter((r) => r.t === 'vote' && r.u === this.me.id && this.doc.get(r.d.ta)).length;
    }

    // ----------------------------------------------------------- images, links, timers, text

    pickImage() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/gif,image/webp';
        input.multiple = true;
        input.hidden = true;
        input.setAttribute('aria-hidden', 'true');
        // Some browsers only open the chooser for inputs that are in the page.
        this.root.appendChild(input);
        const done = () => input.remove();
        input.addEventListener('change', () => {
            const c = this.viewCenter();
            [...input.files].forEach((f, i) => this.addImageFile(f, c[0] + i * 30, c[1] + i * 30));
            done();
        });
        input.addEventListener('cancel', done);
        setTimeout(done, 300000);
        input.click();
    }

    /**
     * Shrinks, uploads and places a picture.
     *
     * @param {File} file The file.
     * @param {number} wx World x of the centre.
     * @param {number} wy World y of the centre.
     */
    addImageFile(file, wx, wy) {
        const upload = this.placeImage(file, wx, wy).finally(() => this.uploads.delete(upload));
        this.uploads.add(upload);
        return upload;
    }

    /**
     * The steps of addImageFile().
     *
     * @param {File} file The file.
     * @param {number} wx World x of the centre.
     * @param {number} wy World y of the centre.
     */
    async placeImage(file, wx, wy) {
        if (!this.canCreate('image')) {
            this.ui.denied();
            return;
        }
        if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
            this.ui.toast(this.t('badimage'), 'danger');
            return;
        }
        try {
            const prepared = await this.shrink(file);
            if (prepared.size > this.cfg.maxupload * 1048576) {
                this.ui.toast(this.t('toolarge', this.cfg.maxupload), 'danger');
                return;
            }
            this.ui.toast(this.t('uploading'), 'info', 1500);
            const dataUrl = await new Promise((resolve, reject) => {
                const fr = new FileReader();
                fr.onload = () => resolve(fr.result);
                fr.onerror = reject;
                fr.readAsDataURL(prepared.blob);
            });
            const res = await Api.uploadMedia(this.cfg.boardid, dataUrl);
            const k = Math.min(1, 520 / Math.max(res.width, res.height));
            const w = Math.round(res.width * k);
            const h = Math.round(res.height * k);
            this.doc.begin();
            const row = this.doc.create('image', {x: wx - w / 2, y: wy - h / 2, w, h, fi: res.file, nw: res.width, nh: res.height});
            this.doc.end();
            this.tools.select([row.id]);
        } catch (e) {
            this.ui.toast(e && e.errorcode ? this.reason(e) : this.t('badimage'), 'danger');
        }
    }

    shrink(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                const max = 2200;
                const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
                if (k === 1 && file.size < 1.5 * 1048576 || file.type === 'image/gif') {
                    resolve({blob: file, size: file.size});
                    return;
                }
                const c = document.createElement('canvas');
                c.width = Math.round(img.naturalWidth * k);
                c.height = Math.round(img.naturalHeight * k);
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
                c.toBlob((blob) => (blob ? resolve({blob, size: blob.size}) : reject(new Error('shrink'))), type, 0.88);
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error(this.t('badimage')));
            };
            img.src = url;
        });
    }

    addTimer(seconds) {
        if (!this.canCreate('timer')) {
            this.ui.denied();
            return;
        }
        const c = this.viewCenter();
        this.doc.begin();
        const row = this.doc.create('timer', {x: c[0] - 110, y: c[1] - 70, w: 220, h: 140, du: seconds, ps: 1, lf: seconds});
        this.doc.end();
        this.tools.select([row.id]);
    }

    timerAction(row, action) {
        if (!this.can(row)) {
            return;
        }
        const now = this.sync.serverNow();
        const d = row.d;
        const du = d.du || 300;
        const left = d.ps || !d.en ? (d.lf !== undefined ? d.lf : du) : Math.max(0, d.en - now);
        this.doc.begin();
        if (action === 'start') {
            const base = left <= 0 ? du : left;
            this.doc.patch(row.id, {en: Math.round(now + base), ps: 0, lf: undefined});
        } else if (action === 'pause') {
            this.doc.patch(row.id, {ps: 1, lf: Math.round(left)});
        } else if (action === 'reset') {
            this.doc.patch(row.id, {ps: 1, en: undefined, lf: du});
        } else if (action === 'add') {
            if (d.ps || !d.en) {
                this.doc.patch(row.id, {lf: left + 60, du: Math.max(du, left + 60)});
            } else {
                this.doc.patch(row.id, {en: d.en + 60});
            }
        }
        this.doc.end();
    }

    addLink(url, title) {
        if (!/^https?:\/\//i.test(url)) {
            url = 'https://' + url;
        }
        const c = this.viewCenter();
        this.doc.begin();
        const row = this.doc.create('link', {x: c[0] - 150, y: c[1] - 40, w: 300, h: 80, ur: url, tt: title || cut(url.replace(/^https?:\/\//i, ''), 80)});
        this.doc.end();
        this.tools.select([row.id]);
    }

    addTemplate(tpl, items) {
        if (!this.canCreate('rect')) {
            this.ui.denied();
            return;
        }
        this.doc.begin();
        const rows = [];
        for (const it of items) {
            if (it.t === 'line' && it.from) {
                continue;
            }
            rows.push(this.doc.create(it.t, it.d, {id: it.id, back: !!it.back}));
        }
        for (const it of items) {
            if (it.t === 'line' && it.from) {
                rows.push(this.doc.create('line', Object.assign({}, it.d), {id: it.id}));
            }
        }
        this.doc.end();
        this.tools.select(rows.map((r) => r.id));
        this.zoomFit(false, rows);
        void tpl;
    }

    // ----------------------------------------------------------- pages

    /**
     * Adds, renames, moves, copies or deletes a page. Called through pageAction(), which ignores a second click.
     *
     * @param {string} action What to do.
     * @param {number} pageid Page.
     * @param {string} title New title.
     */
    async changePages(action, pageid, title) {
        const gid = this.cfg.groupid;
        try {
            const res = await Api.managePage(this.cfg.boardid, gid, action, pageid || 0, title || '');
            this.pages = res.pages;
            this.ui.pagesChanged();
            if (res.newid) {
                await this.switchPage(res.newid);
            } else if (!this.pages.some((p) => p.id === this.doc.pageid)) {
                this.openPage(this.pages[0].id);
            }
        } catch (e) {
            this.ui.toast(this.reason(e), 'danger');
        }
    }

    async admin(action, settings) {
        try {
            const res = await Api.adminAction(this.cfg.boardid, this.doc.pageid, action, settings || {});
            this.applySettings(res.set);
            this.sync.schedule(0);
            return res;
        } catch (e) {
            this.ui.toast(this.reason(e), 'danger');
            return null;
        }
    }
}

/**
 * Entry point called from the page.
 *
 * @param {Object} params Parameters from PHP (boardid).
 */
export const init = (params) => {
    const root = document.querySelector('[data-region="cwb-root"]');
    if (!root) {
        return;
    }
    let cfg;
    try {
        cfg = JSON.parse(root.getAttribute('data-config') || '{}');
    } catch (e) {
        return;
    }
    cfg.boardid = cfg.boardid || params.boardid;
    cfg.focusurl = root.getAttribute('data-focusurl');
    cfg.backurl = root.getAttribute('data-backurl');
    const board = new Board(root, cfg);
    window.cwbBoard = board;
    board.start();
};
