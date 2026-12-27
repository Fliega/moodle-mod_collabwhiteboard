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
 * Canvas rendering of the board: every element type, the sketch style, selection handles, cursors and effects.
 *
 * @module     mod_collabwhiteboard/draw
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable complexity, max-depth, no-nested-ternary */

/* eslint-disable max-len, no-bitwise */

import {box, polygon, hash, rng, intersects, union, clamp} from 'mod_collabwhiteboard/geom';
import {ink} from 'mod_collabwhiteboard/util';

export const FONTS = {
    sans: '"Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
    hand: '"Segoe Print", "Bradley Hand", "Marker Felt", "Comic Sans MS", "Chalkboard SE", cursive',
    mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
    serif: 'Georgia, "Times New Roman", serif',
};

const textCache = new Map();

/**
 * Splits text into lines that fit a width.
 *
 * @param {CanvasRenderingContext2D} ctx Context with the font already set.
 * @param {string} text Text.
 * @param {number} maxw Maximum width, 0 for no wrapping.
 * @returns {string[]}
 */
export const wrap = (ctx, text, maxw) => {
    const out = [];
    for (const para of String(text).split('\n')) {
        if (!maxw) {
            out.push(para);
            continue;
        }
        let line = '';
        for (const word of para.split(/(\s+)/)) {
            const test = line + word;
            if (ctx.measureText(test).width <= maxw || !line) {
                line = test;
                while (ctx.measureText(line).width > maxw && line.length > 1) {
                    let cut = line.length - 1;
                    while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxw) {
                        cut--;
                    }
                    out.push(line.slice(0, cut));
                    line = line.slice(cut);
                }
            } else {
                out.push(line.trimEnd());
                line = word.trimStart();
            }
        }
        out.push(line.trimEnd());
    }
    return out;
};

let measureCtx = null;
const mctx = () => {
    if (!measureCtx) {
        measureCtx = document.createElement('canvas').getContext('2d');
    }
    return measureCtx;
};

/**
 * Size a text element needs.
 *
 * @param {string} text Text.
 * @param {number} fs Font size.
 * @param {string} ff Font family key.
 * @param {boolean} bold Bold.
 * @param {number} maxw Maximum width, 0 for none.
 * @returns {{w:number,h:number,lines:string[]}}
 */
export const measureText = (text, fs, ff, bold, maxw = 0) => {
    const ctx = mctx();
    ctx.font = `${bold ? '700 ' : ''}${fs}px ${FONTS[ff] || FONTS.sans}`;
    const lines = wrap(ctx, text || ' ', maxw);
    let w = 0;
    for (const l of lines) {
        w = Math.max(w, ctx.measureText(l).width);
    }
    return {w: Math.ceil(w) + 4, h: Math.ceil(lines.length * fs * 1.25) + 4, lines};
};

/**
 * Whether any single word is wider than the box, so it would be cut in the middle.
 *
 * @param {string} text Text.
 * @param {number} size Font size.
 * @param {string} ff Font family key.
 * @param {number} w Box width.
 * @returns {boolean}
 */
const wordTooWide = (text, size, ff, w) => {
    const ctx = mctx();
    ctx.font = `${size}px ${FONTS[ff] || FONTS.sans}`;
    return String(text).split(/\s+/).some((word) => ctx.measureText(word).width > w);
};

/**
 * Largest font size at which the text fits a box.
 *
 * @param {string} text Text.
 * @param {number} w Box width.
 * @param {number} h Box height.
 * @param {string} ff Font family key.
 * @param {number} max Largest size to try.
 * @param {number} min Smallest size to try.
 * @returns {number}
 */
export const fitFont = (text, w, h, ff, max = 34, min = 11) => {
    const key = `${text}|${w}|${h}|${ff}|${max}`;
    if (textCache.has(key)) {
        return textCache.get(key);
    }
    let size = max;
    for (; size > min; size -= 2) {
        const m = measureText(text, size, ff, false, w);
        if (m.h <= h && !wordTooWide(text, size, ff, w)) {
            break;
        }
    }
    if (textCache.size > 500) {
        textCache.clear();
    }
    textCache.set(key, size);
    return size;
};

export const luminance = (hex) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})/i.exec(hex || '');
    if (!m) {
        return 1;
    }
    let h = m[1];
    if (h.length === 3) {
        h = h.split('').map((c) => c + c).join('');
    }
    const n = parseInt(h, 16);
    return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/**
 * Colour used for drawing. On a dark board very dark strokes are lightened so they stay readable.
 *
 * @param {string} c Colour.
 * @param {boolean} dark Dark board.
 * @returns {string}
 */
export const adapt = (c, dark) => {
    if (!c || c === 'transparent' || c === 'none') {
        return 'transparent';
    }
    if (dark && luminance(c) < 0.22) {
        return '#f2f2f2';
    }
    return c;
};

