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
 * Pointer and keyboard interaction: selecting, moving, resizing, drawing, erasing, panning and zooming.
 *
 * @module     mod_collabwhiteboard/tools
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable complexity, no-nested-ternary */

/* eslint-disable max-len */

import * as G from 'mod_collabwhiteboard/geom';
import {measureText} from 'mod_collabwhiteboard/draw';
import {webUrl} from 'mod_collabwhiteboard/util';

const NON_HITTABLE = ['vote', 'reply'];
const SHAPES = G.SHAPE_TYPES;
const BINDABLE = [...SHAPES, 'sticky', 'text', 'image'];
const MIN = 12;
// Numbers in one item of the pen. The server takes at most 8000, and 48 KB.
const MAX_STROKE = 4000;

export class Tools {
    /**
     * Creates the interaction layer.
     *
     * @param {Object} B Board controller (renderer R, current doc, style, caps, ui hooks).
     * @param {HTMLCanvasElement} canvas The canvas.
     */
    constructor(B, canvas) {
        this.B = B;
        this.canvas = canvas;
        this.pointers = new Map();
        this.drag = null;
        this.space = false;
        this.lastClick = {t: 0, x: 0, y: 0};
        this.bind();
    }

    get R() {
        return this.B.R;
    }

    get doc() {
        return this.B.doc;
    }

