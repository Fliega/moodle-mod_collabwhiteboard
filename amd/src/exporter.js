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
 * Export: PNG, SVG, PDF and the board file.
 *
 * @module     mod_collabwhiteboard/exporter
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable complexity, no-nested-ternary, promise/param-names */

/* eslint-disable max-len */

import {drawElement, measureText, adapt, FONTS, timerLeft, fmtClock} from 'mod_collabwhiteboard/draw';
import {union, polygon, box} from 'mod_collabwhiteboard/geom';

/**
 * Bounds of what will be exported.
 *
 * @param {Object} doc Document.
 * @param {Object[]} rows Rows to export.
 * @returns {{x:number,y:number,w:number,h:number}}
 */
const area = (doc, rows) => {
    const b = union(rows.map((r) => doc.bounds(r)));
    const pad = 40;
    return b ? {x: b.x - pad, y: b.y - pad - 20, w: b.w + pad * 2, h: b.h + pad * 2 + 20} : {x: 0, y: 0, w: 800, h: 600};
};

const exportable = (doc, only) => doc.list().filter((r) => !['vote', 'reply'].includes(r.t) && (!only || only.has(r.id)));

/**
 * Renders rows to a canvas.
 *
 * @param {Object} R Renderer (used for its environment and image cache).
 * @param {Object} opts Options: only (id set), scale, transparent, background.
 * @returns {HTMLCanvasElement}
 */
export const toCanvas = (R, opts = {}) => {
    const doc = R.doc;
    const rows = exportable(doc, opts.only);
    const a = area(doc, rows);
    let scale = opts.scale || 2;
    scale = Math.min(scale, 8000 / Math.max(a.w, a.h), 100000000 / (a.w * a.h) ** 0.5 / 1000);
    scale = Math.max(0.1, scale);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(a.w * scale));
    canvas.height = Math.max(1, Math.round(a.h * scale));
    const ctx = canvas.getContext('2d');
    const dark = opts.dark === undefined ? R.dark : opts.dark;
    if (!opts.transparent) {
        ctx.fillStyle = dark ? '#16181d' : '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.scale(scale, scale);
    ctx.translate(-a.x, -a.y);
    const env = Object.assign(R.env(), {dark, zoom: scale, editing: null});
    for (const row of rows) {
        drawElement(ctx, row, env);
    }
    return canvas;
};