const dashFor = (d) => {
    const sw = d.sw || 2;
    if (d.ds === 'dashed') {
        return [sw * 4, sw * 3];
    }
    if (d.ds === 'dotted') {
        return [sw, sw * 2.2];
    }
    return [];
};

const jitterLine = (ctx, pts, closed, seed, amp) => {
    const rand = rng(seed);
    for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        const n = pts.length;
        const total = closed ? n + 1 : n;
        for (let i = 0; i < total; i++) {
            const p = pts[i % n];
            const x = p[0] + (rand() - 0.5) * amp;
            const y = p[1] + (rand() - 0.5) * amp;
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                const q = pts[(i - 1) % n];
                ctx.quadraticCurveTo((q[0] + p[0]) / 2 + (rand() - 0.5) * amp, (q[1] + p[1]) / 2 + (rand() - 0.5) * amp, x, y);
            }
        }
        ctx.stroke();
    }
};

const roundRect = (ctx, x, y, w, h, r) => {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
};

const pathOf = (ctx, type, b) => {
    const poly = polygon(type, b);
    ctx.beginPath();
    if (type === 'ellipse') {
        ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.abs(b.w / 2), Math.abs(b.h / 2), 0, 0, Math.PI * 2);
    } else if (poly) {
        poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.closePath();
    }
};

const drawLabel = (ctx, d, b, env, defaults = {}, id = '') => {
    if (!d.tx || (id && env.editing === id)) {
        return;
    }
    const fs = d.fs || defaults.fs || 18;
    const m = measureText(d.tx, fs, d.ff || 'sans', false, Math.max(20, b.w - 16));
    ctx.font = `${fs}px ${FONTS[d.ff] || FONTS.sans}`;
    ctx.fillStyle = adapt(d.tc || '#1e1e1e', env.dark);
    ctx.textBaseline = 'top';
    ctx.textAlign = d.fa === 'l' ? 'left' : (d.fa === 'r' ? 'right' : 'center');
    const x = d.fa === 'l' ? b.x + 8 : (d.fa === 'r' ? b.x + b.w - 8 : b.x + b.w / 2);
    let y = b.y + Math.max(4, (b.h - m.lines.length * fs * 1.25) / 2);
    for (const line of m.lines) {
        ctx.fillText(line, x, y);
        y += fs * 1.25;
    }
};

