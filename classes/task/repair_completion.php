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
 * Marks boards as complete for everybody who had added enough items before version 1.0.3. Runs once after the upgrade.
 *
 * @package    mod_collabwhiteboard
 * @author     Fliega (https://github.com/Fliega)
 * @copyright  2026 Fliega
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class repair_completion extends \core\task\adhoc_task {
    /**
     * Runs the task.
     */
    public function execute() {
        global $DB;
        $fields = 'id, course, completionelements';
        $boards = $DB->get_records_select('collabwhiteboard', 'completionelements > 0', null, 'id', $fields);
        foreach ($boards as $board) {
            $cm = get_coursemodule_from_instance('collabwhiteboard', $board->id, $board->course);
            if (!$cm || $cm->deletioninprogress) {
                continue;
            }
            $context = \context_module::instance($cm->id);
            $userids = $DB->get_fieldset_sql(
                "SELECT userid
                   FROM {collabwhiteboard_el}
                  WHERE boardid = :boardid AND deleted = 0 AND type <> :vote AND type <> :reply
               GROUP BY userid
                 HAVING COUNT(*) >= :needed",
                ['boardid' => $board->id, 'vote' => 'vote', 'reply' => 'reply', 'needed' => $board->completionelements]
            );
            foreach ($userids as $userid) {
                if (is_enrolled($context, $userid)) {
                    board::update_completion($cm, (int) $userid);
                }
            }
        }
    }
}
