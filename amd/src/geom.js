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
 * Pure geometry helpers: bounds, hit testing, snapping, path simplification, connector anchors.
 *
 * @module     mod_collabwhiteboard/geom
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable complexity */

/* eslint-disable max-len, no-bitwise */

export const BOX_TYPES = ['rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star', 'text', 'sticky', 'image', 'frame', 'timer', 'link'];
export const SHAPE_TYPES = ['rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star'];
export const PATH_TYPES = ['line', 'pen'];

let counter = 0;

/**
 * Makes a lowercase id that is unique for practical purposes.
 *
 * @returns {string}
 */
export const uid = () => {
    counter = (counter + 1) % 46656;
    return 'e' + Date.now().toString(36) + counter.toString(36).padStart(3, '0') + Math.random().toString(36).slice(2, 7);
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

/**
 * Rotates a point around a centre.
 *
 * @param {number} px Point x.
 * @param {number} py Point y.
 * @param {number} cx Centre x.
 * @param {number} cy Centre y.
 * @param {number} a Angle in radians.
 * @returns {number[]}
 */
export const rot = (px, py, cx, cy, a) => {
    if (!a) {
        return [px, py];
    }
    const c = Math.cos(a);
    const s = Math.sin(a);
    const dx = px - cx;
    const dy = py - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
};

/**
 * Points of a pen stroke or line as pairs. Pen strokes are stored as x, y pairs relative to nothing (absolute).
 *
 * @param {Object} row Element row.
 * @returns {number[][]}
 */
export const pathPoints = (row) => {
    const out = [];
    const p = row.d.pts || [];
    for (let i = 0; i + 1 < p.length; i += 2) {
        out.push([p[i], p[i + 1]]);
    }
    return out;
};

/**
 * Plain bounds without rotation.
 *
 * @param {Object} row Element row.
 * @returns {{x:number,y:number,w:number,h:number}}
 */
export const box = (row) => {
    const d = row.d;
    if (PATH_TYPES.includes(row.t)) {
        const pts = pathPoints(row);
        if (!pts.length) {
            return {x: d.x || 0, y: d.y || 0, w: 0, h: 0};
        }
        let x1 = Infinity;
        let y1 = Infinity;
        let x2 = -Infinity;
        let y2 = -Infinity;
        for (const [x, y] of pts) {
            x1 = Math.min(x1, x);
            y1 = Math.min(y1, y);
            x2 = Math.max(x2, x);
            y2 = Math.max(y2, y);
        }
        return {x: x1, y: y1, w: x2 - x1, h: y2 - y1};
    }
    if (row.t === 'comment') {
        return {x: (d.x || 0) - 14, y: (d.y || 0) - 28, w: 28, h: 32};
    }
    if (row.t === 'emoji') {
        const s = d.fs || 48;
        return {x: d.x || 0, y: d.y || 0, w: s * 1.2, h: s * 1.2};
    }
    return {x: d.x || 0, y: d.y || 0, w: d.w || 0, h: d.h || 0};
};

/**
 * Axis aligned bounds including rotation.
 *
 * @param {Object} row Element row.
 * @returns {{x:number,y:number,w:number,h:number}}
 */
export const aabb = (row) => {
    const b = box(row);
    const a = row.d.a || 0;
    if (!a || PATH_TYPES.includes(row.t)) {
        return b;
    }
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => rot(x, y, cx, cy, a));
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return {x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y};
};

/**
 * Union of several boxes.
 *
 * @param {Object[]} boxes Boxes.
 * @returns {{x:number,y:number,w:number,h:number}|null}
 */
export const union = (boxes) => {
    if (!boxes.length) {
        return null;
    }
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const b of boxes) {
        x1 = Math.min(x1, b.x);
        y1 = Math.min(y1, b.y);
        x2 = Math.max(x2, b.x + b.w);
        y2 = Math.max(y2, b.y + b.h);
    }
    return {x: x1, y: y1, w: x2 - x1, h: y2 - y1};
};

export const intersects = (a, b) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
export const contains = (outer, inner) => inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

/**
 * Distance from a point to a segment.
 *
 * @param {number} px Point x.
 * @param {number} py Point y.
 * @param {number} ax Segment start x.
 * @param {number} ay Segment start y.
 * @param {number} bx Segment end x.
 * @param {number} by Segment end y.
 * @returns {number}
 */
export const segDist = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) {
        return dist(px, py, ax, ay);
    }
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
    return dist(px, py, ax + t * dx, ay + t * dy);
};

/**
 * Distance from a point to a polyline.
 *
 * @param {number} px Point x.
 * @param {number} py Point y.
 * @param {number[][]} pts Points.
 * @returns {number}
 */
