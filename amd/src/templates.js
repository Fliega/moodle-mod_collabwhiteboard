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
 * Starter templates. Each one builds a list of elements around a point.
 *
 * @module     mod_collabwhiteboard/templates
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/* eslint-disable max-len */

import {uid} from 'mod_collabwhiteboard/geom';

const Y = '#fff176';
const O = '#ffc078';
const R = '#ff9b9b';
const P = '#f6a6d7';
const V = '#c3a6ff';
const B = '#8cc8ff';
const T = '#7fe3d1';
const Gr = '#a6e66f';

const frame = (x, y, w, h, tt) => ({t: 'frame', d: {x, y, w, h, tt}, back: true});
const sticky = (x, y, co, tx = '', s = 150) => ({t: 'sticky', d: {x, y, w: s, h: s, co, tx}});
const text = (x, y, tx, fs = 28, bd = true) => ({t: 'text', d: {x, y, tx, fs, bd: bd ? 1 : 0, st: '#1e1e1e', fa: 'l'}});
const shape = (t, x, y, w, h, tx, fl = '#ffffff', st = '#1e1e1e') => ({t, d: {x, y, w, h, tx, fl, st, sw: 2, fs: 18}});
const line = (x1, y1, x2, y2, ea = 'arrow', extra = {}) => ({t: 'line', d: Object.assign({pts: [x1, y1, x2, y2], st: '#1e1e1e', sw: 2, ea, sa: 'none'}, extra)});

/**
 * Template definitions: key, icon, colour and a builder returning relative elements.
 * Builders may give elements an `ref` and connectors `from`/`to` references; those are resolved to ids when placed.
 */
