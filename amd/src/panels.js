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
 * Side panels and dialogs: people, comments, outline and search, history, templates, export, settings, preferences,
 * shortcuts and the command palette.
 *
 * @module     mod_collabwhiteboard/panels
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable max-len */

import {h, icon, initials, ink, ago, countText, debounce, once} from 'mod_collabwhiteboard/util';
import * as G from 'mod_collabwhiteboard/geom';
import * as Api from 'mod_collabwhiteboard/api';
import {TEMPLATES, instantiate} from 'mod_collabwhiteboard/templates';
import * as Exporter from 'mod_collabwhiteboard/exporter';

const SHORTCUTS = [
    ['shortcuts_tools', [['V', 'tool_select'], ['H', 'tool_hand'], ['N / S', 'tool_sticky'], ['T', 'tool_text'], ['R', 'shape_rect'], ['O', 'shape_ellipse'],
        ['D', 'shape_diamond'], ['L / A', 'tool_connector'], ['P', 'tool_pen'], ['M', 'tool_marker'], ['E', 'tool_eraser'], ['F', 'tool_frame'],
        ['C', 'tool_comment'], ['U', 'tool_vote'], ['Q', 'tool_stamp'], ['Z', 'tool_laser'], ['I', 'tool_image']]],
    ['shortcuts_edit', [['Ctrl+Z', 'undo'], ['Ctrl+Shift+Z', 'redo'], ['Ctrl+C / X / V', 'sc_clipboard'], ['Ctrl+D', 'duplicate'], ['Del', 'delete'],
        ['Ctrl+G', 'group'], ['Ctrl+Shift+G', 'ungroup'], ['Ctrl+A', 'select_all'], ['Enter', 'edit_text'], ['Tab', 'sc_tab'], ['Arrows', 'sc_nudge'],
        ['Alt+drag', 'sc_altdrag'], ['Shift', 'sc_shift'], [']  [', 'sc_order']]],
    ['shortcuts_view', [['Space+drag', 'sc_space'], ['Ctrl+wheel', 'sc_zoomwheel'], ['+ / -', 'sc_zoomkeys'], ['0 / Shift+1', 'zoom_fit'], ['1', 'zoom_reset'],
        ['Ctrl+K', 'palette'], ['?', 'shortcuts'], ['Esc', 'sc_escape']]],
];

export class Panels {
    constructor(B, ui) {
        this.B = B;
        this.ui = ui;
        this.t = (k, a) => B.t(k, a);
        this.current = null;
        this.modal = null;
        this.refreshSoon = debounce(() => this.refresh(), 250);
    }

