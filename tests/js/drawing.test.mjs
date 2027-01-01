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
 * Drawing, writing and the dialogues of the board.
 *
 * @module     mod_collabwhiteboard/tests
 * @copyright  2026 Fliega {@link http://fliega.com}
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import assert from 'node:assert/strict';
import {afterEach, test} from 'node:test';
import {key, load, page, send, text, texts, type} from './kit/moodle.mjs';
import {button, drag, during, end, item, open, otherDeletes, others, pass, remote, requests, server, toasts} from './site.mjs';

afterEach(end);

const ids = (board) => board.doc.list().map((row) => row.id);
const types = (board) => board.doc.list().map((row) => row.t);

test('a connector that is cancelled leaves nothing behind', async() => {
    const board = await open();
    board.setTool('line');
    drag(board, [[100, 100], [200, 200], [300, 220]], {hold: true});
    assert.ok(board.doc.get('ghost'), 'the preview');
    key(board.root, 'Escape');
    assert.deepEqual(ids(board), []);
    drag(board, [[300, 220]], {});
    board.setTool('line');
    drag(board, [[100, 100], [200, 200], [300, 220]]);
    assert.deepEqual(types(board), ['line']);
    board.undo();
    assert.deepEqual(ids(board), []);
});

test('a second finger ends the connector and starts to zoom', async() => {
    const board = await open();
    board.setTool('line');
    drag(board, [[100, 100], [200, 200]], {hold: true});
    drag(board, [[400, 400], [500, 500]], {hold: true, id: 2});
    assert.deepEqual(ids(board), []);
    assert.ok(board.R.view.z > 1);
});

test('undo still works after the page was changed in the middle of a stroke', async() => {
    const board = await open();
    board.setTool('pen');
    drag(board, [[100, 100], [140, 120], [200, 150]], {hold: true});
    board.openPage(12);
    await pass(200);
    assert.equal(board.docs.get(11).txDepth, 0);
    assert.equal(board.docs.get(11).undoStack.length, 1);
    await during(board.switchPage(11));
    board.undo();
    assert.deepEqual(ids(board), []);
});

test('a note written when the page changes is saved first', async() => {
    const board = await open();
    board.ui.edit(board.doc.create('sticky', {x: 0, y: 0, w: 200, h: 200, tx: ''}));
    type(board.ui.editor.ta, 'Last words');
    await during(board.switchPage(12));
    assert.equal(board.doc.pageid, 12);
    assert.equal(board.ui.editor, null);
    assert.deepEqual([...remote.pages.get(11).items.values()].map((row) => row.d.tx), ['Last words']);
});

test('every tool makes its item, and one step takes it back', async() => {
    const board = await open();
    for (const [tool, made] of [['rect', 'rect'], ['ellipse', 'ellipse'], ['star', 'star'], ['frame', 'frame'], ['pen', 'pen'], ['marker', 'pen'], ['sticky', 'sticky'], ['emoji', 'emoji'],
        ['line', 'line'], ['text', 'text']]) {
        board.setTool(tool);
        drag(board, [[300, 300], [360, 340], [420, 380]]);
        if (tool === 'text') {
            type(board.ui.editor.ta, 'Some text');
        }
        board.ui.finishEdit();
        assert.deepEqual(types(board), [made], tool);
        while (board.doc.undoStack.length) {
            board.undo();
        }
        assert.deepEqual(types(board), [], tool);
    }
});

test('a text made with a double click can be taken back', async() => {
    const board = await open();
    board.setTool('select');
    send(board.canvas, 'dblclick', {clientX: 300, clientY: 300});
    type(board.ui.editor.ta, 'Title');
    board.ui.finishEdit();
    assert.deepEqual(types(board), ['text']);
    board.undo();
    board.undo();
    assert.deepEqual(types(board), []);
});

test('an item that somebody else deletes while I move, lock or order it does no harm', async() => {
    const board = await open({caps: {manage: true}, before: () => others(11, item('a'), item('b', 'sticky', {x: 400}))});
    board.zoomTo(1);
    const [x, y] = board.R.toScreen(60, 60);
    board.tools.select(['a']);
    drag(board, [[x, y], [x + 40, y + 40]], {hold: true});
    others(11, item('a', 'sticky', {}, {x: 1, v: 100}));
    await pass(4000);
    board.canvas.dispatchEvent(new globalThis.PointerEvent('pointermove', {clientX: x + 80, clientY: y + 80, pointerId: 1}));
    board.canvas.dispatchEvent(new globalThis.PointerEvent('pointerup', {clientX: x + 80, clientY: y + 80, pointerId: 1}));
    board.doc.setMeta('a', {l: 1});
    board.doc.front('a');
    board.doc.back('unknown');
    assert.equal(board.doc.patch('a', {x: 1}), null);
    assert.deepEqual(ids(board), ['b']);
    assert.equal(board.doc.pending.size, 0);
});

test('a vote counts only while its item exists', async() => {
    const board = await open({set: {mv: 1}, before: () => others(11, item('a'), item('b'))});
    board.toggleVote(board.doc.get('a'));
    board.toggleVote(board.doc.get('b'));
    assert.ok(toasts(board).includes(text('js_novotes')));
    await pass(2000);
    otherDeletes(11, 'a');
    await pass(4000);
    assert.equal(board.votesUsed(), 0);
    board.toggleVote(board.doc.get('b'));
    assert.equal(board.votesUsed(), 1);
    board.toggleVote(board.doc.get('b'));
    assert.equal(board.votesUsed(), 0);
});

test('people without the right to draw get no tools and no pages, with the right reason', async() => {
    const board = await open({caps: {draw: false}, before: () => others(11, item('a'))});
    assert.ok(board.readOnly);
    assert.ok(board.root.classList.contains('cwb-readonly'));
    assert.throws(() => button(board, text('js_page_add')), /no button/);
    board.setTool('rect');
    drag(board, [[300, 300], [400, 400]]);
    assert.deepEqual(ids(board), ['a']);
    assert.ok(toasts(board).includes(text('js_viewonlyboard')));
});

test('a full board says so', async() => {
    const board = await open({maxelements: 1, before: () => others(11, item('a'))});
    board.setTool('rect');
    drag(board, [[300, 300], [400, 400]]);
    assert.ok(toasts(board).includes(text('js_boardfull')));
});

test('two quick clicks run a dialogue once', async() => {
    const board = await open({caps: {manage: true}});
    board.ui.panels.confirm('Sure?', () => board.admin('clear'));
    const ok = button(board, text('js_ok'));
    ok.click();
    ok.click();
    await pass(200);
    assert.equal(requests('admin_action').length, 1);
    assert.equal(board.ui.panels.modal, null);
});

test('a slow answer does not close the dialogue opened after it', async() => {
    const board = await open({caps: {manage: true}});
    let answer;
    board.ui.panels.confirm('First', () => new Promise((resolve) => {
        answer = resolve;
    }));
    button(board, text('js_ok')).click();
    board.ui.panels.closeModal();
    board.ui.panels.linkDialog();
    answer();
    await pass(100);
    assert.ok(board.ui.panels.modal.el.textContent.includes(text('js_link_url')));
});

test('the history saves one version for two clicks and names a failure', async() => {
    const board = await open({caps: {manage: true}});
    server.answers({mod_collabwhiteboard_snapshots: () => ({list: JSON.stringify([{id: 1, name: 'A & B <i>', auto: 0, count: 1, time: Date.now() / 1000 - 65},
        {id: 2, name: 'Old', auto: 1, count: 6, time: Date.now() / 1000 - 7200}])})});
    board.ui.panels.open('history');
    await pass(100);
    const words = board.ui.panels.body.textContent;
    for (const part of ['A & B <i>', '1m ago, 1 item', '2h ago, 6 items']) {
        assert.ok(words.includes(part), part);
    }
    assert.ok(!words.includes('1 items'));
    const save = button(board, text('js_save_version'));
    save.click();
    save.click();
    await pass(100);
    assert.equal(requests('snapshots').filter(({action}) => action === 'save').length, 1);
    server.state = 'refused';
    button(board, text('js_restore')).click();
    button(board, text('js_ok')).click();
    await pass(100);
    assert.ok(toasts(board).includes(text('js_connectionlost')));
});

test('the page menu works with a title full of signs', async() => {
    const board = await open();
    await during(board.pageAction('rename', 12, '$& <b>"\'$1'));
    await during(board.switchPage(12));
    button(board, '2$& <b>"\'$1').click();
    button(board, text('js_page_delete')).click();
    assert.ok(board.ui.panels.modal.el.textContent.includes('Delete the page "$& <b>"\'$1" and everything on it?'));
    button(board, text('js_ok')).click();
    await pass(500);
    assert.deepEqual(board.pages.map((one) => one.id), [11]);
    assert.equal(board.doc.pageid, 11);
});

test('broken items of a file or of another program do not stop the board', async() => {
    const board = await open({before: () => others(11, {...item('l', 'line'), d: {}}, {...item('p', 'pen'), d: []})});
    board.tools.select(['l', 'p']);
    board.nudge(5, 5);
    board.copy();
    board.pasteItems([{id: 'x', t: 'line', d: {}}, {id: 'y', t: 'rect', d: {x: 'a'}}, {id: 'z', t: 'pen', d: {pts: [1, null]}}, {id: 'v', t: 'vote', d: {ta: 'l'}},
        {id: 'u', t: 'link', d: {x: 1, y: 1, ur: 'javascript:alert(1)'}}, {id: 'g', t: 'rect', d: {x: 1, y: 1, w: 10, h: 10}}]);
    assert.deepEqual(types(board).sort(), ['line', 'pen', 'rect']);
    assert.ok(Number.isFinite(board.doc.list().find((row) => row.t === 'rect').d.x));
});

test('the next person at the computer does not get what was copied', async() => {
    const board = await open();
    board.tools.select([board.doc.create('sticky', {x: 0, y: 0, w: 200, h: 200, tx: 'Mine'}).id]);
    board.copy();
    board.clip = null;
    board.paste();
    assert.equal(board.doc.count(), 2);
    globalThis.stubsOfMoodle('core/config').userId = 9;
    board.paste();
    assert.equal(board.doc.count(), 2);
});

test('a pasted text never ends with half of an emoji', async() => {
    const board = await open();
    document.activeElement?.blur?.();
    board.root.focus();
    const line = 'x'.repeat(399) + '\u{1F600}\u{1F600}';
    document.dispatchEvent(Object.assign(new globalThis.Event('paste', {cancelable: true}), {clipboardData: {files: [], getData: () => `${line}\n\nSecond`}}));
    const made = board.doc.list().map((row) => row.d.tx).sort();
    assert.equal(made.length, 2);
    assert.ok(made.every((tx) => tx.isWellFormed()));
    assert.equal([...made[1]].length, 400);
});

test('one thing and several things have their own words', async() => {
    const board = await open({before: () => others(11, item('a'), item('b', 'sticky', {}, {u: 3}), item('c', 'sticky', {}, {u: 3}),
        item('q', 'comment', {tx: 'Why?'}), item('r', 'reply', {pa: 'q', tx: 'So'}))});
    board.ui.panels.open('people');
    assert.ok(board.ui.panels.body.textContent.includes('2 items'));
    assert.match(board.ui.panels.body.textContent, /Lena Fischer1 item(?!s)/);
    board.ui.panels.open('comments');
    assert.ok(board.ui.panels.body.textContent.includes('1 reply'));
    board.ui.panels.open('outline');
    assert.ok(board.ui.panels.body.textContent.includes('sticky notes: 3'));
});

test('a note at the edge comes into view before somebody writes in it', async() => {
    const board = await open({before: () => others(11, item('a', 'sticky', {x: 5000, y: 3000}), item('b', 'sticky', {x: 100, y: 100, w: 20, h: 20}))});
    const place = () => ['left', 'top', 'width', 'height'].map((side) => parseFloat(board.ui.editor.ta.style[side]));
    for (const [x, y] of [[4100, 2400], [5900, 3900], [5150, 3150]]) {
        board.setView(x, y, 1);
        board.ui.edit(board.doc.get('a'));
        const [left, top, width, height] = place();
        assert.ok(left >= 0 && top >= 0 && left + width <= 1000 && top + height <= 700, String([left, top]));
        board.ui.finishEdit();
    }
    // A note in the middle does not move the board, and a huge one starts at the edge.
    board.setView(4700, 2700, 1);
    board.ui.edit(board.doc.get('a'));
    assert.deepEqual([board.R.view.x, board.R.view.y], [4700, 2700]);
    board.ui.finishEdit();
    board.setView(5100, 3100, 8);
    board.ui.edit(board.doc.get('a'));
    assert.deepEqual(place().slice(0, 2).map(Math.round), [12, 12]);
});

test('every dialogue and menu opens with texts that exist', async() => {
    const board = await open({caps: {manage: true}, before: () => others(11, item('a'), item('t', 'timer', {du: 60}), item('k', 'link', {ur: 'https://example.org', tt: 'Site'}))});
    const {panels} = board.ui;
    for (const name of ['templates', 'exportDialog', 'importDialog', 'settings', 'prefs', 'shortcuts', 'linkDialog', 'timerDialog', 'palette']) {
        panels[name]();
        assert.ok(panels.modal, name);
        // A text that is missing shows its key.
        assert.doesNotMatch(panels.modal.el.textContent, /\b(tpl|tool|pref|set|export|sc|shape|panel|cmd)_\w+/, name);
        panels.closeModal();
    }
    for (const id of ['a', 't', 'k']) {
        board.tools.select([id]);
        assert.ok(!board.ui.ctx.hidden, id);
        send(board.canvas, 'contextmenu', {clientX: 500, clientY: 350});
        board.ui.closeMenus();
    }
    for (const id of ['select', 'sticky', 'shapes', 'line', 'pen', 'emoji', 'more']) {
        board.ui.flyout(id);
        assert.ok(board.ui.pop, id);
    }
});

test('the modules only use texts of the language file', async() => {
    const {readFileSync, readdirSync} = await import('node:fs');
    const folder = new URL('../../amd/src/', import.meta.url);
    const code = readdirSync(folder).map((name) => readFileSync(new URL(name, folder), 'utf8')).join('\n');
    const used = [...code.matchAll(/\bt\('([a-z0-9_]+)'[,)]/g)].map((found) => found[1]);
    assert.ok(used.length > 150);
    assert.deepEqual([...new Set(used)].filter((name) => !(`js_${name}` in texts)), []);
});

test('an exported board can be read again, with all its signs', async() => {
    const board = await open({before: () => others(11, item('a', 'sticky', {tx: '</text><script>alert(1)</script> & p<0.05 \u{1F600}'}),
        item('b', 'rect', {x: 300}), item('l', 'line', {pts: [0, 0, 300, 0], bs: 'a', be: 'b', ea: 'arrow'}))});
    const exporter = await load('exporter');
    const file = JSON.parse(exporter.boardFile(board.doc, 'Ideas'));
    assert.equal(file.cwb, 1);
    board.pasteItems(file.els, [0, 0]);
    assert.equal(board.doc.count(), 6);
    const copy = board.doc.list().filter((row) => row.t === 'line').find((row) => row.id !== 'l');
    assert.ok(board.doc.get(copy.d.bs) && copy.d.bs !== 'a');
    const svg = await exporter.svg(board.R, {});
    assert.ok(!svg.includes('<script>'));
    assert.ok(svg.includes('p&lt;0.05'));
});

test('small helpers', async() => {
    page();
    const util = await load('util');
    const t = util.makeT({one: '{$a} and {$a}', two: '{$a->x} of {$a->y}'});
    assert.equal(t('one', '$&'), '$& and $&');
    assert.equal(t('two', {x: '$1', y: 2}), '$1 of 2');
    assert.equal(util.initials('\u{1F600}na Beta'), '\u{1F600}B');
    assert.equal(util.initials(''), '?');
    assert.equal(util.webUrl('javascript:alert(1)'), '');
    assert.equal(util.esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
    let runs = 0;
    const failing = util.once(async() => {
        runs++;
        throw new Error('no');
    });
    await assert.rejects(failing());
    await assert.rejects(failing());
    assert.equal(runs, 2, 'it can be repeated after a failure');
});