export const TEMPLATES = [
    {key: 'brainstorm', icon: 'fa-lightbulb', colour: '#ffd43b', build: (t) => [
        shape('ellipse', -150, -80, 300, 160, t.brainstorm_topic, '#fff3bf'),
        sticky(-520, -340, Y, t.brainstorm_idea), sticky(-200, -420, O, t.brainstorm_idea), sticky(150, -380, Gr, t.brainstorm_idea),
        sticky(380, -80, B, t.brainstorm_idea), sticky(200, 230, P, t.brainstorm_idea), sticky(-180, 260, T, t.brainstorm_idea),
        sticky(-520, 30, V, t.brainstorm_idea),
    ]},
    {key: 'kanban', icon: 'fa-table-columns', colour: '#74c0fc', build: (t) => {
        const cols = [t.kanban_todo, t.kanban_doing, t.kanban_done];
        const out = [];
        cols.forEach((c, i) => {
            const x = -750 + i * 520;
            out.push(frame(x, -400, 480, 800, c));
            out.push(sticky(x + 40, -340, [Y, O, Gr][i], '', 160));
        });
        return out;
    }},
    {key: 'swot', icon: 'fa-table-cells-large', colour: '#69db7c', build: (t) => [
        frame(-520, -380, 500, 360, t.swot_s), frame(20, -380, 500, 360, t.swot_w), frame(-520, 30, 500, 360, t.swot_o), frame(20, 30, 500, 360, t.swot_t),
        sticky(-480, -330, Gr, '', 130), sticky(60, -330, R, '', 130), sticky(-480, 80, B, '', 130), sticky(60, 80, O, '', 130),
    ]},
    {key: 'retro', icon: 'fa-rotate', colour: '#da77f2', build: (t) => [
        frame(-780, -340, 500, 700, t.retro_start), frame(-250, -340, 500, 700, t.retro_stop), frame(280, -340, 500, 700, t.retro_continue),
        sticky(-740, -280, Gr, '', 150), sticky(-210, -280, R, '', 150), sticky(320, -280, B, '', 150),
    ]},
    {key: 'kwl', icon: 'fa-graduation-cap', colour: '#ffa94d', build: (t) => [
        frame(-780, -340, 500, 700, t.kwl_k), frame(-250, -340, 500, 700, t.kwl_w), frame(280, -340, 500, 700, t.kwl_l),
        sticky(-740, -280, Y, '', 150), sticky(-210, -280, B, '', 150), sticky(320, -280, Gr, '', 150),
    ]},
    {key: 'mindmap', icon: 'fa-diagram-project', colour: '#38d9a9', build: (t) => [
        {ref: 'c', t: 'ellipse', d: {x: -130, y: -60, w: 260, h: 120, tx: t.mindmap_centre, fl: '#d3f9d8', st: '#2b8a3e', sw: 2, fs: 22}},
        {ref: 'a', t: 'rect', d: {x: 260, y: -250, w: 200, h: 80, tx: t.mindmap_branch, fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}},
        {ref: 'b', t: 'rect', d: {x: 260, y: 170, w: 200, h: 80, tx: t.mindmap_branch, fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}},
        {ref: 'd', t: 'rect', d: {x: -460, y: -250, w: 200, h: 80, tx: t.mindmap_branch, fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}},
        {ref: 'e', t: 'rect', d: {x: -460, y: 170, w: 200, h: 80, tx: t.mindmap_branch, fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}},
        {t: 'line', from: 'c', to: 'a', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'none', sa: 'none', rt: 'curved'}},
        {t: 'line', from: 'c', to: 'b', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'none', sa: 'none', rt: 'curved'}},
        {t: 'line', from: 'c', to: 'd', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'none', sa: 'none', rt: 'curved'}},
        {t: 'line', from: 'c', to: 'e', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'none', sa: 'none', rt: 'curved'}},
    ]},
    {key: 'flowchart', icon: 'fa-sitemap', colour: '#4dabf7', build: (t) => [
        {ref: 's', t: 'ellipse', d: {x: -90, y: -380, w: 180, h: 80, tx: t.flow_start, fl: '#d0ebff', st: '#1971c2', sw: 2, fs: 18}},
        {ref: 'p', t: 'rect', d: {x: -100, y: -220, w: 200, h: 90, tx: t.flow_step, fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}},
        {ref: 'q', t: 'diamond', d: {x: -120, y: -50, w: 240, h: 150, tx: t.flow_decision, fl: '#fff3bf', st: '#e67700', sw: 2, fs: 18}},
        {ref: 'y', t: 'rect', d: {x: -100, y: 190, w: 200, h: 90, tx: t.flow_yes, fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}},
        {ref: 'n', t: 'rect', d: {x: 240, y: -20, w: 200, h: 90, tx: t.flow_no, fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}},
        {t: 'line', from: 's', to: 'p', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'arrow', sa: 'none'}},
        {t: 'line', from: 'p', to: 'q', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'arrow', sa: 'none'}},
        {t: 'line', from: 'q', to: 'y', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'arrow', sa: 'none'}},
        {t: 'line', from: 'q', to: 'n', d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'arrow', sa: 'none'}},
    ]},
    {key: 'venn', icon: 'fa-circle-nodes', colour: '#f783ac', build: (t) => [
        {t: 'ellipse', d: {x: -330, y: -300, w: 420, h: 420, fl: 'transparent', st: '#e03131', sw: 3}},
        {t: 'ellipse', d: {x: -90, y: -300, w: 420, h: 420, fl: 'transparent', st: '#1971c2', sw: 3}},
        {t: 'ellipse', d: {x: -210, y: -90, w: 420, h: 420, fl: 'transparent', st: '#2f9e44', sw: 3}},
        text(-300, -340, t.venn_a), text(120, -340, t.venn_b), text(-90, 350, t.venn_c),
    ]},
    {key: 'matrix', icon: 'fa-border-all', colour: '#ffd8a8', build: (t) => [
        frame(-520, -380, 500, 360, t.matrix_do), frame(20, -380, 500, 360, t.matrix_plan), frame(-520, 30, 500, 360, t.matrix_delegate), frame(20, 30, 500, 360, t.matrix_drop),
        text(-520, -440, t.matrix_urgent, 20, false), text(20, -440, t.matrix_noturgent, 20, false),
    ]},
    {key: 'proscons', icon: 'fa-scale-balanced', colour: '#b2f2bb', build: (t) => [
        frame(-520, -330, 500, 660, t.pros), frame(20, -330, 500, 660, t.cons),
        sticky(-480, -270, Gr, '', 150), sticky(60, -270, R, '', 150),
    ]},
    {key: 'timeline', icon: 'fa-timeline', colour: '#a5d8ff', build: (t) => [
        line(-800, 0, 800, 0, 'arrow', {sw: 4}),
        shape('ellipse', -640, -14, 28, 28, '', '#ffffff'), shape('ellipse', -240, -14, 28, 28, '', '#ffffff'), shape('ellipse', 160, -14, 28, 28, '', '#ffffff'), shape('ellipse', 560, -14, 28, 28, '', '#ffffff'),
        text(-690, 34, t.timeline_date, 22), text(-290, 34, t.timeline_date, 22), text(110, 34, t.timeline_date, 22), text(510, 34, t.timeline_date, 22),
        sticky(-715, -240, Y, '', 150), sticky(-315, -240, B, '', 150), sticky(85, -240, Gr, '', 150), sticky(485, -240, P, '', 150),
    ]},
    {key: 'fivewhys', icon: 'fa-circle-question', colour: '#eebefa', build: (t) => {
        const out = [{ref: 'p0', t: 'rect', d: {x: -150, y: -460, w: 300, h: 90, tx: t.why_problem, fl: '#ffe3e3', st: '#c92a2a', sw: 2, fs: 20}}];
        for (let i = 1; i <= 5; i++) {
            out.push({ref: 'p' + i, t: 'rect', d: {x: -150, y: -460 + i * 150, w: 300, h: 90, tx: t.why_n.replace('{$a}', i), fl: '#ffffff', st: '#1e1e1e', sw: 2, fs: 18}});
            out.push({t: 'line', from: 'p' + (i - 1), to: 'p' + i, d: {pts: [0, 0, 0, 0], st: '#1e1e1e', sw: 2, ea: 'arrow', sa: 'none'}});
        }
        return out;
    }},
    {key: 'weekly', icon: 'fa-calendar-week', colour: '#99e9f2', build: (t) => {
        const days = [t.day_mon, t.day_tue, t.day_wed, t.day_thu, t.day_fri];
        return days.map((d, i) => frame(-1300 + i * 520, -300, 480, 640, d));
    }},
    {key: 'icebreaker', icon: 'fa-hand-peace', colour: '#ffec99', build: (t) => [
        text(-330, -260, t.ice_title, 40),
        sticky(-330, -160, Y, t.ice_q1, 200), sticky(-90, -160, B, t.ice_q2, 200), sticky(150, -160, P, t.ice_q3, 200),
    ]},
];

