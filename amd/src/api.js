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
 * Thin wrappers around the web service calls of the board.
 *
 * @module     mod_collabwhiteboard/api
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {request} from 'mod_collabwhiteboard/request';

// Milliseconds after which the regular request counts as failed. The next one waits for it, so it must not hang forever.
const SYNC_TIMEOUT = 30000;
const LONG_TIMEOUT = 120000;

const call = (methodname, args, timeout = LONG_TIMEOUT) => request(methodname, args, timeout);

export const sync = (args) => call('mod_collabwhiteboard_sync', args, SYNC_TIMEOUT).then((r) => JSON.parse(r.json));

export const managePage = (boardid, groupid, action, pageid = 0, title = '') =>
    call('mod_collabwhiteboard_manage_page', {boardid, groupid, action, pageid, title})
        .then((r) => ({pages: JSON.parse(r.pages), newid: r.newid}));

export const uploadMedia = (boardid, data) => call('mod_collabwhiteboard_upload_media', {boardid, data});

export const snapshots = (boardid, pageid, action, snapshotid = 0, name = '') =>
    call('mod_collabwhiteboard_snapshots', {boardid, pageid, action, snapshotid, name}).then((r) => JSON.parse(r.list));

export const adminAction = (boardid, pageid, action, settings = {}) =>
    call('mod_collabwhiteboard_admin_action', {boardid, pageid, action, settings: JSON.stringify(settings)})
        .then((r) => ({set: JSON.parse(r.set), count: r.count}));