    bind() {
        const c = this.canvas;
        c.addEventListener('pointerdown', (e) => this.down(e));
        c.addEventListener('pointermove', (e) => this.move(e));
        c.addEventListener('pointerup', (e) => this.up(e));
        c.addEventListener('pointercancel', (e) => this.up(e));
        c.addEventListener('pointerleave', () => {
            this.R.state.hover = null;
            this.R.invalidate();
        });
        c.addEventListener('wheel', (e) => this.wheel(e), {passive: false});
        c.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const [sx, sy] = this.local(e);
            const [wx, wy] = this.R.toWorld(sx, sy);
            const hit = this.pick(wx, wy);
            if (hit && !this.R.state.selection.has(hit.id)) {
                this.select([hit.id]);
            }
            this.B.ui.contextMenu(e.clientX, e.clientY);
        });
        c.addEventListener('dblclick', (e) => this.dbl(e));
        c.addEventListener('dragover', (e) => e.preventDefault());
        c.addEventListener('drop', (e) => {
            e.preventDefault();
            const [sx, sy] = this.local(e);
            const [wx, wy] = this.R.toWorld(sx, sy);
            for (const f of e.dataTransfer.files || []) {
                if (f.type.startsWith('image/')) {
                    this.B.addImageFile(f, wx, wy);
                }
            }
        });
    }

    local(e) {
        const r = this.canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
    }

    // ---------------------------------------------------------------- selection helpers

    select(ids, additive = false) {
        const s = this.R.state.selection;
        if (!additive) {
            s.clear();
        }
        const all = new Set(ids);
        for (const id of ids) {
            const row = this.doc.get(id);
            if (row && row.d.g) {
                for (const r of this.doc.list()) {
                    if (r.d.g === row.d.g) {
                        all.add(r.id);
                    }
                }
            }
        }
        all.forEach((id) => s.add(id));
        this.R.invalidate();
        this.B.ui.selectionChanged();
    }

    selected() {
        return [...this.R.state.selection].map((id) => this.doc.get(id)).filter(Boolean);
    }

    hitRow(row) {
        if (row.t === 'line') {
            const pts = this.doc.path(row).flat();
            return {t: 'line', id: row.id, d: Object.assign({}, row.d, {pts})};
        }
        return row;
    }

    /**
     * The top-most element under a world point.
     *
     * @param {number} wx World x.
     * @param {number} wy World y.
     * @param {Object} opts Options: only (types), skip (id set).
     * @returns {Object|null}
     */
    pick(wx, wy, opts = {}) {
        const tol = 6 / this.R.view.z;
        const rows = this.doc.list();
        for (let i = rows.length - 1; i >= 0; i--) {
            const row = rows[i];
            if (NON_HITTABLE.includes(row.t) || (opts.only && !opts.only.includes(row.t)) || (opts.skip && opts.skip.has(row.id))) {
                continue;
            }
            if (G.hit(this.hitRow(row), wx, wy, tol)) {
                return row;
            }
        }
        return null;
    }

    handleAt(sx, sy) {
        for (const h of this.R.state.handlePoints || []) {
            const [hx, hy] = this.R.toScreen(h.x, h.y);
            if (Math.abs(hx - sx) <= 8 && Math.abs(hy - sy) <= 8) {
                return h;
            }
        }
        return null;
    }

    quickAt(sx, sy) {
        for (const q of this.R.state.quickPoints || []) {
            const [qx, qy] = this.R.toScreen(q.x, q.y);
            if (Math.hypot(qx - sx, qy - sy) <= 12) {
                return q;
            }
        }
        return null;
    }

    // ---------------------------------------------------------------- pointer events

    down(e) {
        this.canvas.setPointerCapture(e.pointerId);
        const [sx, sy] = this.local(e);
        this.pointers.set(e.pointerId, {sx, sy});
        this.B.root.focus({preventScroll: true});
        if (this.pointers.size === 2) {
            this.cancelDrag();
            const [a, b] = [...this.pointers.values()];
            this.drag = {kind: 'pinch', d0: Math.hypot(a.sx - b.sx, a.sy - b.sy), z0: this.R.view.z, view0: Object.assign({}, this.R.view),
                c0: [(a.sx + b.sx) / 2, (a.sy + b.sy) / 2]};
            return;
        }
        if (this.pointers.size > 2) {
            return;
        }
        const [wx, wy] = this.R.toWorld(sx, sy);
        const tool = this.B.tool;
        this.moved = false;
        this.B.ui.closeMenus();
        if (e.button === 1 || tool === 'hand' || this.space || e.button === 2) {
            if (e.button === 2) {
                return;
            }
            this.drag = {kind: 'pan', sx, sy, view0: Object.assign({}, this.R.view)};
            this.canvas.style.cursor = 'grabbing';
            return;
        }
        if (e.button !== 0) {
            return;
        }
        if (tool === 'select') {
            this.downSelect(e, sx, sy, wx, wy);
        } else {
            this.downTool(e, tool, sx, sy, wx, wy);
        }
    }

    downSelect(e, sx, sy, wx, wy) {
        const R = this.R;
        const handle = this.handleAt(sx, sy);
        if (handle) {
            this.startHandle(handle, wx, wy);
            return;
        }
        const quick = this.quickAt(sx, sy);
        if (quick) {
            const row = this.selected()[0];
            if (row) {
                this.B.addNeighbor(row, quick.dir);
            }
            return;
        }
        const hit = this.pick(wx, wy);
        if (hit) {
            if (e.shiftKey) {
                if (R.state.selection.has(hit.id)) {
                    R.state.selection.delete(hit.id);
                    R.invalidate();
                    this.B.ui.selectionChanged();
                    return;
                }
                this.select([hit.id], true);
            } else if (!R.state.selection.has(hit.id)) {
                this.select([hit.id]);
            } else if (e.altKey) {
                this.select([hit.id]);
            }
            this.startMove(wx, wy, e.altKey || e.ctrlKey && e.shiftKey);
            return;
        }
        if (!e.shiftKey) {
            R.state.selection.clear();
            this.B.ui.selectionChanged();
        }
        this.drag = {kind: 'marquee', x0: wx, y0: wy, base: new Set(R.state.selection)};
        R.invalidate();
    }

    linkHit() {
        return true;
    }

    startMove(wx, wy, duplicate) {
        const doc = this.doc;
        let rows = this.selected();
        if (!rows.length) {
            return;
        }
        doc.begin();
        if (duplicate && rows.every((r) => this.B.can(r) || true)) {
            const copies = this.B.duplicateRows(rows, 0, 0);
            rows = copies;
            this.select(copies.map((r) => r.id));
        }
        const movable = rows.filter((r) => this.B.can(r));
        const ids = new Set(movable.map((r) => r.id));
        // A frame carries what lies fully inside it.
        for (const r of movable) {
            if (r.t === 'frame') {
                const fb = doc.bounds(r);
                for (const o of doc.list()) {
                    if (o.id !== r.id && !ids.has(o.id) && !NON_HITTABLE.includes(o.t) && o.t !== 'frame' && this.B.can(o) &&
                            G.contains(fb, doc.bounds(o))) {
                        ids.add(o.id);
                    }
                }
            }
        }
        const orig = new Map();
        for (const id of ids) {
            orig.set(id, JSON.parse(JSON.stringify(doc.get(id).d)));
        }
        this.drag = {kind: 'move', wx, wy, ids, orig, started: false, box: G.union([...ids].map((id) => doc.bounds(doc.get(id))))};
    }

    startHandle(h, wx, wy) {
        const rows = this.selected();
        const doc = this.doc;
        doc.begin();
        if (rows.length === 1 && rows[0].t === 'line' && (h.kind === 'start' || h.kind === 'end')) {
            this.drag = {kind: 'endpoint', id: rows[0].id, end: h.kind};
            return;
        }
        if (h.kind === 'rotate') {
            const b = G.box(rows[0]);
            this.drag = {kind: 'rotate', id: rows[0].id, cx: b.x + b.w / 2, cy: b.y + b.h / 2};
            return;
        }
        const orig = new Map(rows.map((r) => [r.id, JSON.parse(JSON.stringify(r.d))]));
        const sb = rows.length === 1 ? G.box(rows[0]) : G.union(rows.map((r) => doc.bounds(r)));
        this.drag = {kind: 'resize', h: h.kind, rows: rows.map((r) => r.id), orig, sb, single: rows.length === 1, wx, wy};
    }

    downTool(e, tool, sx, sy, wx, wy) {
        const B = this.B;
        const doc = this.doc;
        if (tool === 'laser') {
            this.drag = {kind: 'laser'};
            B.laserPoint(wx, wy, true);
            return;
        }
        if (tool === 'vote') {
            const hit = this.pick(wx, wy, {only: [...SHAPES, 'sticky', 'text', 'image', 'frame', 'link']});
            if (hit) {
                B.toggleVote(hit);
            }
            return;
        }
        if (tool === 'comment') {
            if (B.canCreate('comment')) {
                doc.begin();
                const row = doc.create('comment', {x: wx, y: wy, tx: ''});
                doc.end();
                this.select([row.id]);
                B.ui.openComment(row.id, true);
            }
            return;
        }
        if (tool === 'emoji') {
            if (B.canCreate('emoji')) {
                doc.begin();
                doc.create('emoji', {x: wx - 28, y: wy - 28, ch: B.stamp, fs: 56});
                doc.end();
            }
            return;
        }
        if (tool === 'eraser') {
            doc.begin();
            this.drag = {kind: 'erase'};
            this.erase(wx, wy);
            return;
        }
        if (!B.canCreate(tool === 'marker' ? 'pen' : tool)) {
            B.ui.denied();
            return;
        }
        if (tool === 'pen' || tool === 'marker') {
            doc.begin();
            const st = B.style;
            const id = G.uid();
            this.drag = {kind: 'pen', id, pts: [wx, wy], last: 0, hl: tool === 'marker'};
            const row = doc.create('pen', {pts: [wx, wy], st: tool === 'marker' ? (st.marker || '#ffd43b') : st.st, sw: tool === 'marker' ? 5 : st.sw, op: st.op, hl: tool === 'marker' ? 1 : 0}, {id});
            void row;
            return;
        }
        if (tool === 'text') {
            doc.begin();
            this.drag = {kind: 'draw', tool, x0: wx, y0: wy, x1: wx, y1: wy};
            return;
        }
        if (tool === 'sticky') {
            doc.begin();
            const s = B.style;
            const row = doc.create('sticky', {x: wx - 100, y: wy - 100, w: 200, h: 200, co: s.co, tx: '', ff: s.ff});
            doc.end();
            this.select([row.id]);
            B.afterCreate(row, true);
            return;
        }
        this.drag = {kind: 'draw', tool, x0: wx, y0: wy, x1: wx, y1: wy, bs: tool === 'line' ? this.bindAt(wx, wy) : null, shift: e.shiftKey};
        doc.begin();
    }

    bindAt(wx, wy, skip) {
        const hit = this.pick(wx, wy, {only: BINDABLE, skip: skip ? new Set([skip]) : null});
        return hit ? hit.id : null;
    }

    move(e) {
        const [sx, sy] = this.local(e);
        const prev = this.pointers.get(e.pointerId);
        if (prev) {
            prev.sx = sx;
            prev.sy = sy;
        }
        const R = this.R;
        const [wx, wy] = R.toWorld(sx, sy);
        this.B.cursorMoved(wx, wy);
        const d = this.drag;
        if (!d) {
            this.hover(sx, sy, wx, wy);
            return;
        }
        this.moved = true;
        switch (d.kind) {
            case 'pinch': this.doPinch(); break;
            case 'pan':
                R.view.x = d.view0.x - (sx - d.sx) / R.view.z;
                R.view.y = d.view0.y - (sy - d.sy) / R.view.z;
                this.B.viewChanged();
                break;
            case 'marquee': this.doMarquee(wx, wy, e.shiftKey); break;
            case 'move': this.doMove(wx, wy, e); break;
            case 'resize': this.doResize(wx, wy, e); break;
            case 'rotate': this.doRotate(wx, wy, e); break;
            case 'endpoint': this.doEndpoint(wx, wy); break;
            case 'pen': this.doPen(wx, wy); break;
            case 'draw': this.doDraw(wx, wy, e); break;
            case 'erase': this.erase(wx, wy); break;
            case 'laser': this.B.laserPoint(wx, wy, false); break;
            default: break;
        }
    }

    hover(sx, sy, wx, wy) {
        const R = this.R;
        const tool = this.B.tool;
        let cursor = {select: 'default', hand: 'grab', pen: 'crosshair', marker: 'crosshair', eraser: 'cell', text: 'text', laser: 'crosshair'}[tool] || 'crosshair';
        if (tool === 'select') {
            const h = this.handleAt(sx, sy);
            if (h) {
                cursor = {nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize',
                    e: 'ew-resize', w: 'ew-resize', rotate: 'grab', start: 'crosshair', end: 'crosshair'}[h.kind];
            } else if (this.quickAt(sx, sy)) {
                cursor = 'pointer';
            } else {
                const hit = this.pick(wx, wy);
                const id = hit ? hit.id : null;
                if (id !== R.state.hover) {
                    R.state.hover = id;
                    R.invalidate();
                }
                cursor = hit ? 'move' : 'default';
            }
        }
        if (this.space) {
            cursor = 'grab';
        }
        this.canvas.style.cursor = cursor;
    }

    up(e) {
        this.pointers.delete(e.pointerId);
        const d = this.drag;
        if (!d) {
            return;
        }
        if (d.kind === 'pinch') {
            if (this.pointers.size < 2) {
                this.drag = null;
            }
            return;
        }
        const [sx, sy] = this.local(e);
        const [wx, wy] = this.R.toWorld(sx, sy);
        this.drag = null;
        const doc = this.doc;
        switch (d.kind) {
            case 'pan':
                this.canvas.style.cursor = this.B.tool === 'hand' ? 'grab' : 'default';
                break;
            case 'marquee':
                this.R.state.marquee = null;
                this.R.invalidate();
                break;
            case 'move':
                this.R.state.guides = [];
                this.finishMove(d);
                doc.end();
                break;
            case 'resize':
            case 'rotate':
                doc.end();
                break;
            case 'endpoint':
                this.finishEndpoint(d, wx, wy);
                doc.end();
                break;
            case 'pen':
                this.finishPen(d);
                doc.end();
                break;
            case 'draw':
                this.finishDraw(d, wx, wy, e);
                break;
            case 'erase':
                doc.end();
                break;
            case 'laser':
                this.B.laserEnd();
                break;
            default:
                break;
        }
        this.R.invalidate();
        this.B.ui.selectionChanged();
        this.B.changed();
    }

    cancelDrag() {
        if (this.drag && ['move', 'resize', 'rotate', 'endpoint', 'pen', 'erase', 'draw'].includes(this.drag.kind)) {
            this.doc.end();
        }
        this.drag = null;
        this.R.state.marquee = null;
        this.R.state.ghost = null;
        this.R.state.bindTarget = null;
        this.R.state.guides = [];
        if (this.doc && this.doc.els.delete('ghost')) {
            // The preview of a connector lies among the items while it is drawn.
            this.doc._order = null;
        }
    }

    dbl(e) {
        const [sx, sy] = this.local(e);
        const [wx, wy] = this.R.toWorld(sx, sy);
        const B = this.B;
        if (B.tool !== 'select') {
            return;
        }
        const hit = this.pick(wx, wy);
        if (!hit) {
            if (B.canCreate('text')) {
                this.doc.begin();
                const row = this.doc.create('text', {x: wx, y: wy, tx: '', fs: B.style.fs, st: B.style.st, ff: B.style.ff});
                this.doc.end();
                this.select([row.id]);
                B.afterCreate(row, true);
            }
            return;
        }
        if (hit.t === 'link') {
            if (webUrl(hit.d.ur)) {
                window.open(hit.d.ur, '_blank', 'noopener,noreferrer');
            }
            return;
        }
        if (hit.t === 'comment') {
            B.ui.openComment(hit.id, false);
            return;
        }
        if (B.can(hit)) {
            B.ui.edit(hit);
        }
    }

    // ---------------------------------------------------------------- drags

    doPinch() {
        const R = this.R;
        const d = this.drag;
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.sx - b.sx, a.sy - b.sy);
        const z = G.clamp(d.z0 * (dist / (d.d0 || 1)), 0.03, 6);
        const c = [(a.sx + b.sx) / 2, (a.sy + b.sy) / 2];
        const wx = d.view0.x + d.c0[0] / d.z0;
        const wy = d.view0.y + d.c0[1] / d.z0;
        R.view.z = z;
        R.view.x = wx - c[0] / z;
        R.view.y = wy - c[1] / z;
        this.B.viewChanged();
    }

    wheel(e) {
        e.preventDefault();
        const R = this.R;
        const [sx, sy] = this.local(e);
        const zoomWheel = e.ctrlKey || e.metaKey || (this.B.prefs.wheel === 'zoom' && Math.abs(e.deltaX) < 1 && (e.deltaMode === 1 || Math.abs(e.deltaY) >= 50));
        if (zoomWheel) {
            // A trackpad pinch sends many small deltas with ctrl set; a mouse wheel notch is one big step.
            const pinch = e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 50;
            const dy = G.clamp(e.deltaY, -200, 200);
            const k = Math.exp(-dy * (pinch ? 0.01 : (e.deltaMode === 1 ? 0.05 : 0.0016)));
            this.zoomAt(sx, sy, R.view.z * k);
        } else {
            R.view.x += e.deltaX / R.view.z;
            R.view.y += e.deltaY / R.view.z;
            this.B.viewChanged();
        }
    }

    zoomAt(sx, sy, z) {
        const R = this.R;
        z = G.clamp(z, 0.03, 6);
        const [wx, wy] = R.toWorld(sx, sy);
        R.view.z = z;
        R.view.x = wx - sx / z;
        R.view.y = wy - sy / z;
        this.B.viewChanged();
    }

    doMarquee(wx, wy, shift) {
        const d = this.drag;
        const r = {x: Math.min(d.x0, wx), y: Math.min(d.y0, wy), w: Math.abs(wx - d.x0), h: Math.abs(wy - d.y0)};
        this.R.state.marquee = r;
        const ids = [];
        for (const row of this.doc.list()) {
            if (NON_HITTABLE.includes(row.t)) {
                continue;
            }
            const b = this.doc.bounds(row);
            if (row.t === 'frame' ? G.contains(r, b) : G.intersects(r, b)) {
                ids.push(row.id);
            }
        }
        this.R.state.selection = new Set(d.base);
        this.select(ids, true);
        void shift;
    }

    doMove(wx, wy, e) {
        const d = this.drag;
        const doc = this.doc;
        let dx = wx - d.wx;
        let dy = wy - d.wy;
        if (!d.started) {
            if (Math.hypot(dx, dy) * this.R.view.z < 3) {
                return;
            }
            d.started = true;
        }
        if (e.shiftKey) {
            if (Math.abs(dx) > Math.abs(dy)) {
                dy = 0;
            } else {
                dx = 0;
            }
        }
        const grid = this.B.prefs.snap ? 24 : 0;
        if (d.box) {
            let nb = {x: d.box.x + dx, y: d.box.y + dy, w: d.box.w, h: d.box.h};
            if (grid) {
                dx = G.snap(nb.x, grid) - d.box.x;
                dy = G.snap(nb.y, grid) - d.box.y;
            } else if (!e.altKey && this.B.prefs.guides) {
                const others = doc.list().filter((r) => !d.ids.has(r.id) && !NON_HITTABLE.includes(r.t) && r.t !== 'pen')
                    .map((r) => doc.bounds(r)).filter((b) => G.intersects(b, G.union([nb, this.R.visible()])));
                const g = G.guides(nb, others.slice(0, 400), 6 / this.R.view.z);
                dx += g.dx;
                dy += g.dy;
                this.R.state.guides = g.guides;
            }
            nb = null;
        }
        const movedIds = d.ids;
        for (const id of d.ids) {
            const row = doc.get(id);
            if (!row) {
                continue;
            }
            const o = d.orig.get(id);
            if (row.t === 'line' || row.t === 'pen') {
                const pts = o.pts.map((v, i) => v + (i % 2 === 0 ? dx : dy));
                const patch = {pts};
                if (row.t === 'line') {
                    if (o.bs && !movedIds.has(o.bs)) {
                        patch.bs = null;
                    }
                    if (o.be && !movedIds.has(o.be)) {
                        patch.be = null;
                    }
                }
                doc.patch(id, patch);
            } else {
                doc.patch(id, {x: o.x + dx, y: o.y + dy});
            }
        }
        this.B.viewChanged(true);
    }

    finishMove() {
        this.R.invalidate();
    }

    doResize(wx, wy, e) {
        const d = this.drag;
        const doc = this.doc;
        const R = this.R;
        void R;
        const sb = d.sb;
        if (d.single) {
            const row = doc.get(d.rows[0]);
            if (!row) {
                return;
            }
            const o = d.orig.get(row.id);
            const a = o.a || 0;
            const cx0 = sb.x + sb.w / 2;
            const cy0 = sb.y + sb.h / 2;
            const [lx, ly] = G.rot(wx, wy, cx0, cy0, -a);
            let x1 = sb.x;
            let y1 = sb.y;
            let x2 = sb.x + sb.w;
            let y2 = sb.y + sb.h;
            const h = d.h;
            if (h.includes('e')) {
                x2 = Math.max(x1 + MIN, lx);
            }
            if (h.includes('w')) {
                x1 = Math.min(x2 - MIN, lx);
            }
            if (h.includes('s')) {
                y2 = Math.max(y1 + MIN, ly);
            }
            if (h.includes('n')) {
                y1 = Math.min(y2 - MIN, ly);
            }
            const keep = ['image', 'emoji'].includes(row.t) || row.t === 'sticky' || (e.shiftKey && h.length === 2);
            if (keep && h.length === 2) {
                const ratio = sb.w / (sb.h || 1);
                const nw = x2 - x1;
                const nh = y2 - y1;
                if (nw / nh > ratio) {
                    if (h.includes('n')) {
                        y1 = y2 - nw / ratio;
                    } else {
                        y2 = y1 + nw / ratio;
                    }
                } else if (h.includes('w')) {
                    x1 = x2 - nh * ratio;
                } else {
                    x2 = x1 + nh * ratio;
                }
            }
            const w = x2 - x1;
            const hh = y2 - y1;
            const [ncx, ncy] = G.rot((x1 + x2) / 2, (y1 + y2) / 2, cx0, cy0, a);
            const patch = {x: ncx - w / 2, y: ncy - hh / 2, w, h: hh};
            if (row.t === 'text') {
                if (h.length === 2) {
                    patch.fs = Math.max(8, Math.round((o.fs || 24) * (w / (sb.w || 1))));
                    delete patch.w;
                    patch.h = undefined;
                    const m = measureText(row.d.tx, patch.fs, row.d.ff || 'sans', row.d.bd, o.w || 0);
                    patch.w = o.w ? w : m.w;
                    patch.h = m.h;
                } else {
                    patch.w = w;
                    patch.h = measureText(row.d.tx, row.d.fs || 24, row.d.ff || 'sans', row.d.bd, w).h;
                }
            } else if (row.t === 'emoji') {
                patch.fs = Math.max(16, Math.round(w / 1.2));
                delete patch.w;
                delete patch.h;
            } else if (row.t === 'timer') {
                patch.w = Math.max(120, w);
                patch.h = Math.max(70, hh);
            }
            doc.patch(row.id, patch);
        } else {
            const h = d.h;
            let x1 = sb.x;
            let y1 = sb.y;
            let x2 = sb.x + sb.w;
            let y2 = sb.y + sb.h;
            if (h.includes('e')) {
                x2 = Math.max(x1 + MIN, wx);
            }
            if (h.includes('w')) {
                x1 = Math.min(x2 - MIN, wx);
            }
            if (h.includes('s')) {
                y2 = Math.max(y1 + MIN, wy);
            }
            if (h.includes('n')) {
                y1 = Math.min(y2 - MIN, wy);
            }
            const sx = (x2 - x1) / (sb.w || 1);
            const sy = (y2 - y1) / (sb.h || 1);
            for (const id of d.rows) {
                const row = doc.get(id);
                if (!row || !this.B.can(row)) {
                    continue;
                }
                const o = d.orig.get(id);
                if (row.t === 'line' || row.t === 'pen') {
                    doc.patch(id, {pts: o.pts.map((v, i) => (i % 2 === 0 ? x1 + (v - sb.x) * sx : y1 + (v - sb.y) * sy))});
                } else if (row.t === 'emoji') {
                    doc.patch(id, {x: x1 + (o.x - sb.x) * sx, y: y1 + (o.y - sb.y) * sy, fs: Math.max(16, Math.round((o.fs || 48) * Math.min(sx, sy)))});
                } else if (row.t === 'comment') {
                    doc.patch(id, {x: x1 + (o.x - sb.x) * sx, y: y1 + (o.y - sb.y) * sy});
                } else {
                    doc.patch(id, {x: x1 + (o.x - sb.x) * sx, y: y1 + (o.y - sb.y) * sy, w: Math.max(MIN, o.w * sx), h: Math.max(MIN, o.h * sy)});
                }
            }
        }
        this.B.viewChanged(true);
    }

    doRotate(wx, wy, e) {
        const d = this.drag;
        let a = Math.atan2(wy - d.cy, wx - d.cx) + Math.PI / 2;
        if (e.shiftKey) {
            a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
        }
        this.doc.patch(d.id, {a: Math.round(a * 1000) / 1000});
        this.B.viewChanged(true);
    }

    doEndpoint(wx, wy) {
        const d = this.drag;
        const row = this.doc.get(d.id);
        if (!row) {
            return;
        }
        const pts = row.d.pts.slice();
        const i = d.end === 'start' ? 0 : pts.length - 2;
        pts[i] = wx;
        pts[i + 1] = wy;
        this.R.state.bindTarget = this.bindAt(wx, wy, d.id);
        const patch = {pts};
        patch[d.end === 'start' ? 'bs' : 'be'] = null;
        this.doc.patch(d.id, patch);
        this.B.viewChanged(true);
    }

    finishEndpoint(d, wx, wy) {
        const target = this.bindAt(wx, wy, d.id);
        this.R.state.bindTarget = null;
        if (target) {
            this.doc.patch(d.id, d.end === 'start' ? {bs: target} : {be: target});
        }
    }

    doPen(wx, wy) {
        const d = this.drag;
        const z = this.R.view.z;
        const n = d.pts.length;
        if (Math.hypot(wx - d.pts[n - 2], wy - d.pts[n - 1]) < 1.6 / z) {
            return;
        }
        d.pts.push(wx, wy);
        if (d.pts.length > MAX_STROKE) {
            this.continuePen(d, wx, wy);
            return;
        }
        const now = performance.now();
        if (now - d.last > 24) {
            d.last = now;
            this.doc.patch(d.id, {pts: d.pts.slice()});
        }
    }

    /**
     * Goes on with a new item where a very long stroke is, because the server takes a limited number of points for one item.
     * Both parts belong to one group, so they are moved together.
     *
     * @param {Object} d The drag.
     * @param {number} wx World x.
     * @param {number} wy World y.
     */
    continuePen(d, wx, wy) {
        d.group = d.group || G.uid();
        this.finishPen(d);
        const row = this.doc.get(d.id);
        if (row) {
            d.id = this.doc.create('pen', Object.assign({}, row.d, {pts: [wx, wy]})).id;
            d.pts = [wx, wy];
        }
    }

    finishPen(d) {
        const z = this.R.view.z;
        let pts = d.pts;
        if (pts.length >= 6) {
            pts = G.simplify(pts, 0.7 / z);
        }
        this.doc.patch(d.id, d.group ? {pts, g: d.group} : {pts});
    }

    doDraw(wx, wy, e) {
        const d = this.drag;
        d.x1 = wx;
        d.y1 = wy;
        const s = this.B.style;
        let x0 = d.x0;
        let y0 = d.y0;
        let x1 = wx;
        let y1 = wy;
        if (d.tool === 'line') {
            const target = this.bindAt(wx, wy);
            this.R.state.bindTarget = target && target !== d.bs ? target : null;
            if (e.shiftKey) {
                const ang = Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) * (Math.PI / 4);
                const len = Math.hypot(x1 - x0, y1 - y0);
                x1 = x0 + Math.cos(ang) * len;
                y1 = y0 + Math.sin(ang) * len;
            }
            this.R.state.ghost = {id: 'ghost', t: 'line', d: {pts: [x0, y0, x1, y1], st: s.st, sw: s.sw, ds: s.ds, ea: s.ea, sa: s.sa, rt: s.rt, rg: s.rg}, z: 0, x: 0};
            this.doc.els.set('ghost', this.R.state.ghost);
            this.doc._order = null;
            this.R.invalidate();
            return;
        }
        if (d.tool === 'text') {
            this.R.state.ghost = {id: 'ghost', t: 'rect', d: {x: Math.min(x0, x1), y: y0, w: Math.abs(x1 - x0), h: 28, st: '#2f6fed', sw: 1, ds: 'dashed'}, z: 0, x: 0};
            this.R.invalidate();
            return;
        }
        let w = Math.abs(x1 - x0);
        let h = Math.abs(y1 - y0);
        if (e.shiftKey || d.tool === 'star') {
            w = h = Math.max(w, h);
        }
        const x = e.altKey ? x0 - w : (x1 < x0 ? x0 - w : x0);
        const y = e.altKey ? y0 - h : (y1 < y0 ? y0 - h : y0);
        const type = d.tool === 'frame' ? 'frame' : d.tool;
        this.R.state.ghost = {id: 'ghost', t: type, d: Object.assign({x, y, w, h}, type === 'frame' ? {tt: ''} : {st: s.st, fl: s.fl, sw: s.sw, ds: s.ds, rg: s.rg, op: 100}), z: 0, x: 0};
        this.R.invalidate();
    }

    finishDraw(d, wx, wy, e) {
        const B = this.B;
        const doc = this.doc;
        const s = B.style;
        const ghost = this.R.state.ghost;
        this.R.state.ghost = null;
        this.R.state.bindTarget = null;
        doc.els.delete('ghost');
        doc._order = null;
        const dragged = Math.hypot(wx - d.x0, wy - d.y0) * this.R.view.z > 8;
        let created = null;
        if (d.tool === 'line') {
            if (dragged) {
                const g = ghost.d.pts;
                const patch = {pts: g, st: s.st, sw: s.sw, ds: s.ds, ea: s.ea, sa: s.sa, rt: s.rt, rg: s.rg};
                if (d.bs) {
                    patch.bs = d.bs;
                }
                const target = this.bindAt(wx, wy);
                if (target && target !== d.bs) {
                    patch.be = target;
                }
                created = doc.create('line', patch);
            }
        } else if (d.tool === 'text') {
            const w = dragged ? Math.abs(wx - d.x0) : 0;
            created = doc.create('text', {x: Math.min(d.x0, wx), y: d.y0, tx: '', fs: s.fs, st: s.st, ff: s.ff, w: w || undefined, fa: 'l'});
        } else if (d.tool === 'frame') {
            const g = ghost ? ghost.d : {x: d.x0, y: d.y0, w: 0, h: 0};
            const big = dragged && g.w > 40 && g.h > 40;
            const n = doc.list().filter((r) => r.t === 'frame').length + 1;
            created = doc.create('frame', {x: big ? g.x : d.x0 - 320, y: big ? g.y : d.y0 - 200, w: big ? g.w : 640, h: big ? g.h : 400,
                tt: B.t('frame_n', n)}, {back: true});
        } else if (SHAPES.includes(d.tool)) {
            const g = ghost ? ghost.d : null;
            const big = dragged && g && g.w > 16 && g.h > 16;
            const w = big ? g.w : 160;
            const h = big ? g.h : (d.tool === 'ellipse' ? 120 : 110);
            created = doc.create(d.tool, {x: big ? g.x : d.x0 - w / 2, y: big ? g.y : d.y0 - h / 2, w, h, st: s.st, fl: s.fl, sw: s.sw, ds: s.ds,
                rg: s.rg, op: s.op, fs: 18, ff: s.ff});
        }
        doc.end();
        if (created) {
            this.select([created.id]);
            B.afterCreate(created, ['text', ...SHAPES].includes(created.t));
        }
        void e;
    }

    erase(wx, wy) {
        const hit = this.pick(wx, wy, {only: ['pen', 'line', ...SHAPES, 'text', 'sticky', 'image', 'emoji', 'link', 'comment']});
        if (hit && this.B.can(hit)) {
            this.doc.remove(hit.id);
            this.R.state.selection.delete(hit.id);
        }
    }

    // ---------------------------------------------------------------- keyboard

    key(e) {
        const B = this.B;
        if (e.key === ' ' && !this.space) {
            this.space = true;
            this.canvas.style.cursor = 'grab';
            e.preventDefault();
            return true;
        }
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();
        const sel = this.selected();
        if (mod && k === 'z') {
            if (e.shiftKey) {
                B.redo();
            } else {
                B.undo();
            }
            return true;
        }
        if (mod && k === 'y') {
            B.redo();
            return true;
        }
        if (mod && k === 'a') {
            this.select(this.doc.list().filter((r) => !NON_HITTABLE.includes(r.t)).map((r) => r.id));
            return true;
        }
        if (mod && k === 'd') {
            if (sel.length) {
                this.doc.begin();
                const copies = B.duplicateRows(sel, 24, 24);
                this.doc.end();
                this.select(copies.map((r) => r.id));
                B.changed();
            }
            return true;
        }
        if (mod && k === 'g') {
            if (sel.length > 1 || e.shiftKey) {
                B.groupSelection(!e.shiftKey);
            }
            return true;
        }
        if (mod && (k === '0' || k === '1')) {
            if (k === '0') {
                B.zoomFit();
            } else {
                B.zoomTo(1);
            }
            return true;
        }
        if (mod && (k === '=' || k === '+')) {
            B.zoomBy(1.25);
            return true;
        }
        if (mod && k === '-') {
            B.zoomBy(0.8);
            return true;
        }
        if (mod && k === 'k') {
            B.ui.palette();
            return true;
        }
        if (mod) {
            return false;
        }
        if (e.key === 'Escape') {
            if (this.drag) {
                this.cancelDrag();
            }
            this.R.state.selection.clear();
            B.setTool('select');
            B.ui.selectionChanged();
            B.ui.closeMenus();
            this.R.invalidate();
            return true;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            B.deleteSelection();
            return true;
        }
        if (e.key === 'Tab' && sel.length === 1) {
            B.addNeighbor(sel[0], e.shiftKey ? 'w' : 'e');
            return true;
        }
        if (e.key === 'Enter' && sel.length === 1) {
            if (e.shiftKey) {
                B.addNeighbor(sel[0], 's');
            } else if (B.can(sel[0])) {
                B.ui.edit(sel[0]);
            }
            return true;
        }
        if (e.key.startsWith('Arrow') && sel.length) {
            const step = e.shiftKey ? 20 : 2;
            const dx = e.key === 'ArrowLeft' ? -step : (e.key === 'ArrowRight' ? step : 0);
            const dy = e.key === 'ArrowUp' ? -step : (e.key === 'ArrowDown' ? step : 0);
            B.nudge(dx, dy);
            return true;
        }
        if (e.key === '?') {
            B.ui.help();
            return true;
        }
        if (e.key === '+' || e.key === '=') {
            B.zoomBy(1.2);
            return true;
        }
        if (e.key === '-') {
            B.zoomBy(0.83);
            return true;
        }
        const map = {v: 'select', h: 'hand', p: 'pen', m: 'marker', e: 'eraser', r: 'rect', o: 'ellipse', d: 'diamond', l: 'line', a: 'line', t: 'text',
            s: 'sticky', n: 'sticky', f: 'frame', c: 'comment', z: 'laser', u: 'vote', q: 'emoji'};
        if (map[k] && !e.altKey) {
            B.setTool(map[k], k === 'a');
            return true;
        }
        if (k === 'i') {
            B.ui.pickImage();
            return true;
        }
        return false;
    }

    keyup(e) {
        if (e.key === ' ') {
            this.space = false;
            this.canvas.style.cursor = this.B.tool === 'hand' ? 'grab' : 'default';
        }
    }
}