/**
 * Turns a template into rows ready to be created, centred on a point.
 *
 * @param {Object} tpl Template definition.
 * @param {Object} t Template strings.
 * @param {number} cx Centre x.
 * @param {number} cy Centre y.
 * @returns {Object[]} Items with id, t, d, back.
 */
export const instantiate = (tpl, t, cx, cy) => {
    const items = tpl.build(t).map((it) => Object.assign({id: uid()}, it, {d: Object.assign({}, it.d)}));
    const refs = {};
    items.forEach((it) => {
        if (it.ref) {
            refs[it.ref] = it;
        }
    });
    for (const it of items) {
        const d = it.d;
        if (it.t === 'line' && it.from && it.to) {
            const a = refs[it.from];
            const b = refs[it.to];
            d.bs = a.id;
            d.be = b.id;
            const ac = [a.d.x + a.d.w / 2 + cx, a.d.y + a.d.h / 2 + cy];
            const bc = [b.d.x + b.d.w / 2 + cx, b.d.y + b.d.h / 2 + cy];
            d.pts = [ac[0], ac[1], bc[0], bc[1]];
        } else if (it.t === 'line') {
            d.pts = d.pts.map((v, i) => v + (i % 2 === 0 ? cx : cy));
        } else {
            d.x += cx;
            d.y += cy;
        }
    }
    return items;
};