const arrowHead = (ctx, kind, tip, from, size, colour) => {
    if (!kind || kind === 'none') {
        return;
    }
    const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = colour;
    ctx.strokeStyle = colour;
    if (kind === 'dot') {
        ctx.beginPath();
        ctx.arc(tip[0], tip[1], size * 0.4, 0, Math.PI * 2);
        ctx.fill();
    } else if (kind === 'bar') {
        ctx.beginPath();
        ctx.moveTo(tip[0] + Math.cos(ang + Math.PI / 2) * size * 0.5, tip[1] + Math.sin(ang + Math.PI / 2) * size * 0.5);
        ctx.lineTo(tip[0] - Math.cos(ang + Math.PI / 2) * size * 0.5, tip[1] - Math.sin(ang + Math.PI / 2) * size * 0.5);
        ctx.stroke();
    } else {
        ctx.beginPath();
        ctx.moveTo(tip[0], tip[1]);
        ctx.lineTo(tip[0] - Math.cos(ang - 0.45) * size, tip[1] - Math.sin(ang - 0.45) * size);
        ctx.lineTo(tip[0] - Math.cos(ang + 0.45) * size, tip[1] - Math.sin(ang + 0.45) * size);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();
};

/**
 * Draws a pen stroke as a smooth curve.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number[]} p Flat points.
 */
const strokePath = (ctx, p) => {
    ctx.beginPath();
    if (p.length < 4) {
        ctx.arc(p[0], p[1], ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
        return;
    }
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length - 2; i += 2) {
        ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    ctx.stroke();
};

export const fmtClock = (secs) => {
    secs = Math.max(0, Math.ceil(secs));
    return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
};

/**
 * Seconds left on a timer element.
 *
 * @param {Object} d Timer data.
 * @param {number} now Server time in seconds.
 * @returns {number}
 */
export const timerLeft = (d, now) => {
    if (d.ps || !d.en) {
        return d.lf !== undefined ? d.lf : (d.du || 300);
    }
    return Math.max(0, d.en - now);
};

/**
 * Draws one element in world coordinates.
 *
 * @param {CanvasRenderingContext2D} ctx Context, already transformed.
 * @param {Object} row Element row.
 * @param {Object} env Environment: doc, dark, images, users, anon, now, zoom, me.
 */
export const drawElement = (ctx, row, env) => {
    const d = row.d;
    const t = row.t;
    const b = box(row);
    const stroke = adapt(d.st || '#1e1e1e', env.dark);
    ctx.save();
    ctx.globalAlpha = (d.op === undefined ? 100 : d.op) / 100;
    if (d.a && !['line', 'pen'].includes(t)) {
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        ctx.translate(cx, cy);
        ctx.rotate(d.a);
        ctx.translate(-cx, -cy);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = d.sw || 2;
    ctx.strokeStyle = stroke;
    ctx.setLineDash(dashFor(d));
    const fill = adapt(d.fl || 'transparent', false);

    switch (t) {
        case 'rect':
        case 'ellipse':
        case 'diamond':
        case 'triangle':
        case 'hexagon':
        case 'star': {
            if (t === 'rect') {
                roundRect(ctx, b.x, b.y, b.w, b.h, d.r === undefined ? 6 : d.r);
            } else {
                pathOf(ctx, t, b);
            }
            if (fill !== 'transparent') {
                ctx.fillStyle = fill;
                ctx.fill();
            }
            if ((d.sw || 2) > 0 && stroke !== 'transparent') {
                if (d.rg) {
                    const poly = polygon(t, b) || (t === 'ellipse' ? ellipsePts(b) : [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]);
                    jitterLine(ctx, poly, true, hash(row.id), 2.4);
                } else {
                    ctx.stroke();
                }
            }
            ctx.setLineDash([]);
            drawLabel(ctx, d, b, env, {fs: 18}, row.id);
            break;
        }
        case 'line': {
            const pts = env.doc.path(row);
            if (pts.length < 2) {
                break;
            }
            ctx.beginPath();
            pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
            if (d.rg) {
                jitterLine(ctx, pts, false, hash(row.id), 2);
            } else {
                ctx.stroke();
            }
            const size = 8 + (d.sw || 2) * 2.2;
            arrowHead(ctx, d.ea, pts[pts.length - 1], pts[pts.length - 2], size, stroke);
            arrowHead(ctx, d.sa, pts[0], pts[1], size, stroke);
            break;
        }
        case 'pen': {
            const p = d.pts || [];
            if (!p.length) {
                break;
            }
            if (d.hl) {
                ctx.globalAlpha *= 0.38;
                ctx.lineWidth = (d.sw || 2) * 4;
                ctx.lineCap = 'butt';
            }
            ctx.setLineDash([]);
            strokePath(ctx, p);
            break;
        }
        case 'text': {
            const fs = d.fs || 24;
            ctx.setLineDash([]);
            const m = measureText(d.tx || '', fs, d.ff || 'sans', d.bd, d.w ? d.w : 0);
            ctx.font = `${d.it ? 'italic ' : ''}${d.bd ? '700 ' : ''}${fs}px ${FONTS[d.ff] || FONTS.sans}`;
            ctx.fillStyle = adapt(d.tc || d.st || '#1e1e1e', env.dark);
            ctx.textBaseline = 'top';
            ctx.textAlign = d.fa === 'c' ? 'center' : (d.fa === 'r' ? 'right' : 'left');
            const w = d.w || m.w;
            const x = d.fa === 'c' ? b.x + w / 2 : (d.fa === 'r' ? b.x + w : b.x);
            let y = b.y;
            for (const line of m.lines) {
                ctx.fillText(line, x, y);
                y += fs * 1.25;
            }
            break;
        }
        case 'sticky': {
            const colour = d.co || '#fff176';
            ctx.setLineDash([]);
            ctx.shadowColor = 'rgba(0,0,0,0.22)';
            ctx.shadowBlur = 10 / env.zoom * Math.min(env.zoom, 1.5);
            ctx.shadowOffsetY = 3;
            roundRect(ctx, b.x, b.y, b.w, b.h, 4);
            ctx.fillStyle = colour;
            ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.fillStyle = 'rgba(0,0,0,0.045)';
            ctx.fillRect(b.x, b.y + b.h - 6, b.w, 6);
            if (d.tx && env.editing !== row.id) {
                const fs = d.fs || fitFont(d.tx, b.w - 28, b.h - 44, d.ff || 'sans');
                const m = measureText(d.tx, fs, d.ff || 'sans', false, b.w - 28);
                ctx.font = `${fs}px ${FONTS[d.ff] || FONTS.sans}`;
                ctx.fillStyle = '#25282d';
                ctx.textBaseline = 'top';
                ctx.textAlign = d.fa === 'l' ? 'left' : (d.fa === 'r' ? 'right' : 'center');
                const x = d.fa === 'l' ? b.x + 14 : (d.fa === 'r' ? b.x + b.w - 14 : b.x + b.w / 2);
                let y = b.y + Math.max(12, (b.h - 20 - m.lines.length * fs * 1.25) / 2);
                for (const line of m.lines) {
                    ctx.fillText(line, x, y);
                    y += fs * 1.25;
                }
            }
            if (env.authors && b.h > 80) {
                const label = env.users[row.u] ? env.users[row.u].n : '';
                if (label) {
                    ctx.font = `600 11px ${FONTS.sans}`;
                    ctx.fillStyle = 'rgba(0,0,0,0.65)';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'alphabetic';
                    ctx.fillText(label.length > 26 ? label.slice(0, 25) + '…' : label, b.x + 12, b.y + b.h - 10);
                }
            }
            if (row.p) {
                ctx.font = `12px ${FONTS.sans}`;
                ctx.textAlign = 'right';
                ctx.textBaseline = 'top';
                ctx.fillStyle = 'rgba(0,0,0,0.55)';
                ctx.fillText('🔒', b.x + b.w - 6, b.y + 6);
            }
            break;
        }
        case 'frame': {
            ctx.setLineDash([]);
            ctx.fillStyle = d.co || (env.dark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.65)');
            roundRect(ctx, b.x, b.y, b.w, b.h, 4);
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = env.dark ? 'rgba(255,255,255,0.25)' : 'rgba(30,30,30,0.28)';
            ctx.stroke();
            ctx.font = `600 ${14 / Math.max(0.5, Math.min(env.zoom, 1.2))}px ${FONTS.sans}`;
            ctx.fillStyle = env.dark ? '#d6d6d6' : '#555b66';
            ctx.textBaseline = 'bottom';
            ctx.textAlign = 'left';
            const title = d.tt || '';
            ctx.fillText(title.length > 40 ? title.slice(0, 39) + '…' : title, b.x + 2, b.y - 6);
            break;
        }
        case 'image': {
            const img = env.image(d.fi);
            ctx.setLineDash([]);
            if (img && img.complete && img.naturalWidth) {
                ctx.drawImage(img, b.x, b.y, b.w, b.h);
            } else {
                ctx.fillStyle = env.dark ? '#333' : '#e9ecef';
                ctx.fillRect(b.x, b.y, b.w, b.h);
                ctx.fillStyle = '#868e96';
                ctx.font = `14px ${FONTS.sans}`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('…', b.x + b.w / 2, b.y + b.h / 2);
            }
            if ((d.sw || 0) > 0) {
                ctx.strokeStyle = stroke;
                ctx.strokeRect(b.x, b.y, b.w, b.h);
            }
            break;
        }
        case 'comment': {
            const replies = env.doc.derived().replies.get(row.id) || [];
            const resolved = d.rs === 1;
            ctx.setLineDash([]);
            ctx.globalAlpha *= resolved ? 0.5 : 1;
            const cx = d.x;
            const cy = d.y - 12;
            ctx.beginPath();
            ctx.arc(cx, cy, 13, 0, Math.PI * 2);
            ctx.moveTo(cx - 7, cy + 10);
            ctx.lineTo(cx - 10, cy + 20);
            ctx.lineTo(cx + 2, cy + 12);
            const colour = resolved ? '#868e96' : (env.users[row.u] ? env.users[row.u].c : '#e5484d');
            ctx.fillStyle = colour;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#fff';
            ctx.stroke();
            ctx.fillStyle = resolved ? '#fff' : ink(colour);
            ctx.font = `700 12px ${FONTS.sans}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(resolved ? '✓' : String(1 + replies.length), cx, cy + 1);
            break;
        }
        case 'emoji': {
            ctx.setLineDash([]);
            ctx.font = `${d.fs || 48}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(d.ch || '👍', b.x, b.y);
            break;
        }
        case 'timer': {
            ctx.setLineDash([]);
            const left = timerLeft(d, env.now);
            const done = !d.ps && d.en && left <= 0;
            ctx.shadowColor = 'rgba(0,0,0,0.25)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 3;
            roundRect(ctx, b.x, b.y, b.w, b.h, 14);
            ctx.fillStyle = done ? '#e5484d' : (left <= 10 && d.en && !d.ps ? '#f76b15' : (env.dark ? '#2a2f3a' : '#ffffff'));
            ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = 'rgba(0,0,0,0.12)';
            ctx.stroke();
            ctx.fillStyle = done || (left <= 10 && d.en && !d.ps) ? '#fff' : (env.dark ? '#f2f2f2' : '#1e1e1e');
            ctx.font = `700 ${Math.min(b.h * 0.5, 54)}px ${FONTS.mono}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(fmtClock(left), b.x + b.w / 2, b.y + b.h * 0.46);
            ctx.font = `600 11px ${FONTS.sans}`;
            ctx.globalAlpha *= 0.7;
            ctx.fillText(done ? env.labels.timesup : (d.ps || !d.en ? env.labels.paused : env.labels.running), b.x + b.w / 2, b.y + b.h - 14);
            break;
        }
        case 'link': {
            ctx.setLineDash([]);
            roundRect(ctx, b.x, b.y, b.w, b.h, 10);
            ctx.fillStyle = env.dark ? '#2a2f3a' : '#ffffff';
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = 'rgba(0,0,0,0.16)';
            ctx.stroke();
            ctx.fillStyle = '#2f6fed';
            ctx.font = `600 15px ${FONTS.sans}`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            const title = d.tt || d.ur || '';
            ctx.fillText('🔗 ' + (title.length > 34 ? title.slice(0, 33) + '…' : title), b.x + 14, b.y + 12);
            ctx.fillStyle = env.dark ? '#aab' : '#667085';
            ctx.font = `12px ${FONTS.sans}`;
            const url = d.ur || '';
            ctx.fillText(url.length > 44 ? url.slice(0, 43) + '…' : url, b.x + 14, b.y + 38);
            break;
        }
        default:
            break;
    }
    ctx.restore();
};

const ellipsePts = (b) => {
    const pts = [];
    for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        pts.push([b.x + b.w / 2 + Math.cos(a) * b.w / 2, b.y + b.h / 2 + Math.sin(a) * b.h / 2]);
    }
    return pts;
};

/**
 * The little vote dots on top of a voted element.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {Object} row Target row.
 * @param {Object} env Environment.
 */
const drawVotes = (ctx, row, env) => {
    const voters = env.doc.derived().votes.get(row.id);
    if (!voters || !voters.length) {
        return;
    }
    const b = env.doc.bounds(row);
    const r = 11;
    const shown = voters.slice(0, 5);
    let x = b.x + b.w - r;
    const y = b.y - r + 2;
    ctx.save();
    ctx.setLineDash([]);
    if (voters.length > 5) {
        ctx.fillStyle = '#1e1e1e';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `700 11px ${FONTS.sans}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(voters.length), x, y + 1);
        x -= r * 1.5;
    }
    for (const uid of shown.reverse()) {
        ctx.beginPath();
        ctx.arc(x, y, r - 3, 0, Math.PI * 2);
        ctx.fillStyle = env.users[uid] ? env.users[uid].c : '#6e56cf';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        x -= r * 1.3;
    }
    ctx.restore();
};

const GRID = 24;

export class Renderer {
    /**
     * Creates the renderer.
     *
     * @param {HTMLCanvasElement} canvas Main canvas.
     * @param {Object} opts Options: labels (strings for timer), image loader callbacks.
     */
    constructor(canvas, opts) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.doc = null;
        this.view = {x: 0, y: 0, z: 1};
        this.dark = false;
        this.background = 'dots';
        this.users = {};
        this.authors = true;
        this.now = () => Date.now() / 1000;
        this.labels = opts.labels;
        this.state = {selection: new Set(), marquee: null, guides: [], hover: null, bindTarget: null, handles: true, editing: null, ghost: null};
        this.people = new Map();
        this.lasers = [];
        this.reactions = [];
        this.me = 0;
        this.images = new Map();
        this.dirty = true;
        this.hideCursors = false;
        this.dpr = 1;
        this.w = 0;
        this.h = 0;
        this.loop = this.loop.bind(this);
        this.raf = requestAnimationFrame(this.loop);
    }

    destroy() {
        cancelAnimationFrame(this.raf);
    }

    resize() {
        const rect = this.canvas.getBoundingClientRect();
        this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        this.w = Math.max(1, Math.round(rect.width));
        this.h = Math.max(1, Math.round(rect.height));
        this.canvas.width = Math.round(this.w * this.dpr);
        this.canvas.height = Math.round(this.h * this.dpr);
        this.invalidate();
    }

    invalidate() {
        this.dirty = true;
    }

    toWorld(sx, sy) {
        return [sx / this.view.z + this.view.x, sy / this.view.z + this.view.y];
    }

    toScreen(wx, wy) {
        return [(wx - this.view.x) * this.view.z, (wy - this.view.y) * this.view.z];
    }

    visible() {
        const v = this.view;
        return {x: v.x, y: v.y, w: this.w / v.z, h: this.h / v.z};
    }

    image(file) {
        if (!file) {
            return null;
        }
        let entry = this.images.get(file);
        if (!entry) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => this.invalidate();
            img.src = this.mediaUrl + file;
            entry = img;
            this.images.set(file, entry);
        }
        return entry;
    }

    loop(ts) {
        const animating = this.lasers.length || this.reactions.length || this.people.size || this.state.pulse;
        if (this.dirty || animating || this.hasTimer) {
            this.draw(ts);
            this.dirty = false;
        }
        this.raf = requestAnimationFrame(this.loop);
    }

    env() {
        return {
            doc: this.doc, dark: this.dark, users: this.users, authors: this.authors, now: this.now(), zoom: this.view.z,
            image: (f) => this.image(f), labels: this.labels, me: this.me, editing: this.state.editing,
        };
    }

    drawBackground(ctx) {
        const dark = this.dark;
        ctx.fillStyle = dark ? '#16181d' : '#f7f8fa';
        if (this.background === 'plain') {
            ctx.fillStyle = dark ? '#16181d' : '#ffffff';
        }
        ctx.fillRect(0, 0, this.w, this.h);
        const z = this.view.z;
        let step = GRID * z;
        if (this.background === 'plain') {
            return;
        }
        while (step < 14) {
            step *= 2;
        }
        const ox = -((this.view.x * z) % step);
        const oy = -((this.view.y * z) % step);
        const colour = dark ? 'rgba(255,255,255,0.11)' : 'rgba(30,40,60,0.13)';
        ctx.fillStyle = colour;
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1;
        if (this.background === 'dots' || this.background === 'dark') {
            const r = Math.max(0.9, Math.min(1.6, z * 1.1));
            for (let x = ox; x < this.w; x += step) {
                for (let y = oy; y < this.h; y += step) {
                    ctx.beginPath();
                    ctx.arc(x, y, r, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        } else if (this.background === 'grid') {
            ctx.beginPath();
            for (let x = ox; x < this.w; x += step) {
                ctx.moveTo(Math.round(x) + 0.5, 0);
                ctx.lineTo(Math.round(x) + 0.5, this.h);
            }
            for (let y = oy; y < this.h; y += step) {
                ctx.moveTo(0, Math.round(y) + 0.5);
                ctx.lineTo(this.w, Math.round(y) + 0.5);
            }
            ctx.stroke();
        } else if (this.background === 'lines') {
            ctx.beginPath();
            for (let y = oy; y < this.h; y += step * 1.4) {
                ctx.moveTo(0, Math.round(y) + 0.5);
                ctx.lineTo(this.w, Math.round(y) + 0.5);
            }
            ctx.stroke();
        }
    }

    draw(ts) {
        const ctx = this.ctx;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.drawBackground(ctx);
        if (!this.doc) {
            return;
        }
        const env = this.env();
        const vis = this.visible();
        const pad = 40 / this.view.z;
        const area = {x: vis.x - pad, y: vis.y - pad, w: vis.w + pad * 2, h: vis.h + pad * 2};
        ctx.save();
        ctx.scale(this.view.z, this.view.z);
        ctx.translate(-this.view.x, -this.view.y);
        this.hasTimer = false;
        const rows = this.doc.list();
        const editing = this.state.editing;
        for (const row of rows) {
            if (row.t === 'vote' || row.t === 'reply') {
                continue;
            }
            if (row.t === 'timer') {
                this.hasTimer = true;
            }
            const b = this.doc.bounds(row);
            const grown = row.t === 'frame' ? {x: b.x, y: b.y - 30, w: b.w, h: b.h + 30} : b;
            if (!intersects(grown, area) && b.w + b.h > 0) {
                continue;
            }
            if (editing === row.id && row.t === 'text') {
                continue;
            }
            drawElement(ctx, row, env);
        }
        for (const row of rows) {
            if (this.doc.derived().votes.has(row.id)) {
                const b = this.doc.bounds(row);
                if (intersects(b, area)) {
                    drawVotes(ctx, row, env);
                }
            }
        }
        this.drawOverlays(ctx, ts);
        ctx.restore();
        this.drawScreenOverlays(ctx, ts);
    }

    drawOverlays(ctx) {
        const z = this.view.z;
        const s = this.state;
        const accent = '#2f6fed';
        ctx.setLineDash([]);
        if (s.bindTarget) {
            const row = this.doc.get(s.bindTarget);
            if (row) {
                const b = this.doc.bounds(row);
                ctx.strokeStyle = accent;
                ctx.lineWidth = 2 / z;
                ctx.setLineDash([6 / z, 4 / z]);
                ctx.strokeRect(b.x - 4 / z, b.y - 4 / z, b.w + 8 / z, b.h + 8 / z);
                ctx.setLineDash([]);
            }
        }
        if (s.hover && !s.selection.has(s.hover)) {
            const row = this.doc.get(s.hover);
            if (row && row.t !== 'pen') {
                const b = this.doc.bounds(row);
                ctx.strokeStyle = 'rgba(47,111,237,0.6)';
                ctx.lineWidth = 1.5 / z;
                ctx.strokeRect(b.x - 2 / z, b.y - 2 / z, b.w + 4 / z, b.h + 4 / z);
            }
        }
        for (const id of s.selection) {
            const row = this.doc.get(id);
            if (!row) {
                continue;
            }
            const b = this.doc.bounds(row);
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.5 / z;
            if (row.t === 'comment') {
                continue;
            }
            ctx.strokeRect(b.x - 3 / z, b.y - 3 / z, b.w + 6 / z, b.h + 6 / z);
        }
        for (const g of s.guides) {
            ctx.strokeStyle = '#e5309a';
            ctx.lineWidth = 1 / z;
            ctx.beginPath();
            if (g.axis === 'x') {
                ctx.moveTo(g.at, g.from - 20 / z);
                ctx.lineTo(g.at, g.to + 20 / z);
            } else {
                ctx.moveTo(g.from - 20 / z, g.at);
                ctx.lineTo(g.to + 20 / z, g.at);
            }
            ctx.stroke();
        }
        if (s.marquee) {
            const m = s.marquee;
            ctx.fillStyle = 'rgba(47,111,237,0.08)';
            ctx.strokeStyle = 'rgba(47,111,237,0.8)';
            ctx.lineWidth = 1 / z;
            ctx.fillRect(m.x, m.y, m.w, m.h);
            ctx.strokeRect(m.x, m.y, m.w, m.h);
        }
        if (s.ghost) {
            drawElement(ctx, s.ghost, this.env());
        }
    }

    selectionBox() {
        const rows = [...this.state.selection].map((id) => this.doc.get(id)).filter(Boolean);
        if (!rows.length) {
            return null;
        }
        return union(rows.map((r) => this.doc.bounds(r)));
    }

    drawScreenOverlays(ctx, ts) {
        const now = performance.now();
        // Handles around the selection.
        const sb = this.state.handles ? this.selectionBox() : null;
        if (sb && this.state.selection.size) {
            const rows = [...this.state.selection].map((id) => this.doc.get(id)).filter(Boolean);
            const single = rows.length === 1 ? rows[0] : null;
            this.state.handlePoints = this.handlePoints(sb, single);
            ctx.setLineDash([]);
            for (const h of this.state.handlePoints) {
                const [sx, sy] = this.toScreen(h.x, h.y);
                ctx.beginPath();
                if (h.kind === 'rotate') {
                    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
                } else {
                    ctx.rect(sx - 5, sy - 5, 10, 10);
                }
                ctx.fillStyle = '#fff';
                ctx.fill();
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = '#2f6fed';
                ctx.stroke();
            }
            if (single && this.state.quickAdd) {
                this.state.quickPoints = this.quickPoints(single);
                for (const q of this.state.quickPoints) {
                    const [sx, sy] = this.toScreen(q.x, q.y);
                    ctx.beginPath();
                    ctx.arc(sx, sy, 11, 0, Math.PI * 2);
                    ctx.fillStyle = '#2f6fed';
                    ctx.fill();
                    ctx.fillStyle = '#fff';
                    ctx.font = `700 16px ${FONTS.sans}`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText('+', sx, sy + 0.5);
                }
            } else {
                this.state.quickPoints = [];
            }
        } else {
            this.state.handlePoints = [];
            this.state.quickPoints = [];
        }
        // Remote cursors, laser trails and reactions.
        if (!this.hideCursors) {
            for (const [id, p] of this.people) {
                if (p.x === undefined || p.pg !== this.doc?.pageid || p.idle) {
                    continue;
                }
                const [sx, sy] = this.toScreen(p.x, p.y);
                if (sx < -40 || sy < -40 || sx > this.w + 40 || sy > this.h + 40) {
                    continue;
                }
                this.drawCursor(ctx, sx, sy, p.color || '#6e56cf', p.name || '', p.hand);
                void id;
            }
        }
        this.lasers = this.lasers.filter((l) => now - l.last < 1400);
        for (const l of this.lasers) {
            const pts = l.pts.filter((p) => now - p[2] < 1300);
            for (let i = 1; i < pts.length; i++) {
                const age = (now - pts[i][2]) / 1300;
                const [x1, y1] = this.toScreen(pts[i - 1][0], pts[i - 1][1]);
                const [x2, y2] = this.toScreen(pts[i][0], pts[i][1]);
                ctx.strokeStyle = l.color;
                ctx.globalAlpha = Math.max(0, 1 - age);
                ctx.lineWidth = 5 * (1 - age * 0.6);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
            }
            if (pts.length) {
                const [hx, hy] = this.toScreen(pts[pts.length - 1][0], pts[pts.length - 1][1]);
                ctx.globalAlpha = Math.max(0, 1 - (now - pts[pts.length - 1][2]) / 1300);
                ctx.fillStyle = l.color;
                ctx.shadowColor = l.color;
                ctx.shadowBlur = 12;
                ctx.beginPath();
                ctx.arc(hx, hy, 6, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
            }
            ctx.globalAlpha = 1;
        }
        this.reactions = this.reactions.filter((r) => now - r.t0 < 2600);
        for (const r of this.reactions) {
            const k = (now - r.t0) / 2600;
            const [sx, sy] = this.toScreen(r.x, r.y);
            ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
            ctx.font = `${34 + 10 * Math.sin(k * 6)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(r.ch, sx + Math.sin(k * 9 + r.t0) * 14, sy - k * 150);
            ctx.globalAlpha = 1;
        }
        void ts;
    }

    drawCursor(ctx, x, y, colour, name, hand) {
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = colour;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 17);
        ctx.lineTo(4.6, 13.2);
        ctx.lineTo(8, 20);
        ctx.lineTo(10.6, 18.8);
        ctx.lineTo(7.4, 12.2);
        ctx.lineTo(12.6, 12.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (name) {
            ctx.font = `600 12px ${FONTS.sans}`;
            const label = (hand ? '✋ ' : '') + (name.length > 22 ? name.slice(0, 21) + '…' : name);
            const w = ctx.measureText(label).width + 14;
            ctx.fillStyle = colour;
            roundRect(ctx, 12, 18, w, 20, 10);
            ctx.fill();
            ctx.fillStyle = ink(colour);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, 19, 28.5);
        }
        ctx.restore();
    }

    handlePoints(sb, single) {
        const pts = [];
        if (single && single.t === 'line') {
            const p = this.doc.path(single);
            if (p.length >= 2) {
                pts.push({kind: 'start', x: p[0][0], y: p[0][1]}, {kind: 'end', x: p[p.length - 1][0], y: p[p.length - 1][1]});
            }
            return pts;
        }
        if (single && (single.t === 'pen' || single.t === 'comment' || single.t === 'emoji' || single.t === 'timer')) {
            return pts;
        }
        const r = single && single.d.a ? single : null;
        const b = single ? box(single) : sb;
        const a = single ? (single.d.a || 0) : 0;
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        const spec = [['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]];
        for (const [k, fx, fy] of spec) {
            const px = b.x + b.w * fx;
            const py = b.y + b.h * fy;
            const [rx, ry] = a ? rotPt(px, py, cx, cy, a) : [px, py];
            pts.push({kind: k, x: rx, y: ry});
        }
        if (single) {
            const [rx, ry] = rotPt(cx, b.y - 28 / this.view.z, cx, cy, a);
            pts.push({kind: 'rotate', x: rx, y: ry});
        }
        void r;
        return pts;
    }

    quickPoints(row) {
        if (!['sticky', 'rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star'].includes(row.t)) {
            return [];
        }
        const b = this.doc.bounds(row);
        const o = 22 / this.view.z;
        return [
            {dir: 'n', x: b.x + b.w / 2, y: b.y - o}, {dir: 'e', x: b.x + b.w + o, y: b.y + b.h / 2},
            {dir: 's', x: b.x + b.w / 2, y: b.y + b.h + o}, {dir: 'w', x: b.x - o, y: b.y + b.h / 2},
        ];
    }

    /**
     * The minimap.
     *
     * @param {HTMLCanvasElement} canvas Minimap canvas.
     * @returns {Object|null} Mapping used to turn a click into a world point.
     */
    drawMinimap(canvas) {
        if (!this.doc) {
            return null;
        }
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        const vis = this.visible();
        const content = this.doc.contentBounds();
        const area = union(content ? [content, vis] : [vis]);
        const pad = Math.max(area.w, area.h) * 0.08;
        const ax = area.x - pad;
        const ay = area.y - pad;
        const aw = area.w + pad * 2;
        const ah = area.h + pad * 2;
        const k = Math.min(w / aw, h / ah);
        const ox = (w - aw * k) / 2;
        const oy = (h - ah * k) / 2;
        for (const row of this.doc.list()) {
            if (row.t === 'vote' || row.t === 'reply') {
                continue;
            }
            const b = this.doc.bounds(row);
            ctx.fillStyle = row.t === 'sticky' ? (row.d.co || '#fff176') : (row.t === 'frame' ? 'rgba(120,130,150,0.25)' : 'rgba(80,90,110,0.55)');
            ctx.fillRect(ox + (b.x - ax) * k, oy + (b.y - ay) * k, Math.max(1.5, b.w * k), Math.max(1.5, b.h * k));
        }
        ctx.strokeStyle = '#2f6fed';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ox + (vis.x - ax) * k, oy + (vis.y - ay) * k, vis.w * k, vis.h * k);
        return {ax, ay, k, ox, oy};
    }
}

const rotPt = (px, py, cx, cy, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c];
};

export {clamp};