export const polyDist = (px, py, pts) => {
    let best = Infinity;
    if (pts.length === 1) {
        return dist(px, py, pts[0][0], pts[0][1]);
    }
    for (let i = 0; i + 1 < pts.length; i++) {
        best = Math.min(best, segDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    }
    return best;
};

/**
 * The polygon of a shape in its own (unrotated) frame.
 *
 * @param {string} type Shape type.
 * @param {{x:number,y:number,w:number,h:number}} b Box.
 * @returns {number[][]|null} Polygon, or null for ellipse and rectangle.
 */
export const polygon = (type, b) => {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    if (type === 'diamond') {
        return [[cx, b.y], [b.x + b.w, cy], [cx, b.y + b.h], [b.x, cy]];
    }
    if (type === 'triangle') {
        return [[cx, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
    }
    if (type === 'hexagon') {
        const k = b.w * 0.25;
        return [[b.x + k, b.y], [b.x + b.w - k, b.y], [b.x + b.w, cy], [b.x + b.w - k, b.y + b.h], [b.x + k, b.y + b.h], [b.x, cy]];
    }
    if (type === 'star') {
        const out = [];
        const rx = b.w / 2;
        const ry = b.h / 2;
        for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? 1 : 0.42;
            const ang = -Math.PI / 2 + i * Math.PI / 5;
            out.push([cx + Math.cos(ang) * rx * r, cy + Math.sin(ang) * ry * r]);
        }
        return out;
    }
    return null;
};

export const inPolygon = (x, y, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
};

/**
 * Whether a world point hits an element.
 *
 * @param {Object} row Element row. For arrows pass the row with effective points already in d.pts.
 * @param {number} x World x.
 * @param {number} y World y.
 * @param {number} tol Tolerance in world units.
 * @returns {boolean}
 */
export const hit = (row, x, y, tol) => {
    const t = row.t;
    if (PATH_TYPES.includes(t)) {
        const pts = pathPoints(row);
        return polyDist(x, y, pts) <= Math.max(tol, (row.d.sw || 2) / 2 + tol * 0.5) + (t === 'pen' && row.d.hl ? 8 : 0);
    }
    if (t === 'comment') {
        return dist(x, y, row.d.x, row.d.y - 12) <= 18 + tol;
    }
    const b = box(row);
    const a = row.d.a || 0;
    const [lx, ly] = rot(x, y, b.x + b.w / 2, b.y + b.h / 2, -a);
    if (t === 'frame') {
        const inside = lx >= b.x - tol && lx <= b.x + b.w + tol && ly >= b.y - tol && ly <= b.y + b.h + tol;
        const inner = lx > b.x + tol && lx < b.x + b.w - tol && ly > b.y + tol && ly < b.y + b.h - tol;
        const title = lx >= b.x && lx <= b.x + Math.min(b.w, 260) && ly >= b.y - 30 && ly <= b.y;
        return (inside && !inner) || title;
    }
    if (t === 'ellipse') {
        const rx = b.w / 2 + tol;
        const ry = b.h / 2 + tol;
        const dx = lx - (b.x + b.w / 2);
        const dy = ly - (b.y + b.h / 2);
        return rx > 0 && ry > 0 && (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
    }
    const poly = polygon(t, b);
    if (poly) {
        return inPolygon(lx, ly, poly) || polyDist(lx, ly, poly.concat([poly[0]])) <= tol;
    }
    return lx >= b.x - tol && lx <= b.x + b.w + tol && ly >= b.y - tol && ly <= b.y + b.h + tol;
};

/**
 * Douglas-Peucker simplification of a flat [x, y, x, y ...] array.
 *
 * @param {number[]} flat Points.
 * @param {number} eps Tolerance.
 * @returns {number[]}
 */
export const simplify = (flat, eps) => {
    const n = flat.length / 2;
    if (n < 3) {
        return flat.slice();
    }
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
        const [s, e] = stack.pop();
        let worst = 0;
        let index = -1;
        for (let i = s + 1; i < e; i++) {
            const d = segDist(flat[i * 2], flat[i * 2 + 1], flat[s * 2], flat[s * 2 + 1], flat[e * 2], flat[e * 2 + 1]);
            if (d > worst) {
                worst = d;
                index = i;
            }
        }
        if (worst > eps && index > 0) {
            keep[index] = 1;
            stack.push([s, index], [index, e]);
        }
    }
    const out = [];
    for (let i = 0; i < n; i++) {
        if (keep[i]) {
            out.push(flat[i * 2], flat[i * 2 + 1]);
        }
    }
    return out;
};

/**
 * Where a line from the centre of a shape towards a point leaves the shape.
 *
 * @param {Object} row Shape row.
 * @param {number} tx Target x.
 * @param {number} ty Target y.
 * @returns {number[]} Point on the outline.
 */
export const anchor = (row, tx, ty) => {
    const b = box(row);
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const a = row.d.a || 0;
    const [lx, ly] = rot(tx, ty, cx, cy, -a);
    const dx = lx - cx;
    const dy = ly - cy;
    if (dx === 0 && dy === 0) {
        return [cx, cy];
    }
    let hx;
    let hy;
    if (row.t === 'ellipse') {
        const rx = b.w / 2 || 1;
        const ry = b.h / 2 || 1;
        const k = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry));
        hx = cx + dx * k;
        hy = cy + dy * k;
    } else {
        const poly = polygon(row.t, b);
        if (poly) {
            let best = null;
            for (let i = 0; i < poly.length; i++) {
                const p = poly[i];
                const q = poly[(i + 1) % poly.length];
                const hitp = raySeg(cx, cy, dx, dy, p[0], p[1], q[0], q[1]);
                if (hitp && (!best || hitp.t < best.t)) {
                    best = hitp;
                }
            }
            if (best) {
                hx = best.x;
                hy = best.y;
            } else {
                hx = cx;
                hy = cy;
            }
        } else {
            const sx = dx === 0 ? Infinity : (b.w / 2) / Math.abs(dx);
            const sy = dy === 0 ? Infinity : (b.h / 2) / Math.abs(dy);
            const k = Math.min(sx, sy);
            hx = cx + dx * k;
            hy = cy + dy * k;
        }
    }
    return rot(hx, hy, cx, cy, a);
};

