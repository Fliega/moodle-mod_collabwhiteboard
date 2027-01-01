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
 * The interface around the canvas: toolbars, page tabs, selection toolbar, text editing, comments and menus.
 *
 * @module     mod_collabwhiteboard/ui
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable complexity, no-nested-ternary */

/* eslint-disable max-len */

import {cut, h, icon, initials, ink, debounce, webUrl} from 'mod_collabwhiteboard/util';
import * as G from 'mod_collabwhiteboard/geom';
import {fitFont, measureText, FONTS} from 'mod_collabwhiteboard/draw';
import {Panels} from 'mod_collabwhiteboard/panels';

export const STROKES = ['#1e1e1e', '#e03131', '#f08c00', '#2f9e44', '#1971c2', '#6741d9', '#c2255c', '#868e96', '#ffffff'];
export const FILLS = ['transparent', '#ffe3e3', '#ffec99', '#d3f9d8', '#d0ebff', '#e5dbff', '#ffdeeb', '#e9ecef', '#ffffff',
    '#ff8787', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa', '#f783ac', '#adb5bd', '#1e1e1e'];
export const STICKY = ['#fff176', '#ffc078', '#ff9b9b', '#f6a6d7', '#c3a6ff', '#8cc8ff', '#7fe3d1', '#a6e66f', '#e9ecef', '#ffffff'];
export const EMOJI = ['👍', '👎', '❤️', '🎉', '👏', '😂', '🤔', '😮', '🔥', '⭐', '✅', '❌', '❓', '💡', '🚀', '👀', '🙌', '💯', '🙏', '😍', '😢', '⚠️', '📌', '🏆'];
const SHAPES = [['rect', 'shape_rect'], ['ellipse', 'shape_ellipse'], ['diamond', 'shape_diamond'], ['triangle', 'shape_triangle'],
    ['hexagon', 'shape_hexagon'], ['star', 'shape_star']];
const TEXTY = ['rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star', 'text', 'sticky', 'frame', 'link'];

export class UI {
    constructor(B) {
        this.B = B;
        this.t = (k, a) => B.t(k, a);
        this.pop = null;
        this.editor = null;
        this.toasts = [];
    }

    get root() {
        return this.B.root;
    }

    // ------------------------------------------------------------------ build

    build() {
        const B = this.B;
        const t = this.t;
        const ui = h('div', {"class": 'cwb-ui'});
        this.ui = ui;
        this.layer = h('div', {"class": 'cwb-layer'});
        this.root.append(ui, this.layer);
        this.live = h('div', {"class": 'visually-hidden', 'aria-live': 'polite', role: 'status'});
        this.root.appendChild(this.live);

        // Left toolbar.
        this.toolButtons = new Map();
        this.left = h('div', {"class": 'cwb-left cwb-card', role: 'toolbar', 'aria-orientation': 'vertical', 'aria-label': t('tools')});
        const tool = (id, ic, label, key, onclick, opts = {}) => {
            const b = h('button', {type: 'button', "class": 'cwb-tool', 'data-tool': id, title: label + (key ? ' (' + key + ')' : ''),
                'aria-label': label, onclick}, [icon(ic)]);
            if (opts.more) {
                b.appendChild(h('span', {"class": 'cwb-corner', 'aria-hidden': 'true'}));
            }
            this.toolButtons.set(id, b);
            this.left.appendChild(b);
            return b;
        };
        const pick = (id, arrow) => () => {
            const same = B.tool === id;
            B.setTool(id, arrow);
            if (same && this.flyoutFor === id) {
                this.closeMenus();
            } else {
                this.flyout(id);
            }
        };
        tool('select', 'select', t('tool_select'), 'V', pick('select'), {more: true});
        tool('templates', 'templates', t('tool_templates'), '', () => this.panels.templates());
        tool('sticky', 'sticky', t('tool_sticky'), 'N', pick('sticky'), {more: true});
        tool('text', 'text', t('tool_text'), 'T', pick('text'));
        tool('shape', 'rect', t('tool_shapes'), 'R', () => {
            const same = G.SHAPE_TYPES.includes(B.tool) && this.flyoutFor === 'shape';
            B.setTool(this.shapeTool || 'rect');
            if (same) {
                this.closeMenus();
            } else {
                this.flyout('shape');
            }
        }, {more: true});
        tool('line', 'arrow', t('tool_connector'), 'L', pick('line', true), {more: true});
        tool('pen', 'pen', t('tool_pen'), 'P', pick('pen'), {more: true});
        tool('frame', 'frame', t('tool_frame'), 'F', pick('frame'));
        tool('comment', 'comment', t('tool_comment'), 'C', pick('comment'));
        tool('emoji', 'stamp', t('tool_stamp'), 'Q', pick('emoji'), {more: true});
        tool('vote', 'vote', t('tool_vote'), 'U', pick('vote'));
        tool('more', 'fa-ellipsis', t('tool_more'), '', () => this.flyout('more'));
        this.ui.appendChild(this.left);

        // Top left: back and name.
        this.topleft = h('div', {"class": 'cwb-topleft cwb-card'}, [
            h('a', {"class": 'cwb-iconbtn', href: B.cfg.backurl || '#', title: t('back'), 'aria-label': t('back')}, [icon('fa-chevron-left')]),
            h('span', {"class": 'cwb-name', text: B.cfg.name, title: B.cfg.name}),
            h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('boardmenu'), 'aria-label': t('boardmenu'), onclick: (e) => this.boardMenu(e.currentTarget)},
                [icon('fa-bars')]),
        ]);
        this.ui.appendChild(this.topleft);

        // Page tabs.
        this.tabs = h('div', {"class": 'cwb-pages cwb-card', role: 'tablist', 'aria-label': t('pages')});
        this.ui.appendChild(this.tabs);

        // Top right.
        this.avatars = h('div', {"class": 'cwb-avatars', role: 'button', tabindex: 0, title: t('people'), onclick: () => this.panels.open('people'),
            onkeydown: (e) => (e.key === 'Enter' ? this.panels.open('people') : null)});
        this.statusDot = h('span', {"class": 'cwb-status', role: 'img', 'aria-label': t('status_connecting'), title: t('status_connecting')});
        this.presentBtn = h('button', {type: 'button', "class": 'cwb-pill', onclick: () => B.togglePresent(), title: t('present_tip')},
            [icon('fa-display'), h('span', {text: t('present')})]);
        this.handBtn = h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('hand'), 'aria-label': t('hand'), 'aria-pressed': 'false',
            onclick: () => B.toggleHand()}, [icon('fa-hand')]);
        this.drawerBtns = {};
        const dbtn = (id, ic, label) => {
            const b = h('button', {type: 'button', "class": 'cwb-iconbtn', title: label, 'aria-label': label, onclick: () => this.panels.toggle(id)}, [icon(ic)]);
            this.drawerBtns[id] = b;
            return b;
        };
        this.commentBadge = h('span', {"class": 'cwb-badge', hidden: true});
        const commentBtn = dbtn('comments', 'fa-comments', t('panel_comments'));
        commentBtn.appendChild(this.commentBadge);
        this.topright = h('div', {"class": 'cwb-topright cwb-card'}, [
            this.statusDot, this.avatars, this.presentBtn, this.handBtn, commentBtn, dbtn('outline', 'fa-list-ul', t('panel_outline')),
            dbtn('history', 'fa-clock-rotate-left', t('panel_history')),
            h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('fullscreen'), 'aria-label': t('fullscreen'), onclick: () => this.fullscreen()},
                [icon('fa-expand')]),
        ]);
        this.ui.appendChild(this.topright);

        // Bottom left: undo, redo.
        this.undoBtn = h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('undo') + ' (Ctrl+Z)', 'aria-label': t('undo'), onclick: () => B.undo()}, [icon('fa-rotate-left')]);
        this.redoBtn = h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('redo') + ' (Ctrl+Shift+Z)', 'aria-label': t('redo'), onclick: () => B.redo()}, [icon('fa-rotate-right')]);
        this.bottomleft = h('div', {"class": 'cwb-bottomleft cwb-card'}, [this.undoBtn, this.redoBtn]);
        this.ui.appendChild(this.bottomleft);

        // Bottom right: minimap and zoom.
        this.mini = h('canvas', {"class": 'cwb-mini cwb-card', width: 200, height: 130, title: t('minimap')});
        this.mini.addEventListener('pointerdown', (e) => this.miniDown(e));
        this.zoomLabel = h('button', {type: 'button', "class": 'cwb-zoomval', title: t('zoom_reset'), onclick: () => B.zoomTo(1)}, ['100%']);
        this.bottomright = h('div', {"class": 'cwb-bottomright'}, [
            this.mini,
            h('div', {"class": 'cwb-zoom cwb-card'}, [
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('zoom_out'), 'aria-label': t('zoom_out'), onclick: () => B.zoomBy(0.8)}, [icon('fa-minus')]),
                this.zoomLabel,
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('zoom_in'), 'aria-label': t('zoom_in'), onclick: () => B.zoomBy(1.25)}, [icon('fa-plus')]),
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('zoom_fit') + ' (Shift+1)', 'aria-label': t('zoom_fit'), onclick: () => B.zoomFit()}, [icon('fa-maximize')]),
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('minimap'), 'aria-label': t('minimap'), onclick: () => {
                    B.prefs.minimap = !B.prefs.minimap;
                    B.savePrefs();
                }}, [icon('fa-map')]),
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('shortcuts'), 'aria-label': t('shortcuts'), onclick: () => this.help()}, [icon('fa-keyboard')]),
            ]),
        ]);
        this.ui.appendChild(this.bottomright);

        // Bottom centre: reactions, voting, banners.
        this.reactions = h('div', {"class": 'cwb-reactions cwb-card'},
            ['👍', '❤️', '🎉', '👏', '😂', '🤔'].map((ch) => h('button', {type: 'button', "class": 'cwb-react', 'aria-label': ch, onclick: () => B.react(ch)}, [ch])));
        this.voteChip = h('div', {"class": 'cwb-chip cwb-card', hidden: true});
        this.banner = h('div', {"class": 'cwb-banner cwb-card', hidden: true});
        this.bottomcenter = h('div', {"class": 'cwb-bottomcenter'}, [this.banner, this.voteChip, this.reactions]);
        this.ui.appendChild(this.bottomcenter);

        this.ctx = h('div', {"class": 'cwb-ctx cwb-card', hidden: true, role: 'toolbar', 'aria-label': t('selection_tools')});
        this.ui.appendChild(this.ctx);
        this.panels = new Panels(B, this);
        this.panels.build();
        this.toastBox = h('div', {"class": 'cwb-toasts', 'aria-hidden': 'true'});
        this.root.appendChild(this.toastBox);
        this.root.addEventListener('keydown', (e) => this.keydown(e));
        this.root.addEventListener('keyup', (e) => B.tools.keyup(e));
        // Buttons that are rebuilt, hidden or disabled while focused drop focus to the page body; keep the shortcuts working.
        // Somebody who goes to another part of the page keeps the focus there: Moodle closes its drawers when it leaves them.
        this.root.addEventListener('focusout', (e) => setTimeout(() => {
            const gone = !e.target.isConnected || e.target.disabled || !e.target.getClientRects().length;
            if (gone && document.activeElement === document.body && !this.panels.modal) {
                this.root.focus({preventScroll: true});
            }
        }, 0));
        document.addEventListener('pointerdown', (e) => {
            if (this.pop && !this.pop.el.contains(e.target) && !(this.pop.anchor && this.pop.anchor.contains(e.target))) {
                this.closePop();
            }
        }, true);
        document.addEventListener('paste', (e) => this.onPaste(e));
        document.addEventListener('copy', (e) => this.onCopy(e, false));
        document.addEventListener('cut', (e) => this.onCopy(e, true));
        if (window.ResizeObserver) {
            const bars = new ResizeObserver(() => this.placeTabs());
            [this.topleft, this.tabs, this.topright].forEach((bar) => bars.observe(bar));
        }
        this.minimapToggle();
        this.toolChanged();
        this.refresh();
        this.status('connecting');
        this.redrawMini = debounce(() => this.drawMini(), 120);
    }

    layout() {
        this.reposition();
        this.drawMini();
        this.root.classList.toggle('cwb-narrow', this.root.clientWidth < 760);
        this.placeTabs();
    }

    /**
     * Keeps the page tabs in the space between the two bars of the first row, whose width depends on their content.
     */
    placeTabs() {
        this.topleft.style.maxWidth = '';
        this.tabs.style.maxWidth = '';
        this.tabs.style.translate = '';
        if (this.root.classList.contains('cwb-narrow')) {
            // The tabs share the first row with the board name only.
            this.tabs.style.maxWidth = Math.max(this.root.clientWidth - this.topleft.offsetWidth - 38, 80) + 'px';
            return;
        }
        const [first, last] = [this.topleft, this.topright].sort((a, b) => a.offsetLeft - b.offsetLeft);
        const wanted = this.root.classList.contains('cwb-drawer-open') ? 120 : 80;
        const missing = Math.min(this.tabs.offsetWidth, wanted) - (last.offsetLeft - first.offsetLeft - first.offsetWidth - 20);
        if (missing > 0) {
            // A long board name gives way to the tabs.
            this.topleft.style.maxWidth = Math.max(this.topleft.offsetWidth - missing, 130) + 'px';
        }
        const from = first.offsetLeft + first.offsetWidth + 10;
        const to = last.offsetLeft - 10;
        if (this.tabs.offsetWidth > to - from) {
            this.tabs.style.maxWidth = Math.max(to - from, 80) + 'px';
        }
        const middle = this.root.clientWidth / 2;
        const half = this.tabs.offsetWidth / 2;
        this.tabs.style.translate = Math.max(from + half, Math.min(middle, to - half)) - middle + 'px';
    }

    // ------------------------------------------------------------------ small pieces

    announce(text) {
        this.live.textContent = '';
        setTimeout(() => {
            this.live.textContent = text;
        }, 30);
    }

    toast(text, kind = 'info', ms = 3200) {
        const el = h('div', {"class": 'cwb-toast cwb-toast-' + kind, text});
        this.toastBox.appendChild(el);
        this.announce(text);
        if (ms) {
            setTimeout(() => el.classList.add('cwb-out'), ms);
            setTimeout(() => el.remove(), ms + 400);
        }
        return el;
    }

    denied() {
        const B = this.B;
        let why = 'cannotedit';
        if (!B.caps.draw || B.set.em === 2) {
            why = 'viewonlyboard';
        }
        if (B.set.lk) {
            why = 'boardlocked';
        } else if (why === 'cannotedit' && B.doc && B.doc.count() >= B.cfg.maxelements) {
            why = 'boardfull';
        }
        this.toast(this.t(why), 'warning');
    }

    loaded() {
        const l = this.root.querySelector('.cwb-loading');
        if (l) {
            l.remove();
        }
        this.root.classList.add('cwb-ready');
        this.root.focus({preventScroll: true});
        this.drawMini();
    }

    fullscreen() {
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else if (this.root.requestFullscreen) {
            this.root.requestFullscreen();
        }
    }

    status(state, detail) {
        const label = this.t('status_' + state);
        this.statusDot.className = 'cwb-status cwb-status-' + state;
        this.statusDot.setAttribute('aria-label', label);
        this.statusDot.title = label + (detail && state !== 'online' ? ': ' + detail : '');
        // Nothing is saved in these two states, so the reason stays until it is over.
        this.stopNote?.remove();
        this.stopNote = state === 'denied' || state === 'signedout' ? this.toast(detail || label, 'danger', 0) : null;
        this.root.classList.toggle('cwb-offline', ['offline', 'denied', 'signedout'].includes(state));
    }

    // ------------------------------------------------------------------ popovers

    closePop() {
        if (this.pop) {
            this.pop.el.remove();
            this.pop = null;
            this.flyoutFor = null;
        }
    }

    closeMenus() {
        this.closePop();
        this.finishEdit();
        const m = this.layer.querySelector('.cwb-menu');
        if (m) {
            m.remove();
        }
    }

    /**
     * Shows a popover next to an element.
     *
     * @param {HTMLElement} anchor Anchor element.
     * @param {HTMLElement} content Content.
     * @param {Object} opts side: right|above|below.
     */
    popover(anchor, content, opts = {}) {
        this.closePop();
        const el = h('div', {"class": 'cwb-pop cwb-card ' + (opts.class || '')}, [content]);
        this.layer.appendChild(el);
        const a = anchor.getBoundingClientRect();
        const r = this.root.getBoundingClientRect();
        const pw = el.offsetWidth;
        const ph = el.offsetHeight;
        let x;
        let y;
        const side = opts.side || 'below';
        if (side === 'right') {
            x = a.right - r.left + 10;
            y = a.top - r.top + a.height / 2 - ph / 2;
        } else if (side === 'above') {
            x = a.left - r.left + a.width / 2 - pw / 2;
            y = a.top - r.top - ph - 10;
        } else {
            x = a.left - r.left + a.width / 2 - pw / 2;
            y = a.bottom - r.top + 10;
        }
        x = G.clamp(x, 8, r.width - pw - 8);
        y = G.clamp(y, 8, r.height - ph - 8);
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        this.pop = {el, anchor};
        const first = el.querySelector('button, input, textarea, [tabindex]');
        if (first && opts.focus) {
            first.focus();
        }
        return el;
    }

    swatches(colours, current, onpick, opts = {}) {
        return h('div', {"class": 'cwb-swatches'}, colours.map((c) => h('button', {
            type: 'button', "class": 'cwb-swatch' + (c === current ? ' on' : '') + (c === 'transparent' ? ' none' : ''), 'aria-label': c === 'transparent' ? this.t('none') : c,
            title: c === 'transparent' ? this.t('none') : c, style: {background: c === 'transparent' ? '' : c}, onclick: () => onpick(c),
        })).concat(opts.custom ? [h('label', {"class": 'cwb-swatch cwb-custom', title: this.t('custom_colour')}, [
            h('input', {type: 'color', value: /^#[0-9a-f]{6}$/i.test(current) ? current : '#2f6fed', onchange: (e) => onpick(e.target.value)}),
        ])] : []));
    }

    flyout(id) {
        const B = this.B;
        const t = this.t;
        const btn = this.toolButtons.get(id === 'shapes' ? 'shape' : id) || this.toolButtons.get('more');
        const row = (items) => h('div', {"class": 'cwb-fly'}, items);
        const toolBtn = (tool, ic, label, extra) => h('button', {type: 'button', "class": 'cwb-flybtn' + (B.tool === tool ? ' on' : ''), title: label, 'aria-label': label,
            onclick: () => {
                if (extra) {
                    extra();
                }
                B.setTool(tool);
                this.closePop();
            }}, [icon(ic)]);
        let content = null;
        if (id === 'select') {
            content = row([toolBtn('select', 'select', t('tool_select') + ' (V)'), toolBtn('hand', 'hand', t('tool_hand') + ' (H)'),
                toolBtn('laser', 'laser', t('tool_laser') + ' (Z)')]);
        } else if (id === 'sticky') {
            content = h('div', {"class": 'cwb-flycol'}, [
                this.swatches(STICKY, B.style.co, (c) => {
                    B.styleSelection({co: c});
                    this.flyout('sticky');
                }),
                h('div', {"class": 'cwb-hint', text: t('sticky_hint')}),
            ]);
        } else if (id === 'shape' || id === 'shapes' || SHAPES.some((s) => s[0] === id)) {
            content = row(SHAPES.map(([k, l]) => toolBtn(k, k, t(l), () => {
                this.shapeTool = k;
                this.toolButtons.get('shape').replaceChildren(icon(k), h('span', {"class": 'cwb-corner'}));
            })));
        } else if (id === 'line') {
            const kinds = [['straight', 'line', t('route_straight')], ['elbow', 'elbow', t('route_elbow')], ['curved', 'curved', t('route_curved')]];
            content = row(kinds.map(([k, ic, l]) => h('button', {type: 'button', "class": 'cwb-flybtn' + (B.style.rt === k ? ' on' : ''), title: l, 'aria-label': l,
                onclick: () => {
                    B.setStyle({rt: k});
                    B.setTool('line');
                    this.closePop();
                }}, [icon(ic)])));
        } else if (id === 'pen') {
            content = h('div', {"class": 'cwb-flycol'}, [
                row([toolBtn('pen', 'pen', t('tool_pen') + ' (P)'), toolBtn('marker', 'marker', t('tool_marker') + ' (M)'), toolBtn('eraser', 'eraser', t('tool_eraser') + ' (E)')]),
                this.swatches(STROKES, B.style.st, (c) => {
                    B.styleSelection({st: c});
                    this.flyout('pen');
                }, {custom: true}),
                this.widthRow(B.style.sw, (w) => {
                    B.setStyle({sw: w});
                    this.flyout('pen');
                }),
            ]);
        } else if (id === 'emoji') {
            content = h('div', {"class": 'cwb-emojis'}, EMOJI.map((ch) => h('button', {type: 'button', "class": 'cwb-emoji' + (ch === B.stamp ? ' on' : ''), 'aria-label': ch,
                onclick: () => {
                    B.stamp = ch;
                    B.setTool('emoji');
                    this.closePop();
                    this.toolButtons.get('emoji').title = t('tool_stamp') + ' ' + ch;
                }}, [ch])));
        } else if (id === 'more') {
            content = h('div', {"class": 'cwb-flycol cwb-menu-list'}, [
                this.menuItem('image', t('tool_image'), 'I', () => B.pickImage()),
                this.menuItem('link', t('tool_link'), '', () => this.panels.linkDialog()),
                this.menuItem('timer', t('tool_timer'), '', () => this.panels.timerDialog()),
                this.menuItem('laser', t('tool_laser'), 'Z', () => B.setTool('laser')),
                this.menuItem('templates', t('tool_templates'), '', () => this.panels.templates()),
            ]);
        }
        this.flyoutFor = id;
        if (content) {
            this.popover(btn, content, {side: 'right'});
            this.flyoutFor = id;
        }
    }

    menuItem(ic, label, key, onclick, opts = {}) {
        return h('button', {type: 'button', "class": 'cwb-menuitem' + (opts.danger ? ' danger' : ''), disabled: opts.disabled, role: 'menuitem', onclick: () => {
            this.closeMenus();
            onclick();
        }}, [icon(ic), h('span', {"class": 'cwb-mlabel', text: label}), key ? h('kbd', {text: key}) : null]);
    }

    widthRow(current, onpick) {
        return h('div', {"class": 'cwb-widths', role: 'group', 'aria-label': this.t('stroke_width')}, [1, 2, 4, 8, 14].map((w) => h('button', {
            type: 'button', "class": 'cwb-width' + (w === current ? ' on' : ''), title: w + 'px', 'aria-label': w + 'px', onclick: () => onpick(w),
        }, [h('span', {style: {height: Math.max(1, w) + 'px'}})])));
    }

    toolChanged() {
        const B = this.B;
        this.root.setAttribute('data-tool', B.tool);
        for (const [id, btn] of this.toolButtons) {
            let on = id === B.tool;
            if (id === 'shape') {
                on = G.SHAPE_TYPES.includes(B.tool);
            } else if (id === 'pen') {
                on = ['pen', 'marker', 'eraser'].includes(B.tool);
            } else if (id === 'select') {
                on = ['select', 'hand', 'laser'].includes(B.tool);
            }
            btn.classList.toggle('on', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        const sel = this.toolButtons.get('select');
        sel.replaceChildren(icon(B.tool === 'hand' ? 'hand' : (B.tool === 'laser' ? 'laser' : 'select')), h('span', {"class": 'cwb-corner'}));
        this.root.classList.toggle('cwb-tool-draw', !['select', 'hand'].includes(B.tool));
        this.selectionChanged();
    }

    // ------------------------------------------------------------------ pages

    pageChanged() {
        this.pagesChanged();
        this.selectionChanged();
        this.panels.refresh();
        this.drawMini();
    }

    /**
     * Runs a rebuild of focusable controls and puts focus back on the board if the rebuild dropped it.
     *
     * @param {function()} fn Rebuild.
     */
    keepFocus(fn) {
        const had = this.root.contains(document.activeElement) && document.activeElement !== this.root;
        fn();
        if (had && (!document.activeElement || document.activeElement === document.body)) {
            this.root.focus({preventScroll: true});
        }
    }

    pagesChanged() {
        this.keepFocus(() => this.buildTabs());
    }

    buildTabs() {
        const B = this.B;
        const t = this.t;
        this.tabs.replaceChildren();
        B.pages.forEach((p, i) => {
            const on = B.doc && p.id === B.doc.pageid;
            const tab = h('button', {type: 'button', "class": 'cwb-tab' + (on ? ' on' : ''), role: 'tab', 'aria-selected': on ? 'true' : 'false', title: p.title,
                onclick: () => (on ? this.pageMenu(tab, p) : B.switchPage(p.id)),
                oncontextmenu: (e) => {
                    e.preventDefault();
                    this.pageMenu(tab, p);
                }}, [h('span', {"class": 'cwb-tabn', text: String(i + 1)}), h('span', {"class": 'cwb-tabt', text: p.title})]);
            this.tabs.appendChild(tab);
        });
        const addable = B.caps.draw && !B.set.lk && B.set.em !== 2 || B.manage;
        if (addable) {
            this.tabs.appendChild(h('button', {type: 'button', "class": 'cwb-tab cwb-tabadd', title: t('page_add'), 'aria-label': t('page_add'),
                onclick: () => B.pageAction('add', 0, '')}, [icon('fa-plus')]));
        }
        this.tabs.hidden = B.pages.length < 2 && !addable;
    }

    pageMenu(anchor, page) {
        const B = this.B;
        const t = this.t;
        const idx = B.pages.findIndex((p) => p.id === page.id);
        const canManage = B.manage || B.set.em === 0;
        const list = h('div', {"class": 'cwb-flycol cwb-menu-list'}, [
            this.menuItem('fa-pen', t('page_rename'), '', () => this.panels.prompt(t('page_rename'), page.title, (v) => B.pageAction('rename', page.id, v)), {disabled: !canManage}),
            this.menuItem('fa-clone', t('page_duplicate'), '', () => B.pageAction('duplicate', page.id, '')),
            this.menuItem('fa-arrow-left', t('page_left'), '', () => B.pageAction('left', page.id, ''), {disabled: idx < 1 || !canManage}),
            this.menuItem('fa-arrow-right', t('page_right'), '', () => B.pageAction('right', page.id, ''), {disabled: idx >= B.pages.length - 1 || !canManage}),
            this.menuItem('fa-trash', t('page_delete'), '', () => this.panels.confirm(t('page_delete_q', page.title), () => B.pageAction('delete', page.id, '')),
                {danger: true, disabled: B.pages.length < 2 || !canManage}),
        ]);
        this.popover(anchor, list, {side: 'below'});
    }

    // ------------------------------------------------------------------ board menu

    boardMenu(anchor) {
        const B = this.B;
        const t = this.t;
        const items = [
            this.menuItem('fa-file-export', t('export'), '', () => this.panels.exportDialog()),
            this.menuItem('fa-file-import', t('import'), '', () => this.panels.importDialog(), {disabled: B.readOnly}),
            this.menuItem('fa-people-arrows', t('summon'), '', () => B.summon(), {disabled: !B.manage}),
            this.menuItem('fa-up-right-and-down-left-from-center', t('focusview'), '', () => {
                window.location.href = B.cfg.focusurl;
            }),
            this.menuItem('fa-sliders', t('prefs'), '', () => this.panels.prefs()),
            this.menuItem('fa-gear', t('boardsettings'), '', () => this.panels.settings(), {disabled: !B.manage}),
            this.menuItem('fa-keyboard', t('shortcuts'), '?', () => this.help()),
            this.menuItem('fa-magnifying-glass', t('palette'), 'Ctrl+K', () => this.palette()),
        ];
        this.popover(anchor, h('div', {"class": 'cwb-flycol cwb-menu-list'}, items), {side: 'below'});
    }

    help() {
        this.panels.shortcuts();
    }

    palette() {
        this.panels.palette();
    }

    pickImage() {
        this.B.pickImage();
    }

    // ------------------------------------------------------------------ people, banner, votes

    peopleChanged() {
        const B = this.B;
        const t = this.t;
        const list = [...B.people.values()].filter((p) => !p.idle || p.hand).slice(0, 5);
        const all = B.people.size;
        const faces = list.map((p) => h('span', {"class": 'cwb-avatar' + (p.hand ? ' hand' : '') + (B.following === p.id ? ' follow' : ''),
            style: {background: p.color, color: ink(p.color)}, title: p.name + (p.present ? ' - ' + t('presenting') : ''), text: p.hand ? '✋' : initials(p.name)}));
        faces.push(h('span', {"class": 'cwb-avatar me', style: {background: B.me.color, color: ink(B.me.color)}, title: B.me.name + ' (' + t('you') + ')', text: initials(B.me.name)}));
        if (all > 5) {
            faces.push(h('span', {"class": 'cwb-avatar more', text: '+' + (all - 5)}));
        }
        this.avatars.replaceChildren(...faces);
        this.handBtn.classList.toggle('on', B.hand);
        this.handBtn.setAttribute('aria-pressed', B.hand ? 'true' : 'false');
        this.presentBtn.classList.toggle('on', B.presenting);
        this.presentBtn.lastChild.textContent = B.presenting ? t('presenting_stop') : t('present');
        const presenter = [...B.people.values()].find((p) => p.present);
        this.banner.hidden = !(presenter || B.following);
        this.banner.replaceChildren();
        if (B.following) {
            const p = B.people.get(B.following);
            this.banner.append(h('span', {text: t('following', p ? p.name : '')}), h('button', {type: 'button', "class": 'btn btn-sm btn-light', onclick: () => B.follow(0), text: t('unfollow')}));
            this.banner.hidden = false;
        } else if (presenter) {
            this.banner.append(h('span', {text: t('is_presenting', presenter.name)}), h('button', {type: 'button', "class": 'btn btn-sm btn-primary', onclick: () => B.follow(presenter.id), text: t('follow')}));
        }
        this.panels.refresh('people');
    }

    votesChanged() {
        const B = this.B;
        const t = this.t;
        this.voteChip.hidden = !B.set.vo;
        if (B.set.vo) {
            const left = Math.max(0, B.set.mv - B.votesUsed());
            this.voteChip.replaceChildren(icon('vote'), h('span', {text: t('votes_left', {left, max: B.set.mv})}));
        }
    }

    settingsChanged() {
        this.votesChanged();
        this.pagesChanged();
        this.refresh();
        this.panels.refresh('settings');
        if (this.B.set.lk) {
            this.toast(this.t('boardlocked'), 'warning');
        }
    }

    // ------------------------------------------------------------------ refresh bits

    docChanged(ev) {
        this.refresh();
        if (!ev.remote || (ev.ids && this.B.R.state.selection.size)) {
            this.reposition();
        }
        if (this.redrawMini) {
            this.redrawMini();
        }
        if (ev.remote && this.editor && !this.B.doc.get(this.editor.id)) {
            // What the server refuses would be refused again.
            this.editor.typed = this.editor.typed && !ev.refused;
            this.finishEdit();
        }
        if (ev.remote && this.commentPop) {
            this.commentRender();
        }
        this.panels.docChanged(ev);
    }

    refresh() {
        const B = this.B;
        if (!B.doc) {
            return;
        }
        this.undoBtn.disabled = !B.doc.undoStack.length;
        this.redoBtn.disabled = !B.doc.redoStack.length;
        const comments = B.doc.list().filter((r) => r.t === 'comment' && !r.d.rs).length;
        this.commentBadge.hidden = !comments;
        this.commentBadge.textContent = comments > 99 ? '99+' : String(comments);
        this.votesChanged();
        this.root.classList.toggle('cwb-readonly', B.readOnly);
        const R = B.R;
        const q = B.prefs.quickAdd && !B.readOnly;
        if (R.state.quickAdd !== q) {
            R.state.quickAdd = q;
            R.invalidate();
        }
    }

    viewMoved() {
        this.zoomLabel.textContent = Math.round(this.B.R.view.z * 100) + '%';
        this.reposition();
        if (this.redrawMini) {
            this.redrawMini();
        }
        if (this.editor) {
            this.placeEditor();
        }
        if (this.commentPop) {
            this.placeComment();
        }
    }

    minimapToggle() {
        this.mini.hidden = !this.B.prefs.minimap;
        this.drawMini();
    }

    drawMini() {
        if (!this.mini || this.mini.hidden || !this.B.doc) {
            return;
        }
        this.miniMap = this.B.R.drawMinimap(this.mini);
    }

    miniDown(e) {
        const R = this.B.R;
        const m = this.miniMap;
        if (!m) {
            return;
        }
        const rect = this.mini.getBoundingClientRect();
        const move = (ev) => {
            const px = (ev.clientX - rect.left) * (this.mini.width / rect.width);
            const py = (ev.clientY - rect.top) * (this.mini.height / rect.height);
            const wx = (px - m.ox) / m.k + m.ax;
            const wy = (py - m.oy) / m.k + m.ay;
            this.B.setView(wx - R.w / R.view.z / 2, wy - R.h / R.view.z / 2, R.view.z);
        };
        move(e);
        const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
    }

    // ------------------------------------------------------------------ keyboard / clipboard

    keydown(e) {
        const B = this.B;
        const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            this.palette();
            return;
        }
        if (typing) {
            if (e.key === 'Escape' && this.editor && e.target === this.editor.ta) {
                e.preventDefault();
                this.finishEdit();
                this.root.focus({preventScroll: true});
            }
            return;
        }
        if (e.key === 'Escape') {
            this.closeMenus();
            this.panels.closeModal();
        }
        if (!this.panels.modal && B.tools.key(e)) {
            e.preventDefault();
        }
    }

    onCopy(e, cut) {
        const B = this.B;
        if (!this.root.contains(document.activeElement) && document.activeElement !== document.body) {
            return;
        }
        if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) || !B.tools.selected().length) {
            return;
        }
        e.preventDefault();
        B.copy();
        if (cut) {
            B.deleteSelection();
        }
    }

    onPaste(e) {
        const B = this.B;
        if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) || (!this.root.contains(document.activeElement) && document.activeElement !== document.body)) {
            return;
        }
        const files = [...(e.clipboardData ? e.clipboardData.files : [])].filter((f) => f.type.startsWith('image/'));
        if (files.length) {
            e.preventDefault();
            const c = B.viewCenter();
            files.forEach((f, i) => B.addImageFile(f, c[0] + i * 30, c[1] + i * 30));
            return;
        }
        const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
        if (B.clip || !text) {
            e.preventDefault();
            B.paste();
            return;
        }
        e.preventDefault();
        if (!B.canCreate('sticky')) {
            return;
        }
        if (/^https?:\/\/\S+$/i.test(text.trim())) {
            B.addLink(text.trim(), '');
            return;
        }
        const c = B.cursor ? [B.cursor.x, B.cursor.y] : B.viewCenter();
        B.doc.begin();
        const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 40);
        const cols = Math.ceil(Math.sqrt(lines.length));
        const rows = lines.map((l, i) => B.doc.create('sticky', {x: c[0] - 100 + (i % cols) * 220, y: c[1] - 100 + Math.floor(i / cols) * 220, w: 200, h: 200,
            co: B.style.co, tx: cut(l, 400), ff: B.style.ff}));
        B.doc.end();
        B.tools.select(rows.map((r) => r.id));
    }

    // ------------------------------------------------------------------ context menu

    contextMenu(x, y) {
        const B = this.B;
        const t = this.t;
        this.closeMenus();
        const sel = B.tools.selected();
        const can = sel.filter((r) => B.can(r));
        const rect = this.root.getBoundingClientRect();
        const [wx, wy] = B.R.toWorld(x - rect.left, y - rect.top);
        const list = [];
        if (sel.length) {
            list.push(this.menuItem('fa-copy', t('copy'), 'Ctrl+C', () => B.copy()));
            list.push(this.menuItem('fa-paste', t('paste'), 'Ctrl+V', () => B.paste([wx, wy])));
            list.push(this.menuItem('fa-clone', t('duplicate'), 'Ctrl+D', () => {
                B.doc.begin();
                const c = B.duplicateRows(sel, 24, 24);
                B.doc.end();
                B.tools.select(c.map((r) => r.id));
            }, {disabled: !can.length}));
            if (sel.some((r) => TEXTY.includes(r.t) || r.t === 'comment')) {
                list.push(this.menuItem('fa-comment', t('comment_here'), 'C', () => {
                    B.doc.begin();
                    const c = B.doc.center(sel[0]);
                    const row = B.doc.create('comment', {x: c[0], y: c[1], tx: ''});
                    B.doc.end();
                    B.tools.select([row.id]);
                    this.openComment(row.id, true);
                }, {disabled: !B.canCreate('comment')}));
            }
            list.push(h('hr', {"class": 'cwb-sep'}));
            list.push(this.menuItem('fa-layer-group', t('bring_front'), ']', () => B.order(true), {disabled: !can.length}));
            list.push(this.menuItem('fa-layer-group', t('send_back'), '[', () => B.order(false), {disabled: !can.length}));
            list.push(this.menuItem('fa-object-group', sel.some((r) => r.d.g) ? t('ungroup') : t('group'), 'Ctrl+G',
                () => B.groupSelection(!sel.some((r) => r.d.g)), {disabled: !can.length}));
            if (B.manage) {
                const locked = sel.every((r) => r.l);
                list.push(this.menuItem(locked ? 'fa-lock-open' : 'fa-lock', locked ? t('unlock') : t('lock'), '', () => B.lockSelection(!locked)));
            }
            list.push(this.menuItem('fa-magnifying-glass-plus', t('zoom_selection'), '', () => B.zoomSelection()));
            list.push(h('hr', {"class": 'cwb-sep'}));
            list.push(this.menuItem('fa-trash', t('delete'), 'Del', () => B.deleteSelection(), {danger: true, disabled: !can.length}));
        } else {
            list.push(this.menuItem('fa-paste', t('paste'), 'Ctrl+V', () => B.paste([wx, wy]), {disabled: !B.clip && !B.canCreate('rect')}));
            list.push(this.menuItem('sticky', t('add_sticky'), 'N', () => {
                if (!B.canCreate('sticky')) {
                    this.denied();
                    return;
                }
                B.doc.begin();
                const row = B.doc.create('sticky', {x: wx - 100, y: wy - 100, w: 200, h: 200, co: B.style.co, tx: '', ff: B.style.ff});
                B.doc.end();
                B.afterCreate(row, true);
            }));
            list.push(this.menuItem('comment', t('add_comment'), 'C', () => {
                if (!B.canCreate('comment')) {
                    this.denied();
                    return;
                }
                B.doc.begin();
                const row = B.doc.create('comment', {x: wx, y: wy, tx: ''});
                B.doc.end();
                B.tools.select([row.id]);
                this.openComment(row.id, true);
            }));
            list.push(this.menuItem('fa-hand-pointer', t('select_all'), 'Ctrl+A', () => B.tools.select(B.doc.list().filter((r) => !['vote', 'reply'].includes(r.t)).map((r) => r.id))));
            list.push(this.menuItem('fa-maximize', t('zoom_fit'), 'Shift+1', () => B.zoomFit()));
            list.push(this.menuItem('fa-thumbtack', t('ping_here'), '', () => B.ping()));
        }
        const menu = h('div', {"class": 'cwb-menu cwb-card cwb-menu-list', role: 'menu'}, list);
        this.layer.appendChild(menu);
        const w = menu.offsetWidth;
        const hh = menu.offsetHeight;
        menu.style.left = G.clamp(x - rect.left, 6, rect.width - w - 6) + 'px';
        menu.style.top = G.clamp(y - rect.top, 6, rect.height - hh - 6) + 'px';
        const close = (ev) => {
            if (!menu.contains(ev.target)) {
                menu.remove();
                document.removeEventListener('pointerdown', close, true);
            }
        };
        setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
    }

    // ------------------------------------------------------------------ text editing

    edit(row) {
        const B = this.B;
        if (!B.can(row)) {
            this.denied();
            return;
        }
        if (row.t === 'comment') {
            this.openComment(row.id, false);
            return;
        }
        if (row.t === 'timer') {
            this.panels.timerDialog(row);
            return;
        }
        if (row.t === 'link') {
            this.panels.linkDialog(row);
            return;
        }
        if (!TEXTY.includes(row.t)) {
            return;
        }
        this.finishEdit();
        const field = ['frame', 'link'].includes(row.t) ? 'tt' : 'tx';
        const ta = h('textarea', {"class": 'cwb-editor', rows: 1, spellcheck: 'true', 'aria-label': this.t('edit_text'), maxlength: field === 'tt' ? 120 : 2000});
        ta.value = row.d[field] || '';
        this.layer.appendChild(ta);
        this.editor = {id: row.id, ta, field, isNew: !(row.d[field]), type: row.t, t0: Date.now(), d: row.d, typed: false};
        B.R.state.editing = row.id;
        B.doc.begin();
        this.editTx = true;
        ta.addEventListener('input', () => {
            if (!this.editor || this.editor.ta !== ta) {
                return;
            }
            this.editor.typed = true;
            const cur = B.doc.patch(row.id, {[field]: ta.value});
            if (cur) {
                this.editor.d = cur.d;
            }
            this.placeEditor();
            this.showEditor();
        });
        ta.addEventListener('blur', () => {
            if (!this.editor || this.editor.ta !== ta) {
                return;
            }
            if (Date.now() - this.editor.t0 < 300) {
                // The pointer press that created the item is still moving focus around; take it back.
                setTimeout(() => ta.focus(), 0);
                return;
            }
            setTimeout(() => {
                if (this.editor && this.editor.ta === ta) {
                    this.finishEdit();
                }
            }, 0);
        });
        ta.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                this.finishEdit();
                B.root.focus({preventScroll: true});
            }
            if (e.key === 'Enter' && !e.shiftKey && (field === 'tt' || e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                this.finishEdit();
                B.root.focus({preventScroll: true});
            }
            e.stopPropagation();
            if (e.key === 'Tab' && row.t === 'sticky' || e.key === 'Tab' && TEXTY.includes(row.t) && !['frame', 'link'].includes(row.t)) {
                e.preventDefault();
                const dir = e.shiftKey ? 'w' : 'e';
                this.finishEdit();
                B.addNeighbor(B.doc.get(row.id) || row, dir);
            }
        });
        this.placeEditor();
        this.showEditor();
        ta.focus({preventScroll: true});
        ta.select();
    }

    /**
     * Moves the board so far that the field in which somebody writes lies inside of it. The browser would scroll the whole board
     * instead, with all tools and messages, and nothing would bring them back.
     */
    showEditor() {
        const {R} = this.B;
        const {style} = this.editor.ta;
        const shift = (start, size, room) => Math.min(start - 12, Math.max(0, start + Math.min(size, room - 24) + 12 - room));
        const dx = shift(parseFloat(style.left), parseFloat(style.width), R.w);
        const dy = shift(parseFloat(style.top), parseFloat(style.height), R.h);
        if (dx || dy) {
            this.B.setView(R.view.x + dx / R.view.z, R.view.y + dy / R.view.z, R.view.z);
            this.placeEditor();
        }
    }

    placeEditor() {
        const e = this.editor;
        if (!e) {
            return;
        }
        const B = this.B;
        const row = B.doc.get(e.id);
        if (!row) {
            this.finishEdit();
            return;
        }
        const R = B.R;
        const z = R.view.z;
        const ta = e.ta;
        const d = row.d;
        const b = G.box(row);
        const ff = FONTS[d.ff] || FONTS.sans;
        ta.style.fontFamily = ff;
        ta.style.transform = d.a ? 'rotate(' + d.a + 'rad)' : '';
        ta.style.textAlign = 'center';
        ta.style.color = row.t === 'sticky' ? '#25282d' : (B.R.dark ? '#f2f2f2' : '#1e1e1e');
        let sx;
        let sy;
        let sw;
        let sh;
        if (row.t === 'frame' || row.t === 'link') {
            [sx, sy] = R.toScreen(b.x, row.t === 'frame' ? b.y - 30 : b.y + 8);
            sw = Math.max(140, b.w * z);
            sh = 26;
            ta.style.fontSize = '14px';
            ta.style.fontWeight = '600';
            ta.style.textAlign = 'left';
            ta.style.padding = '2px 6px';
            ta.style.color = B.R.dark ? '#f2f2f2' : '#1e1e1e';
        } else if (row.t === 'text') {
            const fs = d.fs || 24;
            const m = measureText(d.tx || ' ', fs, d.ff || 'sans', d.bd, d.w || 0);
            [sx, sy] = R.toScreen(b.x, b.y);
            sw = Math.max(80, (d.w || m.w + 24) * z);
            sh = Math.max(fs * 1.4, m.lines.length * fs * 1.25) * z + 6;
            ta.style.fontSize = fs * z + 'px';
            ta.style.fontWeight = d.bd ? '700' : '400';
            ta.style.textAlign = d.fa === 'c' ? 'center' : (d.fa === 'r' ? 'right' : 'left');
            ta.style.color = d.tc || d.st || (B.R.dark ? '#f2f2f2' : '#1e1e1e');
            ta.style.padding = '0';
        } else {
            const pad = row.t === 'sticky' ? 14 : 8;
            const fs = d.fs || (row.t === 'sticky' ? fitFont(ta.value || ' ', b.w - 28, b.h - 44, d.ff || 'sans') : 18);
            const m = measureText(ta.value || ' ', fs, d.ff || 'sans', false, b.w - pad * 2);
            const used = m.lines.length * fs * 1.25;
            [sx, sy] = R.toScreen(b.x, b.y);
            sw = b.w * z;
            sh = b.h * z;
            ta.style.fontSize = fs * z + 'px';
            ta.style.fontWeight = '400';
            ta.style.padding = Math.max(4, (b.h - used - (row.t === 'sticky' ? 12 : 0)) / 2 * z) + 'px ' + pad * z + 'px 0';
            if (row.t === 'sticky' && d.fa === 'l') {
                ta.style.textAlign = 'left';
            }
        }
        ta.style.left = sx + 'px';
        ta.style.top = sy + 'px';
        ta.style.width = sw + 'px';
        ta.style.height = sh + 'px';
        ta.style.lineHeight = '1.25';
    }

    finishEdit() {
        const e = this.editor;
        if (!e) {
            return;
        }
        this.editor = null;
        const B = this.B;
        e.ta.remove();
        B.R.state.editing = null;
        if (this.editTx) {
            this.editTx = false;
            const row = B.doc.get(e.id);
            if (row && e.type === 'text' && !String(row.d.tx || '').trim()) {
                B.doc.remove(e.id);
            } else if (!row && !B.doc.pending.has(e.id)) {
                this.keepText(e);
            }
            B.doc.end();
        }
        B.R.invalidate();
        this.selectionChanged();
    }

    /**
     * Somebody else has removed the item while its text was being written. The text goes into a new one.
     *
     * @param {Object} e The editor that was closed.
     */
    keepText(e) {
        const B = this.B;
        if (!e.typed || !e.ta.value.trim() || !B.canCreate(e.type)) {
            return;
        }
        const row = B.doc.create(e.type, Object.assign({}, e.d, {[e.field]: e.ta.value}));
        B.R.state.selection.clear();
        B.R.state.selection.add(row.id);
        this.toast(this.t('kept_note'), 'warning', 8000);
    }

    // ------------------------------------------------------------------ comments

    openComment(id, isNew) {
        this.closeCommentPop(true);
        const B = this.B;
        const row = B.doc.get(id);
        if (!row) {
            return;
        }
        const t = this.t;
        const el = h('div', {"class": 'cwb-comment cwb-card', role: 'dialog', 'aria-label': t('comment')});
        this.layer.appendChild(el);
        // One field for the whole life of the window, so that a reply stays while others write.
        const ta = h('textarea', {"class": 'form-control form-control-sm', rows: 2, placeholder: t('comment_placeholder'), maxlength: 2000, 'aria-label': t('comment')});
        this.commentPop = {id, el, isNew, ta, d: row.d};
        const render = () => {
            const r = B.doc.get(id);
            if (!r) {
                this.keepComment();
                return;
            }
            const author = (B.users[r.u] || {n: '?'}).n;
            const mine = B.can(r);
            const replies = (B.doc.derived().replies.get(id) || []).slice().sort((a, b) => a.z - b.z);
            const send = () => {
                const v = ta.value.trim();
                if (!v) {
                    return;
                }
                B.doc.begin();
                if (!r.d.tx) {
                    B.doc.patch(id, {tx: v});
                } else {
                    B.doc.create('reply', {pa: id, tx: v});
                }
                B.doc.end();
                ta.value = '';
                this.commentPop.isNew = false;
                render();
            };
            ta.onkeydown = (e) => {
                e.stopPropagation();
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
                    e.preventDefault();
                    send();
                } else if (e.key === 'Escape') {
                    this.closeCommentPop();
                }
            };
            const post = (name, time, text) => h('div', {"class": 'cwb-cpost'}, [
                h('div', {"class": 'cwb-chead'}, [h('strong', {text: name}), h('span', {"class": 'text-muted small', text: time})]),
                h('div', {"class": 'cwb-ctext', text}),
            ]);
            const kids = [];
            kids.push(h('div', {"class": 'cwb-cbar'}, [
                h('span', {"class": 'cwb-ctitle', text: r.d.rs ? t('comment_resolved') : t('comment')}),
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: r.d.rs ? t('reopen') : t('resolve'), 'aria-label': r.d.rs ? t('reopen') : t('resolve'),
                    disabled: !(B.can(r) || B.manage) || !r.d.tx, onclick: () => {
                        B.doc.begin();
                        B.doc.patch(id, {rs: r.d.rs ? 0 : 1});
                        B.doc.end();
                        render();
                    }}, [icon(r.d.rs ? 'fa-rotate-left' : 'fa-circle-check')]),
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('delete'), 'aria-label': t('delete'), disabled: !mine, onclick: () => {
                    B.doc.begin();
                    (B.doc.derived().replies.get(id) || []).forEach((x) => B.doc.remove(x.id));
                    B.doc.remove(id);
                    B.doc.end();
                    this.closeCommentPop();
                }}, [icon('fa-trash')]),
                h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('close'), 'aria-label': t('close'), onclick: () => this.closeCommentPop()}, [icon('fa-xmark')]),
            ]));
            if (r.d.tx) {
                kids.push(post(author, '', r.d.tx));
            }
            for (const rep of replies) {
                kids.push(post((B.users[rep.u] || {n: '?'}).n, '', rep.d.tx || ''));
            }
            if (B.canCreate('reply')) {
                kids.push(ta);
                kids.push(h('div', {"class": 'cwb-cfoot'}, [h('button', {type: 'button', "class": 'btn btn-sm btn-primary', onclick: send, text: r.d.tx ? t('reply') : t('post')})]));
            }
            // Moving the field takes the cursor away.
            const place = document.activeElement === ta ? [ta.selectionStart, ta.selectionEnd] : null;
            el.replaceChildren(...kids);
            this.placeComment();
            if (place) {
                ta.focus();
                ta.setSelectionRange(...place);
            }
        };
        const state = () => JSON.stringify([B.doc.get(id)?.d, B.doc.derived().replies.get(id)?.map((reply) => [reply.id, reply.d.tx]), B.canCreate('reply')]);
        let shown = state();
        this.commentRender = () => {
            if (state() !== shown) {
                shown = state();
                render();
            }
        };
        render();
        if (B.canCreate('reply')) {
            ta.focus();
        }
    }

    /**
     * Somebody else has removed the comment that is open. A reply that was being written becomes a comment of its own.
     */
    keepComment() {
        const c = this.commentPop;
        const B = this.B;
        const text = c.ta.value;
        const gone = !B.doc.pending.has(c.id);
        this.closeCommentPop();
        if (gone && text.trim() && B.canCreate('comment')) {
            B.doc.begin();
            const row = B.doc.create('comment', {x: c.d.x, y: c.d.y, tx: text});
            B.doc.end();
            B.tools.select([row.id]);
            this.toast(this.t('kept_note'), 'warning', 8000);
        }
    }

    placeComment() {
        const c = this.commentPop;
        if (!c) {
            return;
        }
        const B = this.B;
        const row = B.doc.get(c.id);
        if (!row) {
            return;
        }
        const [sx, sy] = B.R.toScreen(row.d.x, row.d.y);
        const rect = this.root.getBoundingClientRect();
        const w = c.el.offsetWidth;
        const hh = c.el.offsetHeight;
        c.el.style.left = G.clamp(sx + 18, 8, rect.width - w - 8) + 'px';
        c.el.style.top = G.clamp(sy - 28, 8, rect.height - hh - 8) + 'px';
    }

    closeCommentPop(silent) {
        const c = this.commentPop;
        if (!c) {
            return;
        }
        this.commentPop = null;
        c.el.remove();
        const B = this.B;
        const row = B.doc.get(c.id);
        if (row && !row.d.tx && c.isNew && B.can(row)) {
            B.doc.begin();
            B.doc.remove(c.id);
            B.doc.end();
        }
        if (!silent) {
            this.selectionChanged();
        }
    }

    // ------------------------------------------------------------------ selection toolbar

    selectionChanged() {
        if (this.commentPop && !this.B.R.state.selection.has(this.commentPop.id)) {
            this.closeCommentPop(true);
        }
        this.buildContext();
        this.reposition();
        this.panels.refresh('selection');
    }

    reposition() {
        const B = this.B;
        if (!B.doc || !this.ctx) {
            return;
        }
        const box = B.R.selectionBox();
        const toolMode = !box && this.ctx.dataset.mode === 'tool';
        if (toolMode) {
            this.ctx.hidden = false;
            this.ctx.style.left = this.root.classList.contains('cwb-drawer-open') ? this.bottomcenter.offsetLeft + 'px' : '50%';
            this.ctx.style.top = 'auto';
            this.ctx.style.bottom = this.root.matches('.cwb-narrow, .cwb-drawer-open') ? '116px' : '78px';
            this.ctx.style.transform = 'translateX(-50%)';
            return;
        }
        if (!box || this.dragging()) {
            this.ctx.hidden = true;
            return;
        }
        this.ctx.hidden = false;
        this.ctx.style.transform = '';
        this.ctx.style.bottom = 'auto';
        const R = B.R;
        const [x1, y1] = R.toScreen(box.x, box.y);
        const [x2, y2] = R.toScreen(box.x + box.w, box.y + box.h);
        const w = this.ctx.offsetWidth;
        const hh = this.ctx.offsetHeight;
        let top = y1 - hh - 52;
        if (top < 64) {
            top = y2 + 24;
        }
        this.ctx.style.left = G.clamp((x1 + x2) / 2 - w / 2, 8, R.w - w - 8) + 'px';
        this.ctx.style.top = G.clamp(top, 60, R.h - hh - 70) + 'px';
    }

    dragging() {
        const d = this.B.tools && this.B.tools.drag;
        return !!(d && ['move', 'resize', 'rotate', 'endpoint', 'marquee', 'pan', 'pen'].includes(d.kind) && this.B.tools.moved);
    }

    buildContext() {
        this.keepFocus(() => this.buildContextNow());
    }

    buildContextNow() {
        const B = this.B;
        const t = this.t;
        const sel = B.tools ? B.tools.selected() : [];
        const ctx = this.ctx;
        ctx.replaceChildren();
        ctx.dataset.mode = '';
        const types = new Set(sel.map((r) => r.t));
        let forTool = null;
        if (!sel.length) {
            if (['pen', 'marker'].includes(B.tool)) {
                forTool = 'pen';
            } else if (G.SHAPE_TYPES.includes(B.tool)) {
                forTool = 'rect';
            } else if (B.tool === 'line') {
                forTool = 'line';
            } else if (B.tool === 'text') {
                forTool = 'text';
            }
            if (!forTool) {
                ctx.hidden = true;
                return;
            }
            ctx.dataset.mode = 'tool';
            types.add(forTool);
        }
        const editable = !sel.length || sel.some((r) => B.can(r));
        const has = (...k) => k.some((x) => types.has(x));
        const first = sel[0] ? sel[0].d : B.style;
        const get = (k, fallback) => (first[k] !== undefined ? first[k] : (B.style[k] !== undefined ? B.style[k] : fallback));
        const apply = (changes) => {
            B.styleSelection(changes);
            this.buildContext();
            this.reposition();
        };
        const colourBtn = (label, key, palette, opts = {}) => {
            const cur = get(key, '#1e1e1e');
            const b = h('button', {type: 'button', "class": 'cwb-iconbtn cwb-colorbtn', title: label, 'aria-label': label, disabled: !editable}, [
                h('span', {"class": 'cwb-dot' + (cur === 'transparent' ? ' none' : ''), style: {background: cur === 'transparent' ? '' : cur}}),
                opts.tag ? h('span', {"class": 'cwb-tag', text: opts.tag}) : null,
            ]);
            b.addEventListener('click', () => {
                const box = h('div', {"class": 'cwb-flycol'}, [this.swatches(palette, get(key, ''), (c) => {
                    apply({[key]: c});
                    this.closePop();
                }, {custom: !opts.nocustom})]);
                this.popover(b, box, {side: 'above'});
            });
            return b;
        };
        const sep = () => h('span', {"class": 'cwb-vsep'});
        const parts = [];
        if (has('sticky')) {
            parts.push(colourBtn(t('colour'), 'co', STICKY));
        }
        if (has('frame')) {
            parts.push(colourBtn(t('colour'), 'co', ['#ffffff', ...STICKY.slice(0, 8)], {nocustom: true}));
        }
        if (has('rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star')) {
            parts.push(colourBtn(t('fill'), 'fl', FILLS, {tag: 'F'}));
        }
        if (has('rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star', 'line', 'pen')) {
            parts.push(colourBtn(t('stroke'), 'st', STROKES, {tag: has('pen', 'line') ? '' : 'S'}));
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('stroke_width'), 'aria-label': t('stroke_width'), disabled: !editable, onclick: (ev) => {
                this.popover(ev.currentTarget, h('div', {"class": 'cwb-flycol'}, [
                    this.widthRow(get('sw', 2), (w) => {
                        apply({sw: w});
                    }),
                    h('div', {"class": 'cwb-row'}, ['solid', 'dashed', 'dotted'].map((s) => h('button', {type: 'button', "class": 'cwb-pillbtn' + (get('ds', 'solid') === s ? ' on' : ''),
                        text: t('dash_' + s), onclick: () => apply({ds: s})}))),
                    has('rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star', 'line') ? h('label', {"class": 'cwb-check'}, [
                        h('input', {type: 'checkbox', checked: get('rg', 0) ? true : null, onchange: (e) => apply({rg: e.target.checked ? 1 : 0})}), ' ' + t('sketchy')]) : null,
                    h('label', {"class": 'cwb-range'}, [t('opacity'), h('input', {type: 'range', min: 10, max: 100, step: 5, value: get('op', 100), oninput: (e) => apply({op: Number(e.target.value)})})]),
                ]), {side: 'above'});
            }}, [icon('fa-pen-ruler')]));
        }
        if (has('line')) {
            const heads = [['none', 'none'], ['arrow', 'arrow'], ['dot', 'dot'], ['bar', 'bar']];
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('line_ends'), 'aria-label': t('line_ends'), disabled: !editable, onclick: (ev) => {
                const group = (key, label) => h('div', {"class": 'cwb-row'}, [h('span', {"class": 'cwb-rowl', text: label})].concat(heads.map(([k]) => h('button', {
                    type: 'button', "class": 'cwb-pillbtn' + (get(key, key === 'ea' ? 'arrow' : 'none') === k ? ' on' : ''), text: t('end_' + k),
                    onclick: () => apply({[key]: k})}))));
                this.popover(ev.currentTarget, h('div', {"class": 'cwb-flycol'}, [group('sa', t('line_start')), group('ea', t('line_end'))]), {side: 'above'});
            }}, [icon('arrow')]));
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('line_route'), 'aria-label': t('line_route'), disabled: !editable, onclick: (ev) => {
                this.popover(ev.currentTarget, h('div', {"class": 'cwb-fly'}, [['straight', 'line'], ['elbow', 'elbow'], ['curved', 'curved']].map(([k, ic]) => h('button', {
                    type: 'button', "class": 'cwb-flybtn' + (get('rt', 'straight') === k ? ' on' : ''), title: t('route_' + k), 'aria-label': t('route_' + k),
                    onclick: () => {
                        apply({rt: k});
                        this.closePop();
                    }}, [icon(ic)]))), {side: 'above'});
            }}, [icon(get('rt', 'straight') === 'elbow' ? 'elbow' : (get('rt', 'straight') === 'curved' ? 'curved' : 'line'))]));
        }
        if (has('text', 'sticky', 'rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star')) {
            if (has('text')) {
                parts.push(colourBtn(t('text_colour'), 'st', STROKES, {tag: 'A'}));
            }
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('text_options'), 'aria-label': t('text_options'), disabled: !editable, onclick: (ev) => {
                const sizes = [14, 18, 24, 32, 48, 72];
                this.popover(ev.currentTarget, h('div', {"class": 'cwb-flycol'}, [
                    h('div', {"class": 'cwb-row'}, sizes.map((s) => h('button', {type: 'button', "class": 'cwb-pillbtn' + (get('fs', 0) === s ? ' on' : ''), text: String(s), onclick: () => apply({fs: s})}))
                        .concat(has('sticky') ? [h('button', {type: 'button', "class": 'cwb-pillbtn' + (!first.fs ? ' on' : ''), text: t('auto'), onclick: () => apply({fs: undefined})})] : [])),
                    h('div', {"class": 'cwb-row'}, ['sans', 'hand', 'serif', 'mono'].map((f) => h('button', {type: 'button', "class": 'cwb-pillbtn' + (get('ff', 'sans') === f ? ' on' : ''),
                        style: {fontFamily: FONTS[f]}, text: t('font_' + f), onclick: () => apply({ff: f})}))),
                    h('div', {"class": 'cwb-row'}, [['l', 'fa-align-left'], ['c', 'fa-align-center'], ['r', 'fa-align-right']].map(([k, ic]) => h('button', {
                        type: 'button', "class": 'cwb-pillbtn' + (get('fa', has('text') ? 'l' : 'c') === k ? ' on' : ''), 'aria-label': t('align_' + k), onclick: () => apply({fa: k})}, [icon(ic)]))
                        .concat(has('text') ? [h('button', {type: 'button', "class": 'cwb-pillbtn' + (get('bd', 0) ? ' on' : ''), onclick: () => apply({bd: get('bd', 0) ? 0 : 1})}, [h('b', {text: 'B'})])] : [])),
                ]), {side: 'above'});
            }}, [icon('fa-font')]));
        }
        if (has('timer') && sel.length === 1) {
            const row = sel[0];
            const run = row.d.en && !row.d.ps;
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: run ? t('pause') : t('start'), 'aria-label': run ? t('pause') : t('start'),
                onclick: () => {
                    B.timerAction(row, run ? 'pause' : 'start');
                    setTimeout(() => this.buildContext(), 50);
                }}, [icon(run ? 'fa-pause' : 'fa-play')]));
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('reset'), 'aria-label': t('reset'), onclick: () => B.timerAction(row, 'reset')}, [icon('fa-rotate-left')]));
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('add_minute'), 'aria-label': t('add_minute'), onclick: () => B.timerAction(row, 'add')}, [icon('fa-plus')]));
        }
        if (has('link') && sel.length === 1 && webUrl(sel[0].d.ur)) {
            parts.push(h('a', {"class": 'cwb-iconbtn', href: sel[0].d.ur, target: '_blank', rel: 'noopener noreferrer', title: t('open_link'), 'aria-label': t('open_link')}, [icon('fa-arrow-up-right-from-square')]));
        }
        if (sel.length === 1 && TEXTY.includes(sel[0].t) && editable) {
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('edit_text') + ' (Enter)', 'aria-label': t('edit_text'), onclick: () => this.edit(sel[0])}, [icon('fa-i-cursor')]));
        }
        if (sel.length) {
            if (parts.length) {
                parts.push(sep());
            }
            if (B.manage) {
                const locked = sel.every((r) => r.l);
                parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn' + (locked ? ' on' : ''), title: locked ? t('unlock') : t('lock'), 'aria-label': locked ? t('unlock') : t('lock'),
                    onclick: () => B.lockSelection(!locked)}, [icon(locked ? 'fa-lock' : 'fa-lock-open')]));
            }
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('duplicate') + ' (Ctrl+D)', 'aria-label': t('duplicate'), disabled: !editable, onclick: () => {
                B.doc.begin();
                const c = B.duplicateRows(sel, 28, 28);
                B.doc.end();
                B.tools.select(c.map((r) => r.id));
            }}, [icon('fa-clone')]));
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn', title: t('more'), 'aria-label': t('more'), onclick: (ev) => this.selectionMenu(ev.currentTarget, sel)}, [icon('fa-ellipsis')]));
            parts.push(h('button', {type: 'button', "class": 'cwb-iconbtn danger', title: t('delete') + ' (Del)', 'aria-label': t('delete'), disabled: !editable, onclick: () => B.deleteSelection()}, [icon('fa-trash')]));
        }
        ctx.append(...parts);
        ctx.hidden = !parts.length;
    }

    selectionMenu(anchor, sel) {
        const B = this.B;
        const t = this.t;
        const can = sel.filter((r) => B.can(r));
        const grouped = sel.some((r) => r.d.g);
        const items = [
            this.menuItem('fa-layer-group', t('bring_front'), ']', () => B.order(true), {disabled: !can.length}),
            this.menuItem('fa-layer-group', t('send_back'), '[', () => B.order(false), {disabled: !can.length}),
            this.menuItem('fa-object-group', grouped ? t('ungroup') : t('group'), 'Ctrl+G', () => B.groupSelection(!grouped), {disabled: !can.length || (!grouped && sel.length < 2)}),
            h('hr', {"class": 'cwb-sep'}),
            this.menuItem('fa-align-left', t('align_left'), '', () => B.align('left'), {disabled: sel.length < 2}),
            this.menuItem('fa-align-center', t('align_center'), '', () => B.align('center'), {disabled: sel.length < 2}),
            this.menuItem('fa-align-right', t('align_right'), '', () => B.align('right'), {disabled: sel.length < 2}),
            this.menuItem('fa-arrows-up-to-line', t('align_top'), '', () => B.align('top'), {disabled: sel.length < 2}),
            this.menuItem('fa-arrows-up-down', t('align_middle'), '', () => B.align('middle'), {disabled: sel.length < 2}),
            this.menuItem('fa-arrows-down-to-line', t('align_bottom'), '', () => B.align('bottom'), {disabled: sel.length < 2}),
            this.menuItem('fa-grip-lines', t('distribute_h'), '', () => B.distribute('h'), {disabled: sel.length < 3}),
            this.menuItem('fa-grip-lines-vertical', t('distribute_v'), '', () => B.distribute('v'), {disabled: sel.length < 3}),
            this.menuItem('fa-table-cells', t('tidy'), '', () => B.tidy(), {disabled: sel.length < 2}),
            h('hr', {"class": 'cwb-sep'}),
            this.menuItem('fa-copy', t('copy'), 'Ctrl+C', () => B.copy()),
            this.menuItem('fa-image', t('export_selection'), '', () => this.panels.exportDialog(true), {disabled: !B.caps.export}),
            this.menuItem('fa-magnifying-glass-plus', t('zoom_selection'), '', () => B.zoomSelection()),
        ];
        this.popover(anchor, h('div', {"class": 'cwb-flycol cwb-menu-list'}, items), {side: 'above'});
    }
}
