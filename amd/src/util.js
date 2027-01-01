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
 * Small helpers for building the interface: DOM builder, escaping, icons, strings and stored preferences.
 *
 * @module     mod_collabwhiteboard/util
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable max-len */

const ENT = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ENT[c]);

/**
 * Builds a DOM element.
 *
 * @param {string} tag Tag name.
 * @param {Object} attrs Attributes; keys starting with "on" are event listeners, "class" and "text" are special.
 * @param {Array|string|Node} children Children.
 * @returns {HTMLElement}
 */
export const h = (tag, attrs = {}, children = []) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v === undefined || v === null || v === false) {
            continue;
        }
        if (k === 'class') {
            el.className = v;
        } else if (k === 'text') {
            el.textContent = v;
        } else if (k === 'html') {
            el.innerHTML = v;
        } else if (k.startsWith('on') && typeof v === 'function') {
            el.addEventListener(k.slice(2), v);
        } else if (k === 'style' && typeof v === 'object') {
            Object.assign(el.style, v);
        } else {
            el.setAttribute(k, v === true ? '' : v);
        }
    }
    const list = Array.isArray(children) ? children : [children];
    for (const c of list) {
        if (c === null || c === undefined || c === false) {
            continue;
        }
        el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
};

const SVG = {
    rect: '<rect x="4" y="6" width="16" height="12" rx="2"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
    diamond: '<path d="M12 3l8 9-8 9-8-9z"/>',
    triangle: '<path d="M12 4l9 15H3z"/>',
    hexagon: '<path d="M7 5h10l5 7-5 7H7l-5-7z"/>',
    star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
    line: '<path d="M5 19L19 5"/>',
    arrow: '<path d="M5 19L19 5M10 5h9v9"/>',
    elbow: '<path d="M5 19V8h14M15 4l4 4-4 4"/>',
    curved: '<path d="M5 19C5 9 15 15 19 5M14 5h5v5"/>',
    frame: '<path d="M7 3v4M17 3v4M7 17v4M17 17v4M3 7h4M3 17h4M17 7h4M17 17h4"/><rect x="7" y="7" width="10" height="10"/>',
    sticky: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/>',
    text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    templates: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/>',
    laser: '<path d="M4 20l6-6"/><circle cx="14" cy="10" r="3"/><path d="M14 3v2M14 15v2M7 10h2M19 10h2M9 5l1.5 1.5M19 5l-1.5 1.5"/>',
    stamp: '<circle cx="12" cy="12" r="8"/><path d="M9 14c1 1.4 5 1.4 6 0M9 9.5h.01M15 9.5h.01"/>',
    vote: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><circle cx="12" cy="16" r="3"/>',
    comment: '<path d="M4 5h16v11H9l-5 4z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
    pen: '<path d="M4 20l1-4L17 4l3 3L8 19z"/>',
    marker: '<path d="M5 19l4-1 9-9-3-3-9 9zM14 6l3 3"/><path d="M4 21h8" opacity=".5"/>',
    eraser: '<path d="M4 15l8-9 8 8-5 5H8z"/><path d="M10 9l7 7"/>',
    select: '<path d="M6 3l12 8-5.5 1.4L16 19l-2.4 1-3.5-6.4L6 17z"/>',
    hand: '<path d="M8 12V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v7c0 4-2 7-6 7-3 0-4.5-1.5-6-4L4 13.5a1.5 1.5 0 012.5-1.6L8 14"/>',
    link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    timer: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l3 2M9 3h6"/>',
};

/**
 * An inline icon.
 *
 * @param {string} name Icon name from the built in set, or a Font Awesome name when prefixed with "fa-".
 * @returns {HTMLElement}
 */
export const icon = (name) => {
    if (name.startsWith('fa-')) {
        return h('i', {"class": 'fa-solid ' + name, 'aria-hidden': 'true'});
    }
    const span = h('span', {"class": 'cwb-svg', 'aria-hidden': 'true'});
    span.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${SVG[name] || ''}</svg>`;
    return span;
};

/**
 * Builds the string function used everywhere.
 *
 * @param {Object} strings Strings from the language pack.
 * @returns {function(string, *=): string}
 */
export const makeT = (strings) => (key, a) => {
    let s = strings[key];
    if (s === undefined) {
        return key;
    }
    if (a !== undefined && a !== null) {
        if (typeof a === 'object') {
            s = s.replace(/\{\$a->(\w+)\}/g, (m, p) => (a[p] !== undefined ? a[p] : m));
        } else {
            s = s.replace(/\{\$a\}/g, () => a);
        }
    }
    return s;
};

/**
 * A number with its noun, for which the language file has one text for a single thing and one for several.
 *
 * @param {function(string, *=): string} t String function.
 * @param {string} key First part of the key: items, replies or revealed.
 * @param {number} n Number.
 * @returns {string}
 */
export const countText = (t, key, n) => (n === 1 ? t(key + '_one') : t(key + '_n', n));

export const store = {
    get(key, fallback) {
        try {
            const raw = window.localStorage.getItem('cwb_' + key);
            return raw === null ? fallback : JSON.parse(raw);
        } catch (e) {
            return fallback;
        }
    },
    set(key, value) {
        try {
            window.localStorage.setItem('cwb_' + key, JSON.stringify(value));
        } catch (e) {
            // Storage can be unavailable; preferences then last for the page only.
        }
    },
};

/**
 * Shortens a text without leaving half of an emoji at the end.
 *
 * @param {string} text Text.
 * @param {number} max Most characters.
 * @returns {string}
 */
export const cut = (text, max) => [...String(text)].slice(0, max).join('');

/**
 * Wraps an action so that a second click does nothing while the first one is still running.
 *
 * @param {function(...*): *} fn Action.
 * @returns {function(...*): Promise}
 */
export const once = (fn) => {
    let busy = false;
    return async(...args) => {
        if (busy) {
            return undefined;
        }
        busy = true;
        try {
            return await fn(...args);
        } finally {
            busy = false;
        }
    };
};

export const initials = (name) => {
    const parts = String(name || '?').trim().split(/\s+/);
    const first = (part) => cut(part, 1);
    return (first(parts[0] || '?') + (parts.length > 1 ? first(parts[parts.length - 1]) : '')).toUpperCase();
};

/**
 * Black or white, whichever is easier to read on a colour.
 *
 * @param {string} colour Hex colour with six digits.
 * @returns {string}
 */
export const ink = (colour) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(String(colour).slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff';
};

export const debounce = (fn, ms) => {
    let t = null;
    return (...a) => {
        clearTimeout(t);
        t = setTimeout(() => fn(...a), ms);
    };
};

export const throttle = (fn, ms) => {
    let last = 0;
    let timer = null;
    return (...a) => {
        const now = Date.now();
        if (now - last >= ms) {
            last = now;
            fn(...a);
        } else {
            clearTimeout(timer);
            timer = setTimeout(() => {
                last = Date.now();
                fn(...a);
            }, ms - (now - last));
        }
    };
};

/**
 * A web address that is safe to open.
 *
 * @param {string} url Address from an item.
 * @returns {string} The address, or an empty string when it is not http or https.
 */
export const webUrl = (url) => (/^https?:\/\//i.test(url || '') ? url : '');

export const ago = (ts, now = Date.now() / 1000) => {
    const s = Math.max(0, Math.round(now - ts));
    if (s < 60) {
        return s + 's';
    }
    if (s < 3600) {
        return Math.floor(s / 60) + 'm';
    }
    if (s < 86400) {
        return Math.floor(s / 3600) + 'h';
    }
    return Math.floor(s / 86400) + 'd';
};