export const download = (blobOrUrl, name) => {
    const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (typeof blobOrUrl !== 'string') {
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
};

export const png = (R, name, opts) => new Promise((resolve) => {
    toCanvas(R, opts).toBlob((blob) => {
        if (name) {
            download(blob, name + '.png');
        }
        resolve(blob);
    }, 'image/png');
});

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/**
 * Builds an SVG of the page. Shapes, lines, pen strokes, text, sticky notes and frames are vector; pictures are embedded.
 *
 * @param {Object} R Renderer.
 * @param {Object} opts Options: only (id set), dark.
 * @returns {Promise<string>}
 */
export const svg = async(R, opts = {}) => {
    const doc = R.doc;
    const rows = exportable(doc, opts.only);
    const a = area(doc, rows);
    const dark = opts.dark === undefined ? R.dark : opts.dark;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.x} ${a.y} ${a.w} ${a.h}" width="${Math.round(a.w)}" height="${Math.round(a.h)}">`);
    out.push(`<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="${dark ? '#16181d' : '#ffffff'}"/>`);
    const dash = (d) => (d.ds === 'dashed' ? ` stroke-dasharray="${(d.sw || 2) * 4} ${(d.sw || 2) * 3}"` : (d.ds === 'dotted' ? ` stroke-dasharray="${d.sw || 2} ${(d.sw || 2) * 2.2}"` : ''));
    const txt = (lines, x, y, fs, fill, anchor, ff, weight = 400) => lines.map((l, i) =>
        `<text x="${x}" y="${y + i * fs * 1.25 + fs}" font-size="${fs}" font-family='${FONTS[ff] || FONTS.sans}' font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${xml(l)}</text>`).join('');
    const embed = async(file) => {
        const img = R.image(file);
        if (!img) {
            return '';
        }
        try {
            if (!img.complete) {
                await new Promise((r) => {
                    img.onload = r;
                    img.onerror = r;
                });
            }
            const c = document.createElement('canvas');
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            c.getContext('2d').drawImage(img, 0, 0);
            return c.toDataURL('image/png');
        } catch (e) {
            return '';
        }
    };
    for (const row of rows) {
        const d = row.d;
        const b = box(row);
        const st = adapt(d.st || '#1e1e1e', dark);
        const fl = d.fl && d.fl !== 'transparent' ? d.fl : 'none';
        const op = d.op !== undefined && d.op < 100 ? ` opacity="${d.op / 100}"` : '';
        const rotate = d.a ? ` transform="rotate(${d.a * 180 / Math.PI} ${b.x + b.w / 2} ${b.y + b.h / 2})"` : '';
        const common = `stroke="${st}" stroke-width="${d.sw || 2}" fill="${fl}"${dash(d)}${op}${rotate}`;
        const label = d.tx ? (() => {
            const fs = d.fs || 18;
            const m = measureText(d.tx, fs, d.ff || 'sans', false, Math.max(20, b.w - 16));
            const y0 = b.y + Math.max(4, (b.h - m.lines.length * fs * 1.25) / 2) - fs * 0.15;
            return `<g${rotate}>${txt(m.lines, b.x + b.w / 2, y0, fs, adapt(d.tc || '#1e1e1e', dark), 'middle', d.ff)}</g>`;
        })() : '';
        switch (row.t) {
            case 'rect':
                out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${d.r === undefined ? 6 : d.r}" ${common}/>${label}`);
                break;
            case 'ellipse':
                out.push(`<ellipse cx="${b.x + b.w / 2}" cy="${b.y + b.h / 2}" rx="${b.w / 2}" ry="${b.h / 2}" ${common}/>${label}`);
                break;
            case 'diamond': case 'triangle': case 'hexagon': case 'star':
                out.push(`<polygon points="${polygon(row.t, b).map((p) => p.join(',')).join(' ')}" ${common}/>${label}`);
                break;
            case 'line': {
                const pts = doc.path(row);
                if (pts.length > 1) {
                    out.push(`<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${st}" stroke-width="${d.sw || 2}" stroke-linecap="round" stroke-linejoin="round"${dash(d)}${op}/>`);
                    const head = (kind, tip, from) => {
                        if (!kind || kind === 'none') {
                            return;
                        }
                        const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
                        const s = 8 + (d.sw || 2) * 2.2;
                        if (kind === 'dot') {
                            out.push(`<circle cx="${tip[0]}" cy="${tip[1]}" r="${s * 0.4}" fill="${st}"/>`);
                        } else if (kind === 'bar') {
                            out.push(`<line x1="${tip[0] + Math.cos(ang + Math.PI / 2) * s / 2}" y1="${tip[1] + Math.sin(ang + Math.PI / 2) * s / 2}" x2="${tip[0] - Math.cos(ang + Math.PI / 2) * s / 2}" y2="${tip[1] - Math.sin(ang + Math.PI / 2) * s / 2}" stroke="${st}" stroke-width="${d.sw || 2}"/>`);
                        } else {
                            out.push(`<polygon points="${tip[0]},${tip[1]} ${tip[0] - Math.cos(ang - 0.45) * s},${tip[1] - Math.sin(ang - 0.45) * s} ${tip[0] - Math.cos(ang + 0.45) * s},${tip[1] - Math.sin(ang + 0.45) * s}" fill="${st}"/>`);
                        }
                    };
                    head(d.ea, pts[pts.length - 1], pts[pts.length - 2]);
                    head(d.sa, pts[0], pts[1]);
                }
                break;
            }
            case 'pen': {
                const p = d.pts || [];
                if (p.length >= 4) {
                    let path = `M${p[0]} ${p[1]}`;
                    for (let i = 2; i < p.length - 2; i += 2) {
                        path += ` Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
                    }
                    path += ` L${p[p.length - 2]} ${p[p.length - 1]}`;
                    out.push(`<path d="${path}" fill="none" stroke="${st}" stroke-width="${(d.sw || 2) * (d.hl ? 4 : 1)}" stroke-linecap="round" stroke-linejoin="round" opacity="${d.hl ? 0.38 : (d.op || 100) / 100}"/>`);
                }
                break;
            }
            case 'text': {
                const fs = d.fs || 24;
                const m = measureText(d.tx || '', fs, d.ff || 'sans', d.bd, d.w || 0);
                const anchor = d.fa === 'c' ? 'middle' : (d.fa === 'r' ? 'end' : 'start');
                const x = d.fa === 'c' ? b.x + (d.w || m.w) / 2 : (d.fa === 'r' ? b.x + (d.w || m.w) : b.x);
                out.push(`<g${rotate}${op}>${txt(m.lines, x, b.y - fs * 0.15, fs, adapt(d.tc || d.st || '#1e1e1e', dark), anchor, d.ff, d.bd ? 700 : 400)}</g>`);
                break;
            }
            case 'sticky': {
                out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4" fill="${d.co || '#fff176'}"${rotate}/>`);
                if (d.tx) {
                    const fs = d.fs || 20;
                    const m = measureText(d.tx, fs, d.ff || 'sans', false, b.w - 28);
                    out.push(`<g${rotate}>${txt(m.lines, b.x + b.w / 2, b.y + Math.max(12, (b.h - 20 - m.lines.length * fs * 1.25) / 2) - fs * 0.15, fs, '#25282d', 'middle', d.ff)}</g>`);
                }
                break;
            }
            case 'frame':
                out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4" fill="${dark ? 'none' : '#ffffff'}" stroke="${dark ? '#666' : '#c4c8cf'}" stroke-width="1.5"/>`);
                out.push(`<text x="${b.x + 2}" y="${b.y - 8}" font-size="14" font-family='${FONTS.sans}' font-weight="600" fill="${dark ? '#d6d6d6' : '#555b66'}">${xml(d.tt || '')}</text>`);
                break;
            case 'image': {
                const url = await embed(d.fi);
                if (url) {
                    out.push(`<image x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" href="${url}"${rotate}/>`);
                }
                break;
            }
            case 'emoji':
                out.push(`<text x="${b.x}" y="${b.y + (d.fs || 48)}" font-size="${d.fs || 48}">${xml(d.ch || '')}</text>`);
                break;
            case 'timer':
                out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="14" fill="#fff" stroke="#ccc"/><text x="${b.x + b.w / 2}" y="${b.y + b.h * 0.62}" font-size="${Math.min(b.h * 0.5, 54)}" font-family='${FONTS.mono}' font-weight="700" text-anchor="middle">${fmtClock(timerLeft(d, R.now()))}</text>`);
                break;
            case 'link':
                out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10" fill="#fff" stroke="#ccc"/><text x="${b.x + 14}" y="${b.y + 28}" font-size="15" fill="#2f6fed" font-family='${FONTS.sans}'>${xml(d.tt || d.ur || '')}</text>`);
                break;
            default:
                break;
        }
    }
    out.push('</svg>');
    return out.join('\n');
};

