<?php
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
 * Web service functions used by the board.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$functions = [
    'mod_collabwhiteboard_sync' => [
        'classname' => 'mod_collabwhiteboard\\external\\sync',
        'description' => 'Pushes local changes and pulls everything that changed since the last call.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/collabwhiteboard:view',
    ],
    'mod_collabwhiteboard_manage_page' => [
        'classname' => 'mod_collabwhiteboard\\external\\manage_page',
        'description' => 'Adds, renames, moves, duplicates or deletes a page.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/collabwhiteboard:draw',
    ],
    'mod_collabwhiteboard_upload_media' => [
        'classname' => 'mod_collabwhiteboard\\external\\upload_media',
        'description' => 'Stores a picture placed on the board.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/collabwhiteboard:draw',
    ],
    'mod_collabwhiteboard_snapshots' => [
        'classname' => 'mod_collabwhiteboard\\external\\snapshots',
        'description' => 'Lists, saves, restores and deletes saved versions of a page.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/collabwhiteboard:view',
    ],
    'mod_collabwhiteboard_admin_action' => [
        'classname' => 'mod_collabwhiteboard\\external\\admin_action',
        'description' => 'Teacher actions: lock, mode, reveal notes, clear a page, voting.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/collabwhiteboard:manage',
    ],
];
