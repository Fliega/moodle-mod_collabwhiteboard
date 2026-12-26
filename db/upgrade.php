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
 * Upgrade steps.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Upgrade code for Collab Whiteboard.
 *
 * @param int $oldversion Version being upgraded from.
 * @return bool
 */
function xmldb_collabwhiteboard_upgrade($oldversion) {
    if ($oldversion < 2026122300) {
        // The secret behind the ids on anonymous boards.
        \mod_collabwhiteboard\local\board::pseudonym_key();
        upgrade_mod_savepoint(true, 2026122300, 'collabwhiteboard');
    }
    if ($oldversion < 2026122601) {
        // Until now nobody who had added enough items was marked as complete.
        \core\task\manager::queue_adhoc_task(new \mod_collabwhiteboard\task\repair_completion(), true);
        upgrade_mod_savepoint(true, 2026122601, 'collabwhiteboard');
    }
    return true;
}