/**
 * A one page PDF with the board as a picture. Written by hand so no library is needed.
 *
 * @param {Object} R Renderer.
 * @param {Object} opts Options.
 * @returns {Promise<Blob>}
 */
export const pdf = async(R, opts = {}) => {
    const canvas = toCanvas(R, Object.assign({scale: 2, dark: false}, opts));
    const jpeg = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    const w = canvas.width;
    const h = canvas.height;
    const pageW = 842;
    const pageH = Math.max(100, Math.round(pageW * h / w));
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let len = 0;
    const push = (data) => {
        const chunk = typeof data === 'string' ? enc.encode(data) : data;
        parts.push(chunk);
        len += chunk.length;
    };
    const obj = (n, body) => {
        offsets[n] = len;
        push(`${n} 0 obj\n${body}\nendobj\n`);
    };
    push('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    offsets[4] = len;
    push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
    push(bytes);
    push('\nendstream\nendobj\n');
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
    obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const xref = len;
    let table = `xref\n0 6\n0000000000 65535 f \n`;
    for (let i = 1; i <= 5; i++) {
        table += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    push(table + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, {type: 'application/pdf'});
};

/**
 * The board as a file that can be imported again.
 *
 * @param {Object} doc Document.
 * @param {string} title Board title.
 * @returns {string} JSON.
 */
export const boardFile = (doc, title) => JSON.stringify({cwb: 1, title, els: doc.list().map((r) => ({t: r.t, d: r.d, z: r.z, id: r.id, l: r.l}))});
