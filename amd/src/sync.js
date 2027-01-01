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
 * The polling loop. One request per tick pushes local changes and pulls what others changed.
 *
 * @module     mod_collabwhiteboard/sync
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable complexity, promise/param-names */

/* eslint-disable max-len */

import * as Api from 'mod_collabwhiteboard/api';
import {SIGNED_OUT} from 'mod_collabwhiteboard/request';

// Answers that do not change by asking again: no access, hidden or deleted activity.
const FINAL = ['requireloginerror', 'nopagepermission', 'nopermissions', 'invalidrecord', 'invalidcoursemodule', 'invalidcoursemoduleid'];

export class Sync {
    /**
     * Creates the loop.
     *
     * @param {Object} host Callbacks: doc(), presence(), takeEvents(), restoreEvents(list), onResult(res, doc), onRejected(list),
     * onPageGone(doc), onStatus(state, detail).
     * @param {Object} cfg Config with boardid, pollms, idlepollms.
     */
    constructor(host, cfg) {
        this.host = host;
        this.cfg = cfg;
        this.timer = null;
        this.busy = false;
        this.failures = 0;
        this.evsince = -1;
        this.offset = 0;
        this.stopped = true;
        this.lastLocal = 0;
        this.othersPresent = false;
        this.status = 'connecting';
        this.ticks = 0;
    }

    serverNow() {
        return Date.now() / 1000 + this.offset;
    }

    start() {
        this.stopped = false;
        this.schedule(0);
        this.onVis = () => {
            if (!document.hidden) {
                this.schedule(0);
            }
        };
        document.addEventListener('visibilitychange', this.onVis);
        window.addEventListener('online', this.onVis);
    }

    stop() {
        this.stopped = true;
        clearTimeout(this.timer);
        document.removeEventListener('visibilitychange', this.onVis);
        window.removeEventListener('online', this.onVis);
    }

    /**
     * A local change happened: make sure the next push is not far away.
     */
    touch() {
        this.lastLocal = Date.now();
        if (!this.busy && this.nextAt - Date.now() > this.cfg.pollms * 1.2) {
            this.schedule(this.cfg.pollms * 0.5);
        }
    }

    interval() {
        const quiet = Date.now() - this.lastLocal > 20000;
        if (document.hidden) {
            return this.cfg.idlepollms;
        }
        if (!this.othersPresent && quiet) {
            return Math.min(this.cfg.idlepollms, this.cfg.pollms * 2.5);
        }
        return this.cfg.pollms;
    }

    schedule(delay) {
        clearTimeout(this.timer);
        if (this.stopped) {
            return;
        }
        this.nextAt = Date.now() + delay;
        this.timer = setTimeout(() => this.tick(), delay);
    }

    setStatus(state, detail) {
        if (state !== this.status || detail) {
            this.status = state;
            this.host.onStatus(state, detail);
        }
    }

    async tick() {
        if (this.stopped || this.busy) {
            return;
        }
        if (this.status === SIGNED_OUT && document.hidden) {
            // The new login happens in another tab now. A request with the old session would end it at once; see onVis.
            return;
        }
        const doc = this.host.doc();
        if (!doc) {
            this.schedule(300);
            return;
        }
        this.busy = true;
        const ops = doc.takePending(300);
        const events = this.host.takeEvents();
        let delay = this.interval();
        try {
            const res = await Api.sync({
                boardid: this.cfg.boardid, pageid: doc.pageid, since: doc.rev,
                ops: JSON.stringify(ops), presence: JSON.stringify(this.host.presence()),
                events: JSON.stringify(events), evsince: this.evsince,
            });
            this.failures = 0;
            this.ticks++;
            doc.ack(ops);
            const refused = (res.rej || []).filter((rej) => rej.why !== 'stale');
            for (const rej of res.rej || []) {
                // A later change of the same item gets an answer of its own.
                if (rej.id && !doc.pending.has(rej.id)) {
                    doc.revert(rej.id);
                }
            }
            this.offset = res.now - Date.now() / 1000;
            this.evsince = res.evmax;
            doc.rev = res.rev;
            this.othersPresent = Object.keys(res.pres || {}).length > 0;
            this.host.onResult(res, doc);
            this.setStatus('online');
            if (refused.length) {
                this.host.onRejected(refused);
            }
            if (res.more) {
                delay = 20;
            }
        } catch (e) {
            this.host.restoreEvents(events);
            this.failures++;
            const code = e && (e.errorcode || e.code);
            if (FINAL.includes(code)) {
                this.setStatus('denied', e.message || code);
                this.stop();
                this.busy = false;
                return;
            }
            if (code === 'pagegone') {
                this.failures = 0;
                this.busy = false;
                this.host.onPageGone(doc);
                this.schedule(0);
                return;
            }
            if (code === SIGNED_OUT) {
                this.setStatus(SIGNED_OUT);
            } else {
                this.setStatus(this.failures > 1 ? 'offline' : this.status);
            }
            delay = Math.min(15000, this.cfg.pollms * Math.pow(1.7, this.failures));
        }
        this.busy = false;
        this.schedule(doc.pending.size > 0 && !this.failures && delay > this.cfg.pollms ? this.cfg.pollms : delay);
    }

    /**
     * Sends everything now, in several requests if needed, and waits for it (used before switching pages).
     *
     * @returns {Promise}
     */
    async flush() {
        const doc = this.host.doc();
        const hasMore = () => doc && this.host.doc() === doc && doc.pending.size > 0 && this.failures === 0 && !this.stopped;
        do {
            clearTimeout(this.timer);
            while (this.busy) {
                await new Promise((r) => setTimeout(r, 40));
            }
            await this.tick();
        } while (hasMore());
    }
}
