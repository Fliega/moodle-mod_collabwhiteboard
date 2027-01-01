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

namespace mod_collabwhiteboard\task;

use mod_collabwhiteboard\local\board;

/**
 * Saves an automatic version of every page that changed in the last hour.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (http://fliega.com)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class autosnapshot extends \core\task\scheduled_task {
    /**
     * Task name.
     *
     * @return string
     */
    public function get_name() {
        return get_string('task_autosnapshot', 'mod_collabwhiteboard');
    }

    /**
     * Runs the task.
     */
    public function execute() {
        // After a break of cron, everything since the last run counts.
        $now = time();
        $last = (int) $this->get_last_run_time();
        $window = $last ? max(3700, min(WEEKSECS, $now - $last + 100)) : 3700;
        $count = board::autosnapshot($now, $window);
        mtrace("Collab Whiteboard: saved $count automatic versions");
    }
}