    build() {
        const t = this.t;
        this.title = h('h2', {"class": 'cwb-drawer-title'});
        this.body = h('div', {"class": 'cwb-drawer-body'});
        this.drawer = h('aside', {"class": 'cwb-drawer cwb-card', hidden: true, 'aria-label': t('panel')}, [
            h('div', {"class": 'cwb-drawer-head'}, [this.title,
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('close'), 'aria-label': t('close'), onclick: () => this.close()}, [icon('fa-xmark')])]),
            this.body,
        ]);
        this.ui.ui.appendChild(this.drawer);
    }

    // ------------------------------------------------------------------ drawer

    toggle(id) {
        if (this.current === id) {
            this.close();
        } else {
            this.open(id);
        }
    }

    open(id) {
        this.current = id;
        this.drawer.hidden = false;
        this.ui.root.classList.add('cwb-drawer-open');
        this.ui.reposition();
        for (const [k, b] of Object.entries(this.ui.drawerBtns)) {
            b.classList.toggle('on', k === id);
        }
        this.refresh();
    }

    close() {
        this.current = null;
        this.drawer.hidden = true;
        this.ui.root.classList.remove('cwb-drawer-open');
        this.ui.reposition();
        Object.values(this.ui.drawerBtns).forEach((b) => b.classList.remove('on'));
        this.ui.root.focus({preventScroll: true});
        this.B.R.resize();
    }

    docChanged() {
        if (this.current === 'comments' || this.current === 'outline' || this.current === 'people') {
            this.refreshSoon();
        }
    }

    refresh(which) {
        if (!this.current || (which && which !== this.current && which !== 'selection')) {
            return;
        }
        if (which === 'selection') {
            return;
        }
        const map = {people: () => this.peoplePanel(), comments: () => this.commentsPanel(), outline: () => this.outlinePanel(), history: () => this.historyPanel()};
        if (map[this.current]) {
            this.title.textContent = this.t('panel_' + this.current);
            if (this.current === 'outline' && this.searchBox && this.body.contains(this.searchBox)) {
                this.outlineResults();
                return;
            }
            this.ui.keepFocus(() => map[this.current]());
        }
    }

    peoplePanel() {
        const B = this.B;
        const t = this.t;
        const rows = [];
        const stats = new Map();
        for (const r of B.doc.list()) {
            if (!['vote', 'reply', 'comment'].includes(r.t)) {
                stats.set(r.u, (stats.get(r.u) || 0) + 1);
            }
        }
        const person = (id, name, color, extra, you) => h('li', {"class": 'cwb-person'}, [
            h('span', {"class": 'cwb-avatar', style: {background: color, color: ink(color)}, text: initials(name)}),
            h('span', {"class": 'cwb-pname'}, [h('strong', {text: name + (you ? ' (' + t('you') + ')' : '')}), h('small', {"class": 'text-muted', text: extra.text || ''})]),
            extra.action || null,
        ]);
        const mine = person(B.me.id, B.me.name, B.me.color, {text: countText(t, 'items', stats.get(B.me.id) || 0)}, true);
        rows.push(mine);
        for (const p of B.people.values()) {
            const bits = [];
            if (p.present) {
                bits.push(t('presenting'));
            }
            if (p.hand) {
                bits.push('✋ ' + t('hand_raised'));
            }
            if (p.idle) {
                bits.push(t('idle'));
            }
            bits.push(countText(t, 'items', stats.get(p.id) || 0));
            const follow = h('button', {type: 'button', "class": 'btn btn-sm ' + (B.following === p.id ? 'btn-primary' : 'btn-outline-secondary'),
                text: B.following === p.id ? t('unfollow') : t('follow'), onclick: () => B.follow(B.following === p.id ? 0 : p.id)});
            rows.push(person(p.id, p.name, p.color, {text: bits.join(' · '), action: follow}, false));
        }
        const others = [...stats.keys()].filter((id) => id !== B.me.id && !B.people.has(id));
        const kids = [h('div', {"class": 'cwb-sectionhead', text: t('online_n', B.people.size + 1)}), h('ul', {"class": 'cwb-list'}, rows)];
        if (B.manage) {
            kids.push(h('div', {"class": 'cwb-actions'}, [
                h('button', {type: 'button', "class": 'btn btn-sm btn-primary', onclick: () => B.summon(), text: t('summon')}),
            ]));
        }
        if (others.length) {
            kids.push(h('div', {"class": 'cwb-sectionhead', text: t('contributors')}));
            kids.push(h('ul', {"class": 'cwb-list'}, others.map((id) => {
                const u = B.users[id] || {n: '?', c: '#adb5bd'};
                return person(id, u.n, u.c, {text: countText(t, 'items', stats.get(id) || 0)}, false);
            })));
        }
        this.body.replaceChildren(...kids);
    }

    commentsPanel() {
        const B = this.B;
        const t = this.t;
        const filter = this.cfilter || 'open';
        const all = B.doc.list().filter((r) => r.t === 'comment');
        const shown = all.filter((r) => filter === 'all' || (filter === 'open' ? !r.d.rs : !!r.d.rs));
        const tabs = h('div', {"class": 'cwb-segment', role: 'tablist'}, ['open', 'resolved', 'all'].map((f) => h('button', {type: 'button', role: 'tab',
            'aria-selected': f === filter ? 'true' : 'false', "class": f === filter ? 'on' : '', text: t('filter_' + f), onclick: () => {
                this.cfilter = f;
                this.commentsPanel();
            }})));
        const list = shown.length ? h('ul', {"class": 'cwb-list'}, shown.map((r) => {
            const replies = (B.doc.derived().replies.get(r.id) || []).length;
            const u = B.users[r.u] || {n: '?', c: '#adb5bd'};
            return h('li', {}, [h('button', {type: 'button', "class": 'cwb-rowbtn', onclick: () => {
                B.tools.select([r.id]);
                B.centerOn(r);
                this.ui.openComment(r.id, false);
            }}, [
                h('span', {"class": 'cwb-avatar', style: {background: u.c, color: ink(u.c)}, text: initials(u.n)}),
                h('span', {"class": 'cwb-pname'}, [h('strong', {text: u.n}), h('span', {"class": 'cwb-excerpt', text: (r.d.tx || t('comment_empty')).slice(0, 140)}),
                    replies ? h('small', {"class": 'text-muted', text: countText(t, 'replies', replies)}) : null]),
            ])]);
        })) : h('p', {"class": 'cwb-empty', text: t('no_comments')});
        this.body.replaceChildren(tabs, list);
    }

    outlinePanel() {
        const t = this.t;
        this.searchBox = h('input', {type: 'search', "class": 'form-control form-control-sm', placeholder: t('search_board'), 'aria-label': t('search_board'),
            oninput: () => this.outlineResults()});
        this.results = h('div', {"class": 'cwb-results'});
        this.body.replaceChildren(h('div', {"class": 'cwb-search'}, [this.searchBox]), this.results);
        this.outlineResults();
    }

    outlineResults() {
        const B = this.B;
        const t = this.t;
        const q = (this.searchBox.value || '').trim().toLowerCase();
        const items = [];
        const rows = B.doc.list().filter((r) => !['vote', 'reply'].includes(r.t));
        const label = (r) => String(r.d.tt || r.d.tx || r.d.ur || '').replace(/\s+/g, ' ');
        if (!q) {
            const frames = rows.filter((r) => r.t === 'frame').sort((a, b) => (a.d.y - b.d.y) || (a.d.x - b.d.x));
            items.push(h('div', {"class": 'cwb-sectionhead', text: t('frames')}));
            if (!frames.length) {
                items.push(h('p', {"class": 'cwb-empty', text: t('no_frames')}));
            }
            frames.forEach((r) => items.push(this.hit(r, label(r) || t('frame_untitled'), 'fa-border-all')));
            const stickies = rows.filter((r) => r.t === 'sticky').length;
            items.push(h('div', {"class": 'cwb-sectionhead', text: t('summary')}));
            items.push(h('p', {"class": 'text-muted small', text: t('summary_text', {items: rows.length, stickies, comments: rows.filter((r) => r.t === 'comment').length})}));
        } else {
            const found = rows.filter((r) => label(r).toLowerCase().includes(q) || ((B.users[r.u] || {n: ''}).n.toLowerCase().includes(q) && !B.set.an));
            items.push(h('div', {"class": 'cwb-sectionhead', text: t('results_n', found.length)}));
            found.slice(0, 80).forEach((r) => items.push(this.hit(r, label(r) || t('type_' + r.t), 'fa-magnifying-glass')));
        }
        this.results.replaceChildren(...items);
    }

    hit(row, text, ic) {
        const B = this.B;
        const u = B.users[row.u];
        return h('button', {type: 'button', "class": 'cwb-rowbtn', onclick: () => {
            B.tools.select([row.id]);
            B.zoomFit(false, [row]);
            if (B.R.view.z > 1.2) {
                B.zoomTo(1.2);
            }
        }}, [icon(ic), h('span', {"class": 'cwb-pname'}, [h('span', {"class": 'cwb-excerpt', text: text.slice(0, 120)}), u && !B.set.an ? h('small', {"class": 'text-muted', text: u.n}) : null])]);
    }

    /**
     * Changes the saved versions of the page. Says why if the server refuses it.
     *
     * @param {string} action save, restore or delete.
     * @param {number} id Version, 0 for a new one.
     * @param {string} name Name of a new version.
     * @returns {Promise<boolean>} Whether it worked.
     */
    async changeVersion(action, id, name = '') {
        try {
            await Api.snapshots(this.B.cfg.boardid, this.B.doc.pageid, action, id, name);
            return true;
        } catch (e) {
            this.ui.toast(this.B.reason(e), 'danger', 8000);
            return false;
        }
    }

    async historyPanel() {
        const B = this.B;
        const t = this.t;
        this.body.replaceChildren(h('p', {"class": 'cwb-empty', text: t('loading')}));
        let list;
        try {
            list = await Api.snapshots(B.cfg.boardid, B.doc.pageid, 'list');
        } catch (e) {
            this.body.replaceChildren(h('p', {"class": 'cwb-empty', text: B.reason(e)}));
            return;
        }
        if (this.current !== 'history') {
            return;
        }
        const kids = [];
        if (B.manage) {
            const input = h('input', {type: 'text', "class": 'form-control form-control-sm', placeholder: t('version_name'), maxlength: 80, 'aria-label': t('version_name')});
            kids.push(h('div', {"class": 'cwb-savever'}, [input, h('button', {type: 'button', "class": 'btn btn-sm btn-primary', text: t('save_version'), onclick: once(async() => {
                if (await this.changeVersion('save', 0, input.value.trim())) {
                    this.ui.toast(t('version_saved'), 'success');
                    this.historyPanel();
                }
            })})]));
        }
        kids.push(list.length ? h('ul', {"class": 'cwb-list'}, list.map((s) => h('li', {"class": 'cwb-version'}, [
            h('span', {"class": 'cwb-pname'}, [h('strong', {text: s.name || (s.auto ? t('autosaved') : t('version'))}),
                h('small', {"class": 'text-muted', text: t('version_info', {ago: ago(s.time, B.sync.serverNow()), items: countText(t, 'items', s.count)})})]),
            B.manage ? h('button', {type: 'button', "class": 'btn btn-sm btn-outline-secondary', text: t('restore'), onclick: () => this.confirm(t('restore_q'), async() => {
                if (await this.changeVersion('restore', s.id)) {
                    B.sync.schedule(0);
                    this.ui.toast(t('version_restored'), 'success');
                }
            })}) : null,
            B.manage ? h('button', {type: 'button', "class": 'cwb-iconbtn danger', title: t('delete'), 'aria-label': t('delete'), onclick: once(async() => {
                if (await this.changeVersion('delete', s.id)) {
                    this.historyPanel();
                }
            })}, [icon('fa-trash')]) : null,
        ]))) : h('p', {"class": 'cwb-empty', text: t('no_versions')}));
        this.body.replaceChildren(...kids);
    }

    // ------------------------------------------------------------------ modal plumbing

    closeModal() {
        if (this.modal) {
            this.modal.el.remove();
            const back = this.modal.back;
            this.modal = null;
            if (back && back.isConnected) {
                back.focus();
            }
        }
    }

    /**
     * Opens a dialog.
     *
     * @param {string} title Title.
     * @param {HTMLElement|HTMLElement[]} body Body.
     * @param {Object[]} buttons Footer buttons: {text, primary, onclick (return false to keep open)}.
     * @param {Object} opts wide.
     * @returns {HTMLElement}
     */
    dialog(title, body, buttons = [], opts = {}) {
        this.closeModal();
        this.ui.closeMenus();
        const t = this.t;
        const id = 'cwb-dlg-' + Math.random().toString(36).slice(2, 7);
        const foot = buttons.map((b) => h('button', {type: 'button', "class": 'btn ' + (b.primary ? 'btn-primary' : 'btn-secondary'), text: b.text, onclick: once(async() => {
            const res = b.onclick ? await b.onclick() : undefined;
            if (res !== false && this.modal && this.modal.el === el) {
                this.closeModal();
            }
        })}));
        const el = h('div', {"class": 'cwb-modal'}, [h('div', {"class": 'cwb-dialog cwb-card' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id}, [
            h('div', {"class": 'cwb-dhead'}, [h('h2', {id, text: title}),
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('close'), 'aria-label': t('close'), onclick: () => this.closeModal()}, [icon('fa-xmark')])]),
            h('div', {"class": 'cwb-dbody'}, Array.isArray(body) ? body : [body]),
            foot.length ? h('div', {"class": 'cwb-dfoot'}, foot) : null,
        ])]);
        el.addEventListener('pointerdown', (e) => {
            if (e.target === el) {
                this.closeModal();
            }
        });
        el.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
                this.closeModal();
            }
            if (e.key === 'Tab') {
                const f = [...el.querySelectorAll('button:not([disabled]), input, select, textarea, a[href]')];
                if (f.length) {
                    const first = f[0];
                    const last = f[f.length - 1];
                    if (e.shiftKey && document.activeElement === first) {
                        e.preventDefault();
                        last.focus();
                    } else if (!e.shiftKey && document.activeElement === last) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            }
        });
        this.ui.layer.appendChild(el);
        this.modal = {el, back: document.activeElement};
        const focus = el.querySelector('[data-autofocus]') || el.querySelector('input, select, textarea, .btn-primary');
        if (focus) {
            focus.focus();
        }
        return el;
    }

    prompt(title, value, onok) {
        const input = h('input', {type: 'text', "class": 'form-control', value, maxlength: 120, 'data-autofocus': '', 'aria-label': title});
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const v = input.value.trim();
                this.closeModal();
                if (v) {
                    onok(v);
                }
            }
        });
        this.dialog(title, input, [{text: this.t('cancel')}, {text: this.t('ok'), primary: true, onclick: () => {
            const v = input.value.trim();
            if (v) {
                onok(v);
            }
        }}]);
    }

    confirm(text, onok) {
        this.dialog(this.t('confirm'), h('p', {text}), [{text: this.t('cancel')}, {text: this.t('ok'), primary: true, onclick: () => onok()}]);
    }

    // ------------------------------------------------------------------ templates

    templates() {
        const B = this.B;
        const t = this.t;
        const strings = new Proxy({}, {get: (o, k) => t('tpl_' + String(k))});
        const grid = h('div', {"class": 'cwb-tplgrid'}, TEMPLATES.map((tpl) => h('button', {type: 'button', "class": 'cwb-tpl', onclick: () => {
            this.closeModal();
            const c = B.viewCenter();
            B.addTemplate(tpl, instantiate(tpl, strings, c[0], c[1]));
        }}, [
            h('span', {"class": 'cwb-tplicon', style: {background: tpl.colour}}, [icon(tpl.icon)]),
            h('strong', {text: t('tplname_' + tpl.key)}),
            h('span', {"class": 'text-muted small', text: t('tpldesc_' + tpl.key)}),
        ])));
        this.dialog(t('tool_templates'), grid, [{text: t('close')}], {wide: true});
    }

    // ------------------------------------------------------------------ export / import

    exportDialog(selectionOnly = false) {
        const B = this.B;
        const t = this.t;
        if (!B.caps.export) {
            this.ui.toast(t('cannotexport'), 'warning');
            return;
        }
        const sel = B.tools.selected();
        const state = {format: 'png', scale: 2, transparent: false, only: selectionOnly && sel.length > 0, dark: B.R.dark};
        const radio = (name, value, label, checked) => h('label', {"class": 'cwb-opt'}, [
            h('input', {type: 'radio', name, value, checked: checked ? true : null, onchange: () => {
                state[name] = name === 'scale' ? Number(value) : value;
            }}), h('span', {text: label}),
        ]);
        const body = h('div', {"class": 'cwb-form'}, [
            h('fieldset', {}, [h('legend', {text: t('export_format')}),
                radio('format', 'png', 'PNG', true), radio('format', 'svg', 'SVG', false), radio('format', 'pdf', 'PDF', false), radio('format', 'json', t('export_boardfile'), false)]),
            h('fieldset', {}, [h('legend', {text: t('export_scale')}), radio('scale', '1', '1×', false), radio('scale', '2', '2×', true), radio('scale', '3', '3×', false)]),
            h('label', {"class": 'cwb-opt'}, [h('input', {type: 'checkbox', onchange: (e) => {
                state.transparent = e.target.checked;
            }}), h('span', {text: t('export_transparent')})]),
            sel.length ? h('label', {"class": 'cwb-opt'}, [h('input', {type: 'checkbox', checked: state.only ? true : null, onchange: (e) => {
                state.only = e.target.checked;
            }}), h('span', {text: t('export_selection_only', sel.length)})]) : null,
        ]);
        const name = (B.cfg.name + ' ' + ((B.pages.find((p) => p.id === B.doc.pageid) || {}).title || '')).replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'board';
        const run = async() => {
            const only = state.only ? new Set(sel.map((r) => r.id)) : null;
            const opts = {scale: state.scale, transparent: state.transparent, only, dark: state.dark};
            try {
                if (state.format === 'png') {
                    await Exporter.png(B.R, name, opts);
                } else if (state.format === 'svg') {
                    Exporter.download(new Blob([await Exporter.svg(B.R, opts)], {type: 'image/svg+xml'}), name + '.svg');
                } else if (state.format === 'pdf') {
                    Exporter.download(await Exporter.pdf(B.R, opts), name + '.pdf');
                } else {
                    Exporter.download(new Blob([Exporter.boardFile(B.doc, B.cfg.name)], {type: 'application/json'}), name + '.cwb.json');
                }
            } catch (e) {
                this.ui.toast(t('export_failed'), 'danger');
            }
        };
        const copy = async() => {
            try {
                const only = state.only ? new Set(sel.map((r) => r.id)) : null;
                const blob = await Exporter.png(B.R, null, {scale: 2, only, transparent: state.transparent});
                await navigator.clipboard.write([new window.ClipboardItem({'image/png': blob})]);
                this.ui.toast(t('copied_image'), 'success');
            } catch (e) {
                this.ui.toast(t('export_failed'), 'danger');
            }
        };
        const buttons = [{text: t('close')}];
        if (navigator.clipboard && window.ClipboardItem) {
            buttons.splice(0, 0, {text: t('copy_image'), onclick: async() => {
                await copy();
                return false;
            }});
        }
        buttons.push({text: t('download'), primary: true, onclick: run});
        this.dialog(t('export'), body, buttons);
    }

    importDialog() {
        const B = this.B;
        const t = this.t;
        const input = h('input', {type: 'file', accept: '.json,application/json', "class": 'form-control', 'data-autofocus': ''});
        this.dialog(t('import'), [h('p', {text: t('import_help')}), input], [{text: t('cancel')}, {text: t('import'), primary: true, onclick: async() => {
            const f = input.files[0];
            if (!f) {
                return false;
            }
            try {
                const data = JSON.parse(await f.text());
                if (!data || data.cwb !== 1 || !Array.isArray(data.els)) {
                    throw new Error('format');
                }
                const items = data.els.filter((e) => e && typeof e.t === 'string' && e.d && typeof e.id === 'string').slice(0, 1500);
                B.pasteItems(items, B.viewCenter());
                B.zoomFit(false, B.tools.selected());
            } catch (e) {
                this.ui.toast(t('import_failed'), 'danger');
                return false;
            }
            return true;
        }}]);
    }

    // ------------------------------------------------------------------ settings

    settings() {
        const B = this.B;
        const t = this.t;
        if (!B.manage) {
            return;
        }
        const changes = {};
        const sel = (key, label, options, current) => h('label', {"class": 'cwb-field'}, [h('span', {text: label}), h('select', {"class": 'form-select', onchange: (e) => {
            changes[key] = isNaN(e.target.value) ? e.target.value : Number(e.target.value);
        }}, options.map(([v, l]) => h('option', {value: v, selected: String(v) === String(current) ? true : null, text: l})))]);
        const sw = (key, label, current, help, fixed) => h('label', {"class": 'cwb-switch'}, [h('input', {type: 'checkbox', "class": 'form-check-input', checked: current ? true : null,
            disabled: fixed ? true : null,
            onchange: (e) => {
                changes[key] = e.target.checked ? 1 : 0;
            }}), h('span', {}, [h('strong', {text: label}), help ? h('small', {"class": 'text-muted d-block', text: help}) : null])]);
        const act = (label, action, q, danger) => h('button', {type: 'button', "class": 'btn btn-sm ' + (danger ? 'btn-outline-danger' : 'btn-outline-secondary'), text: label, onclick: () => {
            this.confirm(q, async() => {
                const res = await B.admin(action);
                if (res) {
                    this.ui.toast(action === 'reveal' ? countText(t, 'revealed', res.count) : t('done'), 'success');
                }
            });
        }});
        const body = h('div', {"class": 'cwb-form'}, [
            sel('editmode', t('editmode'), [[0, t('editmode_everyone')], [1, t('editmode_own')], [2, t('editmode_view')]], B.set.em),
            sw('locked', t('set_lock'), B.set.lk, t('set_lock_help')),
            sw('votingopen', t('set_voting'), B.set.vo, t('set_voting_help')),
            h('label', {"class": 'cwb-field'}, [h('span', {text: t('maxvotes')}), h('input', {type: 'number', min: 1, max: 50, "class": 'form-control', value: B.set.mv, onchange: (e) => {
                changes.maxvotes = Number(e.target.value);
            }})]),
            sel('background', t('background'), ['dots', 'grid', 'lines', 'plain', 'dark'].map((k) => [k, t('background_' + k)]), B.set.bg),
            sw('privatenotes', t('privatenotes'), B.set.pn, t('privatenotes_help')),
            sw('anonymous', t('anonymous'), B.set.an, B.set.af ? t('anonymous_fixed') : t('anonymous_help'), B.set.af),
            h('div', {"class": 'cwb-sectionhead', text: t('set_tools')}),
            h('div', {"class": 'cwb-actions'}, [
                act(t('reveal_notes'), 'reveal', t('reveal_q')),
                act(t('clear_votes'), 'clearvotes', t('clear_votes_q'), true),
                act(t('clear_comments'), 'clearcomments', t('clear_comments_q'), true),
                act(t('clear_page'), 'clear', t('clear_page_q'), true),
            ]),
        ]);
        this.dialog(t('boardsettings'), body, [{text: t('cancel')}, {text: t('save'), primary: true, onclick: async() => {
            if (Object.keys(changes).length) {
                const res = await B.admin('settings', changes);
                if (res && changes.anonymous === 0 && B.set.an) {
                    // Somebody has added something since the dialog was opened.
                    this.ui.toast(t('anonymous_fixed'), 'warning');
                }
            }
        }}]);
    }

    prefs() {
        const B = this.B;
        const t = this.t;
        const sw = (key, label) => h('label', {"class": 'cwb-switch'}, [h('input', {type: 'checkbox', "class": 'form-check-input', checked: B.prefs[key] ? true : null,
            onchange: (e) => {
                B.prefs[key] = e.target.checked;
                B.savePrefs();
            }}), h('span', {}, [h('strong', {text: label})])]);
        const sel = (key, label, options) => h('label', {"class": 'cwb-field'}, [h('span', {text: label}), h('select', {"class": 'form-select', onchange: (e) => {
            B.prefs[key] = e.target.value;
            B.savePrefs();
        }}, options.map(([v, l]) => h('option', {value: v, selected: B.prefs[key] === v ? true : null, text: l})))]);
        this.dialog(t('prefs'), h('div', {"class": 'cwb-form'}, [
            sel('wheel', t('pref_wheel'), [['pan', t('pref_wheel_pan')], ['zoom', t('pref_wheel_zoom')]]),
            sel('board', t('pref_appearance'), [['auto', t('pref_auto')], ['light', t('pref_light')], ['dark', t('pref_dark')]]),
            sw('snap', t('pref_snap')), sw('guides', t('pref_guides')), sw('cursors', t('pref_cursors')), sw('authors', t('pref_authors')),
            sw('quickAdd', t('pref_quickadd')), sw('minimap', t('minimap')),
        ]), [{text: t('close'), primary: true}]);
    }

    shortcuts() {
        const t = this.t;
        const cols = SHORTCUTS.map(([head, rows]) => h('div', {"class": 'cwb-sc'}, [h('h3', {text: t(head)}), h('dl', {}, rows.flatMap(([k, l]) => [
            h('dt', {}, k.split(' / ').map((x, i) => [i ? ' / ' : '', h('kbd', {text: x})]).flat()), h('dd', {text: t(l)})]))]));
        this.dialog(t('shortcuts'), h('div', {"class": 'cwb-shortcuts'}, cols), [{text: t('close'), primary: true}], {wide: true});
    }

    linkDialog(row) {
        const B = this.B;
        const t = this.t;
        const url = h('input', {type: 'url', "class": 'form-control', placeholder: 'https://', value: row ? row.d.ur : '', 'data-autofocus': '', 'aria-label': t('link_url')});
        const title = h('input', {type: 'text', "class": 'form-control', value: row ? row.d.tt || '' : '', maxlength: 200, 'aria-label': t('link_title')});
        this.dialog(t('tool_link'), h('div', {"class": 'cwb-form'}, [
            h('label', {"class": 'cwb-field'}, [h('span', {text: t('link_url')}), url]), h('label', {"class": 'cwb-field'}, [h('span', {text: t('link_title')}), title]),
        ]), [{text: t('cancel')}, {text: t('ok'), primary: true, onclick: () => {
            let v = url.value.trim();
            if (!v) {
                return false;
            }
            if (!/^https?:\/\//i.test(v)) {
                v = 'https://' + v;
            }
            try {
                new URL(v);
            } catch (e) {
                url.classList.add('is-invalid');
                return false;
            }
            if (row) {
                B.doc.begin();
                B.doc.patch(row.id, {ur: v, tt: title.value.trim()});
                B.doc.end();
            } else {
                B.addLink(v, title.value.trim());
            }
            return true;
        }}]);
    }

    timerDialog(row) {
        const B = this.B;
        const t = this.t;
        const pick = (secs) => {
            this.closeModal();
            if (row) {
                B.doc.begin();
                B.doc.patch(row.id, {du: secs, ps: 1, en: undefined, lf: secs});
                B.doc.end();
            } else {
                B.addTimer(secs);
            }
        };
        const custom = h('input', {type: 'number', min: 1, max: 180, value: 5, "class": 'form-control', style: {maxWidth: '6rem'}, 'aria-label': t('minutes')});
        this.dialog(t('tool_timer'), h('div', {"class": 'cwb-form'}, [
            h('div', {"class": 'cwb-presets'}, [1, 3, 5, 10, 15, 30].map((m) => h('button', {type: 'button', "class": 'btn btn-outline-primary', text: t('minutes_n', m), onclick: () => pick(m * 60)}))),
            h('div', {"class": 'cwb-row'}, [custom, h('span', {text: t('minutes')}), h('button', {type: 'button', "class": 'btn btn-primary', text: t('ok'), onclick: () => {
                pick(Math.max(1, Math.min(180, Number(custom.value) || 5)) * 60);
            }})]),
        ]), [{text: t('cancel')}]);
    }

    // ------------------------------------------------------------------ command palette

    palette() {
        const B = this.B;
        const t = this.t;
        const cmds = [];
        const add = (label, ic, run, hint) => cmds.push({label, ic, run, hint: hint || ''});
        const tools = [['select', 'tool_select', 'select'], ['hand', 'tool_hand', 'hand'], ['sticky', 'tool_sticky', 'sticky'], ['text', 'tool_text', 'text'],
            ['rect', 'shape_rect', 'rect'], ['ellipse', 'shape_ellipse', 'ellipse'], ['diamond', 'shape_diamond', 'diamond'], ['line', 'tool_connector', 'arrow'],
            ['pen', 'tool_pen', 'pen'], ['marker', 'tool_marker', 'marker'], ['eraser', 'tool_eraser', 'eraser'], ['frame', 'tool_frame', 'frame'],
            ['comment', 'tool_comment', 'comment'], ['vote', 'tool_vote', 'vote'], ['laser', 'tool_laser', 'laser'], ['emoji', 'tool_stamp', 'stamp']];
        tools.forEach(([id, l, ic]) => add(t(l), ic, () => B.setTool(id, id === 'line'), t('cmd_tool')));
        add(t('tool_templates'), 'templates', () => this.templates());
        add(t('tool_image'), 'image', () => B.pickImage());
        add(t('tool_timer'), 'timer', () => this.timerDialog());
        add(t('tool_link'), 'link', () => this.linkDialog());
        add(t('zoom_fit'), 'fa-maximize', () => B.zoomFit());
        add(t('zoom_reset'), 'fa-magnifying-glass', () => B.zoomTo(1));
        add(t('export'), 'fa-file-export', () => this.exportDialog());
        add(t('shortcuts'), 'fa-keyboard', () => this.shortcuts());
        add(t('prefs'), 'fa-sliders', () => this.prefs());
        add(t('present'), 'fa-display', () => B.togglePresent());
        add(t('hand'), 'fa-hand', () => B.toggleHand());
        add(t('panel_people'), 'fa-user-group', () => this.open('people'));
        add(t('panel_comments'), 'fa-comments', () => this.open('comments'));
        add(t('panel_outline'), 'fa-list-ul', () => this.open('outline'));
        add(t('panel_history'), 'fa-clock-rotate-left', () => this.open('history'));
        if (B.manage) {
            add(t('boardsettings'), 'fa-gear', () => this.settings());
            add(t('summon'), 'fa-people-arrows', () => B.summon());
        }
        B.pages.forEach((p, i) => add(t('goto_page', {n: i + 1, title: p.title}), 'fa-file', () => B.switchPage(p.id), t('cmd_page')));
        const input = h('input', {type: 'search', "class": 'form-control', placeholder: t('palette_placeholder'), 'aria-label': t('palette'), 'data-autofocus': ''});
        const list = h('div', {"class": 'cwb-plist', role: 'listbox'});
        let items = [];
        let at = 0;
        const render = () => {
            const q = input.value.trim().toLowerCase();
            items = cmds.filter((c) => !q || c.label.toLowerCase().includes(q)).slice(0, 30);
            if (q.length > 1) {
                B.doc.list().filter((r) => !['vote', 'reply'].includes(r.t) && String(r.d.tx || r.d.tt || '').toLowerCase().includes(q)).slice(0, 8).forEach((r) => {
                    items.push({label: String(r.d.tx || r.d.tt).replace(/\s+/g, ' ').slice(0, 80), ic: 'fa-magnifying-glass', hint: t('cmd_element'), run: () => {
                        B.tools.select([r.id]);
                        B.zoomFit(false, [r]);
                    }});
                });
            }
            at = Math.min(at, Math.max(0, items.length - 1));
            list.replaceChildren(...items.map((c, i) => h('button', {type: 'button', role: 'option', "class": 'cwb-pitem' + (i === at ? ' on' : ''), 'aria-selected': i === at ? 'true' : 'false',
                onclick: () => run(c)}, [icon(c.ic), h('span', {"class": 'cwb-mlabel', text: c.label}), h('small', {"class": 'text-muted', text: c.hint})])));
        };
        const run = (c) => {
            this.closeModal();
            setTimeout(() => c.run(), 20);
        };
        input.addEventListener('input', () => {
            at = 0;
            render();
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                at = Math.min(items.length - 1, at + 1);
                render();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                at = Math.max(0, at - 1);
                render();
            } else if (e.key === 'Enter' && items[at]) {
                e.preventDefault();
                run(items[at]);
            }
        });
        this.dialog(t('palette'), [input, list], [], {});
        this.modal.el.classList.add('cwb-palette');
        render();
    }
}

export {G};
