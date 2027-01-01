// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * A whiteboard in a page of the test, with a small server that keeps items as the real one does.
 *
 * @module     mod_collabwhiteboard/tests
 * @copyright  2026 Fliega {@link http://fliega.com}
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {mock} from 'node:test';
import {load, page, refusal, seen, server, settle, texts} from './kit/moodle.mjs';

const ADDRESS = 'https://moodle.test/mod/collabwhiteboard/view.php?id=4';

/** What the small server holds. */
export const remote = {};

/** Item as somebody else has put it on the board. */
export const item = (id, type = 'sticky', data = {}, more = {}) =>
    ({id, t: type, d: {x: 0, y: 0, w: 200, h: 200, ...data}, z: 1, u: 8, v: 1, n: 1, x: 0, p: 0, l: 0, ...more});

/** Puts a change of somebody else on the server. */
export const others = (pageid, ...rows) => {
    remote.rev++;
    for (const row of rows) {
        remote.pages.get(pageid).items.set(row.id, {...row, r: remote.rev});
    }
};

/** Removes an item in the name of somebody else. */
export const otherDeletes = (pageid, id) => {
    const row = remote.pages.get(pageid).items.get(id);
    others(pageid, {...row, d: {}, x: 1, v: row.v + 1, n: 1});
};

const pages = () => [...remote.pages].map(([id, {title}]) => ({id, title}));

const sync = (args) => {
    const own = remote.pages.get(args.pageid);
    if (!own) {
        throw refusal('pagegone', 'This page has been deleted.');
    }
    const rej = [];
    const ops = JSON.parse(args.ops);
    remote.rev += ops.length ? 1 : 0;
    for (const op of ops) {
        const why = remote.refuse(op) || ((own.items.get(op.id)?.v ?? 0) > op.v ? 'stale' : '');
        if (why) {
            rej.push({id: op.id, why});
        } else {
            own.items.set(op.id, {...op, u: own.items.get(op.id)?.u ?? 3, r: remote.rev});
        }
    }
    const full = args.since > 0 && args.since < remote.purged;
    const since = full ? 0 : args.since;
    const els = [...own.items.values()].filter((row) => row.r > since);
    remote.events.push(...JSON.parse(args.events));
    return {json: JSON.stringify({rev: remote.rev, pages: pages(), more: false, full, now: Date.now() / 1000, els, rej, pres: remote.people, ev: remote.sent.splice(0),
        evmax: 1, users: {3: {n: 'Jonas Weber', c: '#0091ff'}, 8: {n: 'Lena Fischer', c: '#30a46c'}}, me: 3, set: remote.set})};
};

const managePage = ({action, pageid, title}) => {
    let newid = 0;
    if (action === 'add' || action === 'duplicate') {
        newid = Math.max(...remote.pages.keys()) + 1;
        remote.pages.set(newid, {title: title || `Page ${remote.pages.size + 1}`, items: new Map()});
    } else if (action === 'delete') {
        remote.pages.delete(pageid);
    } else if (action === 'rename') {
        remote.pages.get(pageid).title = title;
    }
    return {pages: JSON.stringify(pages()), newid};
};

/** Opens a board. Options replace parts of the configuration; "before" runs before the board starts. */
export const open = async({caps = {}, set = {}, before = () => undefined, ...config} = {}) => {
    mock.timers.reset();
    mock.timers.enable({apis: ['setTimeout', 'setInterval', 'Date'], now: Date.UTC(2027, 0, 11, 9)});
    const document = page('<div data-region="cwb-root"></div>', {url: ADDRESS});
    const frame = (run) => setTimeout(() => run(performance.now()), 16);
    Object.assign(globalThis, {requestAnimationFrame: frame, Image: class {}, FileReader: class {
        readAsDataURL() {
            this.result = 'data:image/png;base64,AAAA';
            queueMicrotask(() => this.onload());
        }
    }});
    Object.assign(remote, {rev: 1, purged: 0, people: {}, sent: [], events: [], refuse: () => '',
        pages: new Map([[11, {title: 'Page 1', items: new Map()}], [12, {title: 'Ideas & plans', items: new Map()}]]),
        set: {lk: 0, em: 0, vo: 1, mv: 3, an: 0, pn: 0, bg: 'dots', af: 0, ...set}});
    server.answers({
        mod_collabwhiteboard_sync: sync,
        mod_collabwhiteboard_manage_page: managePage,
        mod_collabwhiteboard_snapshots: () => ({list: '[]'}),
        mod_collabwhiteboard_admin_action: () => ({set: JSON.stringify(remote.set), count: 1}),
        mod_collabwhiteboard_upload_media: () => ({file: 'picture.png', width: 400, height: 300}),
    });
    before();
    const root = document.querySelector('[data-region="cwb-root"]');
    root.box = {x: 0, y: 0, width: 1000, height: 700};
    const strings = Object.fromEntries(Object.entries(texts).filter(([key]) => key.startsWith('js_')).map(([key, value]) => [key.slice(3), value]));
    root.setAttribute('data-config', JSON.stringify({boardid: 5, cmid: 4, groupid: 0, name: 'Ideas', pages: pages(), me: {id: 3, name: 'Jonas Weber', color: '#0091ff'},
        caps: {draw: true, manage: false, export: true, ...caps}, set: remote.set, pollms: 1500, idlepollms: 8000, maxupload: 3, mediaurl: 'https://moodle.test/media/',
        now: Date.now() / 1000, maxelements: 5000, groupmode: 0, strings, ...config}));
    const {init} = await load('board');
    init({boardid: 5});
    const board = globalThis.window.cwbBoard;
    board.canvas.box = root.box;
    board.R.resize();
    await pass(50);
    return board;
};

/** Lets time go by, in steps, so that requests are answered in between. */
export const pass = async(ms) => {
    for (let left = ms; left > 0; left -= 50) {
        mock.timers.tick(Math.min(50, left));
        await settle(3);
    }
};

/** Lets time go by until a promise has settled. */
export const during = async(promise) => {
    let isdone = false;
    promise.finally(() => {
        isdone = true;
    });
    for (let round = 0; round < 3000 && !isdone; round++) {
        await pass(50);
    }
    return promise;
};

/** Ends the board of a test. */
export const end = () => mock.timers.reset();

/** Messages at the edge of the board. */
export const toasts = (board) => [...board.root.querySelectorAll('.cwb-toast')].map((node) => node.textContent);

/** A button by its text or label. */
export const button = (board, label) => {
    const found = [...board.root.querySelectorAll('button')].filter((node) => (node.getAttribute('aria-label') ?? node.textContent).trim() === label || node.textContent.trim() === label);
    if (!found.length) {
        throw new Error(`There is no button "${label}"`);
    }
    return found.at(-1);
};

/** Moves the pointer over the canvas: a list of places, pressed at the first and let go at the last unless "hold" is set. */
export const drag = (board, places, {hold = false, id = 1, ...options} = {}) => {
    const fire = (type, [clientX, clientY]) => board.canvas.dispatchEvent(new globalThis.PointerEvent(type, {bubbles: true, cancelable: true, clientX, clientY, pointerId: id,
        button: 0, shiftKey: false, altKey: false, ...options}));
    fire('pointerdown', places[0]);
    places.slice(1).forEach((place) => fire('pointermove', place));
    if (!hold) {
        fire('pointerup', places.at(-1));
    }
};

/** Names of the requests so far. */
export const requests = (name) => server.named(name).map(({args}) => args);

export {seen, server};