const raySeg = (ox, oy, dx, dy, ax, ay, bx, by) => {
    const sx = bx - ax;
    const sy = by - ay;
    const den = dx * sy - dy * sx;
    if (Math.abs(den) < 1e-9) {
        return null;
    }
    const t = ((ax - ox) * sy - (ay - oy) * sx) / den;
    const u = ((ax - ox) * dy - (ay - oy) * dx) / den;
    if (t >= 0 && u >= 0 && u <= 1) {
        return {t, x: ox + dx * t, y: oy + dy * t};
    }
    return null;
};

/**
 * Points of an elbow (right angle) connector between two points.
 *
 * @param {number[]} a Start.
 * @param {number[]} b End.
 * @returns {number[][]}
 */
export const elbow = (a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    if (Math.abs(dx) >= Math.abs(dy)) {
        const mx = a[0] + dx / 2;
        return [a, [mx, a[1]], [mx, b[1]], b];
    }
    const my = a[1] + dy / 2;
    return [a, [a[0], my], [b[0], my], b];
};

/**
 * Snaps a value to a grid.
 *
 * @param {number} v Value.
 * @param {number} grid Grid size, 0 for none.
 * @returns {number}
 */
export const snap = (v, grid) => (grid ? Math.round(v / grid) * grid : v);

/**
 * Finds the smallest shift that aligns the moving box edges or centres with other boxes (smart guides).
 *
 * @param {Object} moving Box being moved.
 * @param {Object[]} others Other boxes.
 * @param {number} threshold Distance in world units.
 * @returns {{dx:number,dy:number,guides:Object[]}}
 */
export const guides = (moving, others, threshold) => {
    let bestX = null;
    let bestY = null;
    const mx = [moving.x, moving.x + moving.w / 2, moving.x + moving.w];
    const my = [moving.y, moving.y + moving.h / 2, moving.y + moving.h];
    for (const o of others) {
        const ox = [o.x, o.x + o.w / 2, o.x + o.w];
        const oy = [o.y, o.y + o.h / 2, o.y + o.h];
        for (const a of mx) {
            for (const b of ox) {
                const d = b - a;
                if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) {
                    bestX = {d, at: b, o};
                }
            }
        }
        for (const a of my) {
            for (const b of oy) {
                const d = b - a;
                if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) {
                    bestY = {d, at: b, o};
                }
            }
        }
    }
    const lines = [];
    if (bestX) {
        lines.push({axis: 'x', at: bestX.at, from: Math.min(moving.y, bestX.o.y), to: Math.max(moving.y + moving.h, bestX.o.y + bestX.o.h)});
    }
    if (bestY) {
        lines.push({axis: 'y', at: bestY.at, from: Math.min(moving.x, bestY.o.x), to: Math.max(moving.x + moving.w, bestY.o.x + bestY.o.w)});
    }
    return {dx: bestX ? bestX.d : 0, dy: bestY ? bestY.d : 0, guides: lines};
};

/**
 * A small deterministic hash of a string, used for stable hand drawn jitter.
 *
 * @param {string} s Text.
 * @returns {number}
 */
export const hash = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
};

/**
 * A seeded random generator.
 *
 * @param {number} seed Seed.
 * @returns {function(): number}
 */
export const rng = (seed) => {
    let s = seed || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 100000) / 100000;
    };
};
