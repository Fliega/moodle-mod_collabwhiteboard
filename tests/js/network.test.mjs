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
 * The board and its server: outages, an ended login, limits, and pages that somebody else deletes.
 *
 * @module     mod_collabwhiteboard/tests
 * @copyright  2026 Fliega {@link http://fliega.com}
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import assert from 'node:assert/strict';
import {afterEach, test} from 'node:test';
import {load, modules, page, refusal, text, type} from './kit/moodle.mjs';
import {button, during, end, item, open, otherDeletes, others, pass, remote, requests, seen, server, toasts} from './site.mjs';

afterEach(end);

const notes = (board) => board.doc.list().filter((row) => row.t === 'sticky').map((row) => row.d.tx);
const write = (board, tx) => board.doc.create('sticky', {x: 0, y: 0, w: 200, h: 200, tx});

test('every module can be loaded', async() => {
    page();
    for (const name of modules()) {
        assert.ok(Object.keys(await load(name)).length, name);
    }
});

test('the board loads, sends and receives', async() => {
    const board = await open({before: () => others(11, item('a', 'sticky', {tx: 'p<0.05 & <img src=x onerror=alert(1)>'}))});
    assert.deepEqual(notes(board), ['p<0.05 & <img src=x onerror=alert(1)>']);
    write(board, 'Mine');
    assert.ok(board.hasUnsent());
    await pass(1600);
    assert.ok(!board.hasUnsent());
    assert.equal(remote.pages.get(11).items.size, 2);
    assert.equal(board.status, 'online');
});

test('what is added during an outage arrives afterwards', async() => {
    for (const state of ['refused', 'down', 'garbage']) {
        const board = await open();
        server.state = state;
        write(board, 'Kept');
        await pass(8000);
        assert.equal(board.status, 'offline', state);
        assert.ok(board.hasUnsent());
        server.state = 'ok';
        await pass(16000);
        assert.ok(!board.hasUnsent());
        assert.equal(board.status, 'online');
        assert.equal(remote.pages.get(11).items.size, 1);
    }
});

test('an outage does not make all browsers ask all the time', async() => {
    const board = await open();
    server.state = 'refused';
    write(board, 'Kept');
    await pass(20000);
    server.requests.length = 0;
    await pass(60000);
    assert.ok(requests('sync').length <= 5, String(requests('sync').length));
    server.state = 'ok';
    globalThis.window.dispatchEvent(new globalThis.Event('online'));
    await pass(100);
    assert.ok(!board.hasUnsent());
});

test('a server that never answers counts as an outage', async() => {
    const board = await open();
    server.state = 'hanging';
    write(board, 'Kept');
    await pass(65000);
    assert.equal(board.status, 'offline');
    server.state = 'ok';
    await pass(35000);
    assert.equal(remote.pages.get(11).items.size, 1);
});

test('the board stays when the login has ended, and goes on after a new one', async() => {
    const board = await open();
    board.ui.edit(write(board, ''));
    server.state = 'loggedout';
    type(board.ui.editor.ta, 'A long sentence');
    await pass(3000);
    assert.equal(board.status, 'signedout');
    assert.deepEqual(toasts(board).filter((one) => one === text('js_status_signedout')).length, 1);
    assert.deepEqual([seen.signin, seen.went], [[], []]);
    assert.equal(board.ui.editor.ta.value, 'A long sentence');

    // Logged in again in another tab: the old key is refused, the page knows the new one.
    server.state = 'ok';
    const sync = server.list.mod_collabwhiteboard_sync;
    server.answers({
        mod_collabwhiteboard_sync: (args) => {
            if (globalThis.stubsOfMoodle('core/config').sesskey !== 'newkey') {
                throw refusal('invalidsesskey', 'Your session has most likely timed out.');
            }
            return sync(args);
        },
        '/mod/collabwhiteboard/view.php': '<script>M.cfg = {"sesskey":"newkey","userId":3}</script>',
    });
    await pass(16000);
    assert.equal(board.status, 'online');
    assert.equal([...remote.pages.get(11).items.values()][0].d.tx, 'A long sentence');
});

test('a hidden board does not disturb the login in another tab', async() => {
    const board = await open();
    const show = (state) => {
        document.visibilityState = state;
        document.dispatchEvent(new globalThis.Event('visibilitychange'));
    };
    write(board, 'Kept');
    show('hidden');
    server.state = 'loggedout';
    await pass(9000);
    assert.equal(board.status, 'signedout');
    server.requests.length = 0;
    write(board, 'Another one');
    globalThis.window.dispatchEvent(new globalThis.Event('online'));
    await board.sync.flush();
    await pass(120000);
    assert.deepEqual(server.requests, []);
    server.state = 'ok';
    show('visible');
    await pass(200);
    assert.equal(board.status, 'online');
    assert.deepEqual(toasts(board), [], 'the message goes away');
    assert.equal(remote.pages.get(11).items.size, 2);
    // A lost connection is different: a hidden board goes on trying.
    show('hidden');
    server.state = 'refused';
    await pass(30000);
    server.state = 'ok';
    await pass(20000);
    assert.equal(board.status, 'online');
});

test('nothing is sent in the name of the next person at the computer', async() => {
    const board = await open();
    write(board, 'From Jonas');
    server.answers({
        mod_collabwhiteboard_sync: () => {
            throw refusal('invalidsesskey', 'Your session has most likely timed out.');
        },
        '/mod/collabwhiteboard/view.php': '<script>M.cfg = {"sesskey":"newkey","userId":9}</script>',
    });
    await pass(20000);
    assert.equal(board.status, 'signedout');
    assert.equal(globalThis.stubsOfMoodle('core/config').sesskey, 'key');
    assert.ok(board.hasUnsent());
});

test('a hidden activity stops the board with the reason', async() => {
    const board = await open();
    server.answers({mod_collabwhiteboard_sync: () => {
        throw refusal('requireloginerror', 'Course or activity not accessible.');
    }});
    await pass(4000);
    assert.equal(board.status, 'denied');
    assert.ok(toasts(board).includes('Course or activity not accessible.'));
    server.requests.length = 0;
    await pass(60000);
    assert.equal(server.requests.length, 0);
});

test('somebody else deletes the page that is open', async() => {
    const board = await open({before: () => others(12, item('b', 'sticky', {tx: 'Second'}))});
    remote.pages.delete(11);
    await pass(4000);
    assert.equal(board.doc.pageid, 12);
    assert.deepEqual(board.pages.map((one) => one.title), ['Ideas & plans']);
    assert.ok(toasts(board).includes(text('js_pagegone')));
    await pass(4000);
    assert.equal(board.status, 'online');
    assert.deepEqual(notes(board), ['Second']);
});

test('the page list is loaded again when no known page is left', async() => {
    await open();
    remote.pages = new Map([[20, {title: 'New', items: new Map()}]]);
    await pass(6000);
    assert.deepEqual(seen.went, ['reload']);
});

test('items beyond the limit disappear with a reason', async() => {
    const board = await open();
    remote.refuse = () => 'limit';
    write(board, 'Too many');
    await pass(4000);
    assert.deepEqual(notes(board), []);
    assert.ok(toasts(board).includes(text('js_boardfull')));
});

test('a refused change says why', async() => {
    for (const [why, set, message] of [['denied', {lk: 1}, 'js_boardlocked'], ['denied', {em: 2}, 'js_viewonlyboard'], ['denied', {em: 1}, 'js_cannotedit'],
        ['vote', {vo: 0}, 'js_votingclosed'], ['vote', {vo: 1}, 'js_novotes'], ['invalid', {}, 'js_notsaved']]) {
        const board = await open({set});
        remote.refuse = () => why;
        write(board, 'No');
        await pass(4000);
        assert.ok(toasts(board).includes(text(message)), message);
    }
});

test('a change that somebody else has overtaken is no fault', async() => {
    const board = await open();
    remote.refuse = () => 'stale';
    write(board, 'Older');
    await pass(4000);
    assert.deepEqual(toasts(board), []);
});

test('after a reload of everything, unsent changes are still there', async() => {
    const board = await open({before: () => others(11, item('a', 'sticky', {tx: 'Old'}))});
    const {Doc} = await load('store');
    assert.ok(board.doc instanceof Doc);
    const before = server.list.mod_collabwhiteboard_sync;
    server.answers({mod_collabwhiteboard_sync: (args) => {
        // Written while the request is under way.
        if (!notes(board).includes('Just now')) {
            write(board, 'Just now');
        }
        return before(args);
    }});
    remote.pages.get(11).items.clear();
    remote.rev = remote.purged = 9;
    board.doc.rev = 5;
    await pass(4000);
    assert.deepEqual(notes(board), ['Just now']);
    await pass(4000);
    assert.equal(remote.pages.get(11).items.size, 1);
});

test('two quick clicks add one page', async() => {
    const board = await open();
    button(board, text('js_page_add')).click();
    button(board, text('js_page_add')).click();
    await pass(500);
    assert.equal(requests('manage_page').length, 1);
    assert.equal(board.doc.pageid, 13);
});

test('a failed request for a page gets a plain sentence', async() => {
    const board = await open();
    for (const [state, message] of [['refused', 'js_connectionlost'], ['down', 'js_connectionlost'], ['loggedout', 'js_status_signedout']]) {
        server.state = state;
        await during(board.pageAction('add', 0, ''));
        assert.ok(toasts(board).includes(text(message)), state);
    }
    server.state = 'hanging';
    await during(board.pageAction('add', 0, ''));
    assert.equal(toasts(board).at(-1), text('js_connectionlost'));
    server.state = 'ok';
    await during(board.pageAction('add', 0, ''));
    assert.equal(board.pages.length, 3);
});

test('a picture stays on the page on which it was placed', async() => {
    const board = await open();
    let answer;
    server.answers({mod_collabwhiteboard_upload_media: () => new Promise((resolve) => {
        answer = () => resolve({file: 'picture.png', width: 400, height: 300});
    })});
    board.shrink = async(file) => ({blob: file, size: 10});
    const upload = board.addImageFile({type: 'image/png', size: 10}, 0, 0);
    await pass(50);
    const change = board.switchPage(12);
    await pass(200);
    assert.equal(board.doc.pageid, 11);
    answer();
    await upload;
    await pass(200);
    await change;
    assert.equal(board.doc.pageid, 12);
    assert.deepEqual([...remote.pages.get(11).items.values()].map((row) => row.d.fi), ['picture.png']);
});

test('a picture that cannot be sent gets a plain sentence', async() => {
    const board = await open();
    board.shrink = async(file) => ({blob: file, size: 10});
    server.state = 'refused';
    await board.addImageFile({type: 'image/png', size: 10}, 0, 0);
    assert.ok(toasts(board).includes(text('js_connectionlost')));
    await board.addImageFile({type: 'application/pdf', size: 10}, 0, 0);
    assert.ok(toasts(board).includes(text('js_badimage')));
});

test('the text stays when somebody deletes the note in which it is being written', async() => {
    const board = await open({before: () => others(11, item('a', 'sticky', {tx: 'Plan', co: '#8cc8ff'}))});
    board.ui.edit(board.doc.get('a'));
    type(board.ui.editor.ta, 'Plan for Friday');
    await pass(1600);
    otherDeletes(11, 'a');
    await pass(4000);
    assert.deepEqual(board.doc.list().map((row) => [row.d.tx, row.d.co]), [['Plan for Friday', '#8cc8ff']]);
    assert.ok(toasts(board).includes(text('js_kept_note')));
    await pass(4000);
    assert.equal(remote.pages.get(11).items.get('a').x, 1);
});

test('a note that was only opened does not come back', async() => {
    const board = await open({before: () => others(11, item('a', 'sticky', {tx: 'Plan'}))});
    board.ui.edit(board.doc.get('a'));
    otherDeletes(11, 'a');
    await pass(4000);
    assert.deepEqual(notes(board), []);
    assert.equal(board.ui.editor, null);
});

test('a reply stays while others write, and when the comment is deleted', async() => {
    const board = await open({before: () => others(11, item('c', 'comment', {tx: 'Why?'}))});
    board.tools.select(['c']);
    board.ui.openComment('c', false);
    const field = board.ui.commentPop.ta;
    type(field, 'Because of <b>');
    others(11, item('r', 'reply', {pa: 'c', tx: 'Good question'}));
    await pass(4000);
    assert.ok(board.ui.commentPop.el.textContent.includes('Good question'));
    assert.equal(board.ui.commentPop.ta.value, 'Because of <b>');
    assert.ok(document.activeElement === field);
    otherDeletes(11, 'c');
    await pass(4000);
    assert.deepEqual(board.doc.list().filter((row) => row.t === 'comment').map((row) => row.d.tx), ['Because of <b>']);
});

test('people who follow are not taken away from what they write', async() => {
    const board = await open();
    remote.people = {8: {x: 1, y: 1, pg: 12, view: {x: 0, y: 0, z: 900}}};
    await pass(1600);
    board.ui.edit(write(board, ''));
    type(board.ui.editor.ta, 'Half a sen');
    board.following = 8;
    await pass(3000);
    assert.equal(board.doc.pageid, 11);
    assert.ok(board.ui.editor);
    board.ui.finishEdit();
    board.following = 8;
    await pass(5000);
    assert.equal(board.doc.pageid, 12);
});

test('two requests that fail at the same moment after a new login are both repeated', async() => {
    page('', {url: 'https://moodle.test/mod/collabwhiteboard/view.php?id=4'});
    const {request} = await load('request');
    const config = globalThis.stubsOfMoodle('core/config');
    server.answers({
        some_service: () => {
            if (config.sesskey !== 'fresh') {
                throw refusal('invalidsesskey');
            }
            return {done: true};
        },
        'view.php': 'M.cfg = {"sesskey":"fresh","userId":3}',
    });
    const ask = () => request('some_service', {}, 1000);
    assert.deepEqual(await Promise.all([ask(), ask()]), [{done: true}, {done: true}]);
    // One of them needs the page only after the other one has the key.
    config.sesskey = 'key';
    const first = ask();
    config.sesskey = 'fresh';
    assert.deepEqual(await first, {done: true});
});
